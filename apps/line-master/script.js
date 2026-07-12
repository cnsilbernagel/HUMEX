'use strict';

const GAME_DURATION = 90;
const COUNTDOWN_FROM = 3;
const MIN_POINTS = 4;
const TIMER_WARNING_THRESHOLD = 10;
const TIMER_WARNING_GAIN = 1.7;
const NAME_MIN_POINTS = 4;
const RESULT_INFO_MUSIC_DUCK_VOLUME = 0.2;
const RESULT_INFO_MUSIC_DUCK_FADE_MS = 650;
const RESULT_INFO_MUSIC_RESTORE_FADE_MS = 900;
const RESULT_INFO_AUTO_DELAY_MS = 3000;
const DRAW_MIN_WIDTH = 2.35;
const DRAW_MAX_WIDTH = 5.25;
const DAILY_HIGHSCORE_KEY = 'taurus_line_master_daily_highscore';
const MIN_LINE_LENGTH_CSS = 140;
const MAX_LINE_LENGTH_CSS = 980;

function getLinePlayerCount() {
  const fromRuntime = window.TaurusRuntime?.getPlayerCount?.();
  const parsed = Number.isInteger(fromRuntime)
    ? fromRuntime
    : parseInt(localStorage.getItem('taurus_players'), 10);
  if (parsed === 2 || parsed === 4) return parsed;
  window.TaurusRuntime?.setPlayerCount?.(4);
  return 4;
}

const PLAYER_COUNT = (() => {
  return getLinePlayerCount();
})();

const ALL_PLAYER_CONFIGS = [
  { id: 1, rotated: false, accentColor: '#3b82f6' },
  { id: 2, rotated: false, accentColor: '#8b5cf6' },
  { id: 3, rotated: true, accentColor: '#14b8a6' },
  { id: 4, rotated: true, accentColor: '#f59e0b' },
];
const PLAYERS = ALL_PLAYER_CONFIGS.filter((p) => p.id <= PLAYER_COUNT);

const LEVELS = [
  {
    key: 'line',
    name: 'Linien-Meister',
    subtitle: 'Zeichne in 90 Sekunden die geradeste Linie!',
    hint: '━',
    clearOnDown: true,
    analyzer: analyzeLine,
    shape: 'line',
  },
];

let currentLevelIndex = 0;
let gamePhase = 'countdown';
let timerHandle = null;
let timerWarningAudio = null;
let timerWarningAudioContext = null;
let resultInfoAudio = null;
let resultInfoAutoPlayed = false;
let resultInfoAutoTimer = null;
let timeLeft = GAME_DURATION;
let lastTimerWarningSecond = null;

const levelResults = {};
LEVELS.forEach((level) => {
  levelResults[level.key] = {};
  PLAYERS.forEach(({ id }) => {
    levelResults[level.key][id] = null;
  });
});

const playerState = {};
PLAYERS.forEach(({ id }) => {
  playerState[id] = {
    score: null,
    frozen: false,
    activePointer: null,
    nameActivePointer: null,
    namePoints: [],
    nameReady: false,
    nameImage: null,
    points: [],
    currentStroke: [],
    currentStrokeWidths: [],
    submittedAt: null,
  };
});

const $id = (id) => document.getElementById(id);

document.addEventListener('DOMContentLoaded', () => {
  hideCountdownOverlay();
  const boot = () => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        initCanvases();
        setupPlayerButtons();
        applyLevelUI();
        startNameEntry();
      });
    });
  };
  Promise.resolve(window.TaurusRuntime?.awaitLaunchStart?.()).then(boot);

  $id('playAgainBtn')?.addEventListener('click', () => {
    window.TaurusRuntime?.runScreenTransition
      ? window.TaurusRuntime.runScreenTransition(restartGameKeepNames)
      : restartGameKeepNames();
  });
  $id('readyNextBtn')?.addEventListener('click', () => {
    $id('readyOverlay').hidden = true;
    currentLevelIndex += 1;
    applyLevelUI();
    startCountdown();
  });
  $id('resultsInfoVoiceBtn')?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    playResultInfoVoice({ manual: true });
  });
});

function getLevel() {
  return LEVELS[currentLevelIndex];
}

function initCanvases() {
  document.body.classList.toggle('cm-body--2p', PLAYER_COUNT === 2);
  [1, 2, 3, 4].forEach((id) => {
    const zone = $id(`zone${id}`);
    if (zone) zone.hidden = id > PLAYER_COUNT;
  });

  PLAYERS.forEach((player) => {
    const canvas = $id(`canvas${player.id}`);
    if (!canvas) return;
    fitCanvas(canvas);
    setupDrawing(canvas, player);
  });

  window.addEventListener('resize', () => {
    PLAYERS.forEach(({ id }) => {
      const canvas = $id(`canvas${id}`);
      if (!canvas) return;
      fitCanvas(canvas);
      redrawPlayerCanvas(id);
      if (gamePhase === 'name-entry') redrawNameCanvas(id);
    });
  });
}

function fitCanvas(canvas) {
  const wrap = canvas.parentElement;
  const { width, height } = wrap.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;

  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function cssSize(canvas) {
  return { w: canvas.clientWidth, h: canvas.clientHeight };
}

function fitAnyCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function setupDrawing(canvas, player) {
  canvas.addEventListener('pointerdown', (e) => onDown(e, canvas, player));
  canvas.addEventListener('pointermove', (e) => onMove(e, canvas, player));
  canvas.addEventListener('pointerup', (e) => onUp(e, canvas, player));
  canvas.addEventListener('pointercancel', (e) => onUp(e, canvas, player));
}

function eventToCanvasPoint(e, canvas, rotated) {
  if (Number.isFinite(e.offsetX) && Number.isFinite(e.offsetY) && e.target === canvas) {
    return { x: e.offsetX, y: e.offsetY };
  }
  const rect = canvas.getBoundingClientRect();
  let x = e.clientX - rect.left;
  let y = e.clientY - rect.top;
  if (rotated) {
    x = rect.width - x;
    y = rect.height - y;
  }
  return { x, y };
}

function eventToNamePoint(e, canvas, player) {
  return eventToCanvasPoint(e, canvas, player.rotated);
}

function signaturePathFromPoints(points) {
  const commands = [];
  let open = false;
  points.forEach((pt) => {
    if (!pt) {
      open = false;
      return;
    }
    commands.push(`${open ? 'L' : 'M'}${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
    open = true;
  });
  return commands.join(' ');
}

function createSignatureSvg(playerId, width, height) {
  const player = PLAYERS.find((p) => p.id === playerId);
  const ps = playerState[playerId];
  const points = compactPoints(ps.namePoints);
  const path = signaturePathFromPoints(ps.namePoints);
  if (!path) return null;
  const color = player?.accentColor || '#ffffff';
  const padding = 14;
  const minX = Math.max(0, Math.min(...points.map((pt) => pt.x)) - padding);
  const minY = Math.max(0, Math.min(...points.map((pt) => pt.y)) - padding);
  const maxX = Math.min(width, Math.max(...points.map((pt) => pt.x)) + padding);
  const maxY = Math.min(height, Math.max(...points.map((pt) => pt.y)) + padding);
  const viewW = Math.max(1, maxX - minX);
  const viewH = Math.max(1, maxY - minY);
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX.toFixed(1)} ${minY.toFixed(1)} ${viewW.toFixed(1)} ${viewH.toFixed(1)}">
      <path d="${path}" fill="none" stroke="${color}" stroke-width="4.4" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `.trim();
}

function svgDataUrl(svg) {
  return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
}

function drawNameStroke(canvas, player, points) {
  const ctx = canvas.getContext('2d');
  if (points.length < 2) return;
  const prev = points[points.length - 2];
  const pt = points[points.length - 1];
  if (!prev || !pt) return;
  ctx.beginPath();
  ctx.strokeStyle = player.accentColor;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.moveTo(prev.x, prev.y);
  ctx.lineTo(pt.x, pt.y);
  ctx.stroke();
}

function redrawNameCanvas(playerId) {
  const canvas = $id(`nameCanvas${playerId}`);
  if (!canvas) return;
  fitAnyCanvas(canvas);
  const ctx = canvas.getContext('2d');
  const rect = canvas.getBoundingClientRect();
  ctx.clearRect(0, 0, rect.width, rect.height);
  const player = PLAYERS.find((p) => p.id === playerId);
  const points = playerState[playerId].namePoints;
  let prev = null;
  points.forEach((pt) => {
    if (!pt) {
      prev = null;
      return;
    }
    if (prev) drawNameStroke(canvas, player, [prev, pt]);
    prev = pt;
  });
}

function playerNameMarkup(playerId, className = 'zone__signature') {
  const player = PLAYERS.find((p) => p.id === playerId);
  const svg = playerState[playerId]?.nameImage;
  if (!svg) return `<span style="color:${player?.accentColor || '#ffffff'}">Spieler ${playerId}</span>`;
  return `<img class="${className}" src="${svgDataUrl(svg)}" alt="Name Spieler ${playerId}" draggable="false">`;
}

function resetPlayerTitle(playerId) {
  const title = document.querySelector(`#zone${playerId} .zone__title`);
  const player = PLAYERS.find((p) => p.id === playerId);
  if (!title || !player) return;
  title.innerHTML = `Spieler ${playerId}`;
  title.style.color = player.accentColor;
}

function setPlayerSignatureTitle(playerId) {
  const title = document.querySelector(`#zone${playerId} .zone__title`);
  if (!title) return;
  title.innerHTML = playerNameMarkup(playerId);
}

function makeNameOverlay(player) {
  const wrap = $id(`wrap${player.id}`);
  if (!wrap) return null;

  const overlay = document.createElement('div');
  overlay.className = 'name-entry';
  overlay.id = `nameEntry${player.id}`;
  overlay.innerHTML = `
    <div class="name-entry__prompt">Name schreiben</div>
    <div class="name-entry__pad">
      <canvas class="name-entry__canvas" id="nameCanvas${player.id}"></canvas>
    </div>
    <div class="name-entry__actions">
      <button class="name-entry__btn name-entry__btn--clear" id="nameClear${player.id}" type="button" aria-label="Name löschen">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M4 15.5 13.5 6a3 3 0 0 1 4.2 0l1.3 1.3a3 3 0 0 1 0 4.2l-7.1 7.1H5.5L4 17.1a1.1 1.1 0 0 1 0-1.6Z" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M9.5 18.6H20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
        </svg>
      </button>
      <button class="name-entry__btn name-entry__btn--confirm" id="nameConfirm${player.id}" type="button" aria-label="Name bestätigen">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M20 6 9 17l-5-5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
    </div>
    <div class="name-entry__ready">Bereit</div>
  `;
  wrap.appendChild(overlay);

  const canvas = $id(`nameCanvas${player.id}`);
  const confirmBtn = $id(`nameConfirm${player.id}`);
  const clearBtn = $id(`nameClear${player.id}`);
  if (!canvas) return overlay;

  fitAnyCanvas(canvas);

  canvas.addEventListener('pointerdown', (e) => {
    const ps = playerState[player.id];
    if (gamePhase !== 'name-entry' || ps.nameReady || ps.nameActivePointer !== null) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    ps.nameActivePointer = e.pointerId;
    if (ps.namePoints.length > 0 && ps.namePoints[ps.namePoints.length - 1] !== null) ps.namePoints.push(null);
    const pt = eventToNamePoint(e, canvas, player);
    ps.namePoints.push(pt);
  });

  canvas.addEventListener('pointermove', (e) => {
    const ps = playerState[player.id];
    if (gamePhase !== 'name-entry' || ps.nameReady || ps.nameActivePointer !== e.pointerId) return;
    e.preventDefault();
    const pt = eventToNamePoint(e, canvas, player);
    ps.namePoints.push(pt);
    drawNameStroke(canvas, player, ps.namePoints);
  });

  const endNameStroke = (e) => {
    const ps = playerState[player.id];
    if (ps.nameActivePointer !== e.pointerId) return;
    ps.nameActivePointer = null;
  };
  canvas.addEventListener('pointerup', endNameStroke);
  canvas.addEventListener('pointercancel', endNameStroke);

  clearBtn?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const ps = playerState[player.id];
    if (ps.nameReady) return;
    ps.namePoints = [];
    ps.nameImage = null;
    redrawNameCanvas(player.id);
  });

  confirmBtn?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    confirmPlayerName(player.id);
  });

  return overlay;
}

function startNameEntry() {
  gamePhase = 'name-entry';
  document.body.classList.remove('cm-body--pre-name-entry');
  document.body.classList.add('cm-body--name-entry');
  stopTimerWarningAudio();
  hideCountdownOverlay();
  const timerEl = $id('cmTimer');
  const labelEl = $id('cmLabel');
  if (timerEl) {
    timerEl.textContent = '✎';
    timerEl.classList.remove('cm-timer--urgent');
  }
  if (labelEl) labelEl.textContent = 'Namen';

  PLAYERS.forEach((player) => {
    const ps = playerState[player.id];
    ps.nameActivePointer = null;
    ps.namePoints = [];
    ps.nameReady = false;
    ps.nameImage = null;
    resetPlayerTitle(player.id);
    $id(`nameEntry${player.id}`)?.remove();
    makeNameOverlay(player);
  });
}

function confirmPlayerName(playerId) {
  const ps = playerState[playerId];
  if (!ps || ps.nameReady) return;
  const points = compactPoints(ps.namePoints);
  if (points.length < NAME_MIN_POINTS) {
    $id(`nameEntry${playerId}`)?.classList.add('name-entry--needs-input');
    setTimeout(() => $id(`nameEntry${playerId}`)?.classList.remove('name-entry--needs-input'), 280);
    return;
  }

  const canvas = $id(`nameCanvas${playerId}`);
  const rect = canvas?.getBoundingClientRect();
  ps.nameReady = true;
  ps.nameActivePointer = null;
  ps.nameImage = createSignatureSvg(playerId, Math.round(rect?.width || 1), Math.round(rect?.height || 1));
  setPlayerSignatureTitle(playerId);
  $id(`nameEntry${playerId}`)?.classList.add('name-entry--ready');

  if (PLAYERS.every((player) => playerState[player.id].nameReady)) {
    setTimeout(finishNameEntry, 650);
  }
}

function finishNameEntry() {
  if (gamePhase !== 'name-entry') return;
  document.body.classList.remove('cm-body--name-entry', 'cm-body--results');
  document.body.classList.add('cm-body--pre-name-entry');
  PLAYERS.forEach(({ id }) => $id(`nameEntry${id}`)?.remove());
  startCountdown();
}

function onDown(e, canvas, player) {
  const level = getLevel();
  if (gamePhase !== 'playing') return;
  if (playerState[player.id].frozen) return;
  if (playerState[player.id].activePointer !== null) return;

  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);

  const ps = playerState[player.id];
  closeSubmitConfirm(player.id);
  ps.activePointer = e.pointerId;
  ps.currentStroke = [];
  ps.currentStrokeWidths = [];

  if (level.clearOnDown) {
    ps.points = [];
    clearCanvas(canvas);
  } else if (ps.points.length > 0 && ps.points[ps.points.length - 1] !== null) {
    ps.points.push(null);
  }

  const hint = $id(`hint${player.id}`);
  if (hint) hint.classList.add('hint--hidden');

  const pt = eventToCanvasPoint(e, canvas, player.rotated);
  ps.currentStroke.push(pt);
  ps.currentStrokeWidths.push(DRAW_MAX_WIDTH);
  ps.points.push(pt);
  ps.score = null;
  ps.submittedAt = null;
  updateScoreDisplay(player.id, null);
  const freezeBtn = $id(`freeze${player.id}`);
  if (freezeBtn) {
    freezeBtn.disabled = true;
    freezeBtn.classList.remove('freeze-btn--frozen');
  }
}

function onMove(e, canvas, player) {
  if (gamePhase !== 'playing') return;
  const ps = playerState[player.id];
  if (ps.frozen) return;
  if (ps.activePointer !== e.pointerId) return;

  e.preventDefault();

  const events = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [e];
  events.forEach((moveEvent) => addDrawingPoint(moveEvent, canvas, player));
}

function onUp(e, canvas, player) {
  const ps = playerState[player.id];
  if (ps.activePointer !== e.pointerId) return;

  if (gamePhase === 'playing' && !ps.frozen) {
    const pt = eventToCanvasPoint(e, canvas, player.rotated);
    const last = ps.points[ps.points.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 1.5) {
      addDrawingPoint(e, canvas, player);
    }
  }

  ps.activePointer = null;
  ps.currentStroke = [];
  ps.currentStrokeWidths = [];

  if (gamePhase !== 'playing' || ps.frozen) return;

  const points = compactPoints(ps.points);
  if (points.length < MIN_POINTS) return;

  const level = getLevel();
  const score = level.analyzer(points);
  if (score === null) {
    updateScoreDisplay(player.id, null);
    return;
  }

  ps.score = score;
  updateScoreDisplay(player.id, score);
  drawReferenceShape(canvas, points, level);

  const freezeBtn = $id(`freeze${player.id}`);
  if (freezeBtn && !ps.frozen) freezeBtn.disabled = false;
}

function compactPoints(points) {
  return points.filter(Boolean);
}

function clearCanvas(canvas) {
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();
}

function redrawPlayerCanvas(playerId) {
  const canvas = $id(`canvas${playerId}`);
  if (!canvas) return;
  const ps = playerState[playerId];
  clearCanvas(canvas);

  const points = compactPoints(ps.points);
  if (points.length < 2) return;
  if (ps.score !== null) renderShapeResult(canvas, ps.points, ps.score, getLevel());
  else redrawPath(canvas, ps.points, '#ffffff66', 2.5);
}

function redrawPath(canvas, pointsWithBreaks, color, lineWidth) {
  const ctx = canvas.getContext('2d');
  const points = pointsWithBreaks;
  let prev = null;

  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  points.forEach((p) => {
    if (!p) {
      prev = null;
      return;
    }
    if (!prev) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
    prev = p;
  });

  ctx.stroke();
}

function addDrawingPoint(e, canvas, player) {
  const ps = playerState[player.id];
  const pt = eventToCanvasPoint(e, canvas, player.rotated);
  const prev = ps.currentStroke[ps.currentStroke.length - 1];
  ps.currentStroke.push(pt);
  ps.points.push(pt);

  const ctx = canvas.getContext('2d');
  const distance = prev ? Math.hypot(pt.x - prev.x, pt.y - prev.y) : 0;
  const lineWidth = clamp(DRAW_MAX_WIDTH - distance * 0.08, DRAW_MIN_WIDTH, DRAW_MAX_WIDTH);
  ps.currentStrokeWidths.push(lineWidth);
  ctx.beginPath();
  ctx.strokeStyle = player.accentColor;
  ctx.lineWidth = lineWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = player.accentColor;
  ctx.shadowBlur = 0.4;
  if (prev) {
    const beforePrev = ps.currentStroke[ps.currentStroke.length - 3];
    if (beforePrev) {
      const midA = midpoint(beforePrev, prev);
      const midB = midpoint(prev, pt);
      ctx.moveTo(midA.x, midA.y);
      ctx.quadraticCurveTo(prev.x, prev.y, midB.x, midB.y);
    } else {
      ctx.moveTo(prev.x, prev.y);
      ctx.lineTo(pt.x, pt.y);
    }
  } else {
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
  }
  ctx.stroke();
  ctx.shadowBlur = 0;
  updateLiveLineScore(player.id);
}

function midpoint(a, b) {
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
  };
}

function updateLiveLineScore(playerId) {
  const ps = playerState[playerId];
  if (!ps || ps.frozen) return;
  const points = compactPoints(ps.points);
  if (points.length < MIN_POINTS || points.length % 3 !== 0) return;
  const score = getLevel().analyzer(points);
  if (score === null) {
    ps.score = null;
    updateScoreDisplay(playerId, null);
    return;
  }
  ps.score = score;
  updateScoreDisplay(playerId, score);
  const freezeBtn = $id(`freeze${playerId}`);
  if (freezeBtn) freezeBtn.disabled = false;
}

function drawReferenceShape(canvas, points, level) {
  if (level.shape === 'line') {
    const metrics = analyzeLineMetrics(points);
    if (!metrics) return;
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(metrics.x1, metrics.y1);
    ctx.lineTo(metrics.x2, metrics.y2);
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([10, 8]);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const metrics = analyzeShapeMetrics(points);
  if (!metrics) return;
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.beginPath();
  if (level.shape === 'circle') {
    ctx.arc(metrics.cx, metrics.cy, metrics.avgR, 0, Math.PI * 2);
  } else {
    const sides = level.sides;
    const orientation = estimatePolygonOrientation(points, sides);
    const radius = metrics.maxR * 0.95;
    for (let i = 0; i <= sides; i++) {
      const angle = orientation + (i * 2 * Math.PI) / sides;
      const x = metrics.cx + Math.cos(angle) * radius;
      const y = metrics.cy + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([7, 7]);
  ctx.stroke();
  ctx.restore();
}

function renderShapeResult(canvas, pointsWithBreaks, score, level) {
  const ctx = canvas.getContext('2d');
  clearCanvas(canvas);
  const points = compactPoints(pointsWithBreaks);
  if (points.length < 2) return;

  const strokeColor = qualityColor(score);
  redrawPath(canvas, pointsWithBreaks, strokeColor, 3.5);

  if (level.shape === 'line') {
    const metrics = analyzeLineMetrics(points);
    if (!metrics) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(metrics.x1, metrics.y1);
    ctx.lineTo(metrics.x2, metrics.y2);
    ctx.strokeStyle = 'rgba(255,255,255,0.20)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([8, 7]);
    ctx.stroke();
    ctx.restore();
    return;
  }

  const metrics = analyzeShapeMetrics(points);
  if (!metrics) return;

  ctx.beginPath();
  if (level.shape === 'circle') {
    ctx.arc(metrics.cx, metrics.cy, metrics.avgR, 0, Math.PI * 2);
  } else {
    const sides = level.sides;
    const orientation = estimatePolygonOrientation(points, sides);
    const radius = metrics.maxR * 0.95;
    for (let i = 0; i <= sides; i++) {
      const angle = orientation + (i * 2 * Math.PI) / sides;
      const x = metrics.cx + Math.cos(angle) * radius;
      const y = metrics.cy + Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([5, 5]);
  ctx.stroke();
  ctx.setLineDash([]);
}

function qualityColor(score) {
  if (score >= 80) return '#4ade80';
  if (score >= 50) return '#fbbf24';
  return '#f87171';
}

function analyzeLine(points) {
  const m = analyzeLineMetrics(points);
  if (!m) return null;

  const straightness = clamp(1 - m.rmsDistanceRatio / 0.042, 0, 1);
  const outlierScore = clamp(1 - m.p95DistanceRatio / 0.085, 0, 1);
  const directnessScore = clamp((m.directness - 0.72) / 0.28, 0, 1);
  const lengthScore = clamp((m.span - MIN_LINE_LENGTH_CSS) / (MAX_LINE_LENGTH_CSS - MIN_LINE_LENGTH_CSS), 0.35, 1);
  const monotonyScore = clamp(1 - m.backtrackRatio / 0.16, 0, 1);

  const raw =
    straightness * 0.48 +
    outlierScore * 0.20 +
    directnessScore * 0.18 +
    monotonyScore * 0.10 +
    lengthScore * 0.04;

  let cap = 100;
  if (m.directness < 0.62) cap = Math.min(cap, 32);
  if (m.rmsDistanceRatio > 0.10) cap = Math.min(cap, 28);
  if (m.p95DistanceRatio > 0.18) cap = Math.min(cap, 22);
  if (m.backtrackRatio > 0.30) cap = Math.min(cap, 42);

  return Math.min(Math.round(clamp(raw, 0, 1) * 100), cap);
}

function analyzeLineMetrics(points) {
  const clean = normalizeDrawingPoints(points);
  if (clean.length < MIN_POINTS) return null;

  let pathLength = 0;
  for (let i = 1; i < clean.length; i++) {
    pathLength += Math.hypot(clean[i].x - clean[i - 1].x, clean[i].y - clean[i - 1].y);
  }
  if (pathLength < MIN_LINE_LENGTH_CSS) return null;

  const centroid = clean.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y }), { x: 0, y: 0 });
  centroid.x /= clean.length;
  centroid.y /= clean.length;

  let xx = 0;
  let xy = 0;
  let yy = 0;
  clean.forEach((p) => {
    const dx = p.x - centroid.x;
    const dy = p.y - centroid.y;
    xx += dx * dx;
    xy += dx * dy;
    yy += dy * dy;
  });

  const angle = 0.5 * Math.atan2(2 * xy, xx - yy);
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  let minProjection = Infinity;
  let maxProjection = -Infinity;
  const distances = [];
  const projections = [];

  clean.forEach((p) => {
    const dx = p.x - centroid.x;
    const dy = p.y - centroid.y;
    const projection = dx * ux + dy * uy;
    const distance = Math.abs(dx * -uy + dy * ux);
    projections.push(projection);
    distances.push(distance);
    minProjection = Math.min(minProjection, projection);
    maxProjection = Math.max(maxProjection, projection);
  });

  const span = maxProjection - minProjection;
  if (span < MIN_LINE_LENGTH_CSS) return null;

  const rmsDistance = Math.sqrt(distances.reduce((sum, d) => sum + d * d, 0) / distances.length);
  const sortedDistances = [...distances].sort((a, b) => a - b);
  const p95Distance = sortedDistances[Math.min(sortedDistances.length - 1, Math.floor(sortedDistances.length * 0.95))];
  const first = clean[0];
  const last = clean[clean.length - 1];
  const endpointDistance = Math.hypot(last.x - first.x, last.y - first.y);
  let backward = 0;
  let forward = 0;
  let direction = projections[projections.length - 1] >= projections[0] ? 1 : -1;
  for (let i = 1; i < projections.length; i++) {
    const step = (projections[i] - projections[i - 1]) * direction;
    if (step >= 0) forward += step;
    else backward += Math.abs(step);
  }

  return {
    span,
    x1: centroid.x + ux * minProjection,
    y1: centroid.y + uy * minProjection,
    x2: centroid.x + ux * maxProjection,
    y2: centroid.y + uy * maxProjection,
    rmsDistanceRatio: rmsDistance / span,
    p95DistanceRatio: p95Distance / span,
    directness: endpointDistance / Math.max(1, pathLength),
    backtrackRatio: backward / Math.max(1, forward + backward),
  };
}

function analyzeShapeMetrics(points) {
  const clean = normalizeDrawingPoints(points);
  if (clean.length < MIN_POINTS) return null;

  const fit = fitCircleToPoints(clean);
  if (!fit || fit.r < MIN_RADIUS_CSS) return null;

  const radii = clean.map((p) => Math.hypot(p.x - fit.cx, p.y - fit.cy));
  const avgR = radii.reduce((s, r) => s + r, 0) / radii.length;
  const deviations = radii.map((r) => Math.abs(r - avgR));
  const stdR = Math.sqrt(deviations.reduce((s, d) => s + d * d, 0) / deviations.length);
  const sortedDeviations = [...deviations].sort((a, b) => a - b);
  const p95Deviation = sortedDeviations[Math.min(sortedDeviations.length - 1, Math.floor(sortedDeviations.length * 0.95))];

  const first = clean[0];
  const last = clean[clean.length - 1];
  const closureGap = Math.hypot(first.x - last.x, first.y - last.y);
  if (closureGap > avgR * MAX_CLOSURE_R) return null;

  const { area, perimeter } = pathAreaAndPerimeter(clean, closureGap);
  const roundnessScore = perimeter > 0 ? clamp((4 * Math.PI * area) / (perimeter * perimeter), 0, 1) : 0;
  const angles = clean.map((p) => Math.atan2(p.y - fit.cy, p.x - fit.cx));
  const coverageScore = angularCoverageScore(angles);
  const windingScore = windingTurns(clean, fit.cx, fit.cy);
  const xs = clean.map((p) => p.x);
  const ys = clean.map((p) => p.y);
  const bw = Math.max(...xs) - Math.min(...xs);
  const bh = Math.max(...ys) - Math.min(...ys);
  const aspectScore = bw > 0 && bh > 0 ? Math.min(bw, bh) / Math.max(bw, bh) : 0;
  const simplifiedVertices = countSimplifiedVertices(clean, avgR);

  return {
    cx: fit.cx,
    cy: fit.cy,
    avgR,
    maxR: Math.max(...radii),
    stdR,
    p95Deviation,
    radialDeviation: stdR / avgR,
    p95RadialDeviation: p95Deviation / avgR,
    closureGap,
    closureRatio: closureGap / avgR,
    roundnessScore,
    coverageScore,
    windingScore,
    aspectScore,
    simplifiedVertices,
  };
}

function analyzeCircle(points) {
  const m = analyzeShapeMetrics(points);
  if (!m) return null;

  if (m.coverageScore < 0.55 || m.windingScore < 0.55) return null;

  const radialScore = clamp(1 - m.radialDeviation / 0.18, 0, 1);
  const p95Score = clamp(1 - m.p95RadialDeviation / 0.36, 0, 1);
  const roundnessScore = clamp((m.roundnessScore - 0.60) / 0.36, 0, 1);
  const aspectScore = clamp((m.aspectScore - 0.64) / 0.36, 0, 1);
  const coverageScore = clamp((m.coverageScore - 0.55) / 0.45, 0, 1);
  const windingScore = clamp(1 - Math.abs(1 - m.windingScore) / 0.42, 0, 1);
  const closureScore = clamp(1 - m.closureRatio / 0.62, 0, 1);

  const raw =
    radialScore * 0.40 +
    p95Score * 0.14 +
    roundnessScore * 0.20 +
    aspectScore * 0.10 +
    coverageScore * 0.07 +
    windingScore * 0.06 +
    closureScore * 0.03;

  const uncapped = Math.round(clamp(raw, 0, 1) * 100);
  let cap = 100;
  if (m.simplifiedVertices <= 4) cap = Math.min(cap, 8);
  else if (m.simplifiedVertices <= 5 && m.roundnessScore < 0.88) cap = Math.min(cap, 18);
  else if (m.simplifiedVertices <= 6 && m.roundnessScore < 0.86) cap = Math.min(cap, 30);

  if (m.roundnessScore < 0.62) cap = Math.min(cap, 10);
  else if (m.roundnessScore < 0.72) cap = Math.min(cap, 24);
  else if (m.roundnessScore < 0.80) cap = Math.min(cap, 44);

  if (m.radialDeviation > 0.32) cap = Math.min(cap, 8);
  else if (m.radialDeviation > 0.25) cap = Math.min(cap, 20);
  else if (m.radialDeviation > 0.19) cap = Math.min(cap, 42);

  if (m.closureRatio > 0.95) cap = Math.min(cap, 38);
  else if (m.closureRatio > 0.62) cap = Math.min(cap, 68);
  if (m.aspectScore < 0.58) cap = Math.min(cap, 18);

  return Math.min(uncapped, cap);
}

function normalizeDrawingPoints(points) {
  const clean = [];
  let prev = null;
  points.forEach((p) => {
    if (!p) return;
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) >= 1.5) {
      clean.push({ x: p.x, y: p.y });
      prev = p;
    }
  });
  return clean;
}

function fitCircleToPoints(points) {
  let sumX = 0;
  let sumY = 0;
  let sumXX = 0;
  let sumYY = 0;
  let sumXY = 0;
  let sumZ = 0;
  let sumZX = 0;
  let sumZY = 0;

  points.forEach((p) => {
    const z = p.x * p.x + p.y * p.y;
    sumX += p.x;
    sumY += p.y;
    sumXX += p.x * p.x;
    sumYY += p.y * p.y;
    sumXY += p.x * p.y;
    sumZ += z;
    sumZX += z * p.x;
    sumZY += z * p.y;
  });

  const solution = solve3x3(
    [
      [sumXX, sumXY, sumX],
      [sumXY, sumYY, sumY],
      [sumX, sumY, points.length],
    ],
    [sumZX, sumZY, sumZ]
  );
  if (!solution) return null;

  const [a, b, c] = solution;
  const cx = a / 2;
  const cy = b / 2;
  const rSquared = c + cx * cx + cy * cy;
  if (!Number.isFinite(rSquared) || rSquared <= 0) return null;
  return { cx, cy, r: Math.sqrt(rSquared) };
}

function solve3x3(matrix, vector) {
  const a = matrix.map((row, idx) => [...row, vector[idx]]);
  for (let col = 0; col < 3; col++) {
    let pivot = col;
    for (let row = col + 1; row < 3; row++) {
      if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) pivot = row;
    }
    if (Math.abs(a[pivot][col]) < 1e-9) return null;
    if (pivot !== col) [a[pivot], a[col]] = [a[col], a[pivot]];
    const divisor = a[col][col];
    for (let c = col; c < 4; c++) a[col][c] /= divisor;
    for (let row = 0; row < 3; row++) {
      if (row === col) continue;
      const factor = a[row][col];
      for (let c = col; c < 4; c++) a[row][c] -= factor * a[col][c];
    }
  }
  return [a[0][3], a[1][3], a[2][3]];
}

function pathAreaAndPerimeter(points, closureGap) {
  let perimeter = closureGap;
  let twiceArea = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const next = points[(i + 1) % points.length];
    twiceArea += p.x * next.y - next.x * p.y;
    if (i < points.length - 1) perimeter += Math.hypot(next.x - p.x, next.y - p.y);
  }
  return {
    area: Math.abs(twiceArea) / 2,
    perimeter,
  };
}

function angularCoverageScore(angles) {
  const sorted = angles.map(normalizeAngle).sort((a, b) => a - b);
  let maxGap = 0;
  for (let i = 1; i < sorted.length; i++) maxGap = Math.max(maxGap, sorted[i] - sorted[i - 1]);
  maxGap = Math.max(maxGap, sorted[0] + 2 * Math.PI - sorted[sorted.length - 1]);
  return clamp(1 - maxGap / (Math.PI * 1.35), 0, 1);
}

function windingTurns(points, cx, cy) {
  let total = 0;
  let prev = Math.atan2(points[0].y - cy, points[0].x - cx);
  for (let i = 1; i < points.length; i++) {
    const current = Math.atan2(points[i].y - cy, points[i].x - cx);
    let diff = current - prev;
    while (diff > Math.PI) diff -= 2 * Math.PI;
    while (diff < -Math.PI) diff += 2 * Math.PI;
    total += diff;
    prev = current;
  }
  return Math.abs(total) / (2 * Math.PI);
}

function countSimplifiedVertices(points, avgR) {
  if (points.length < 3 || avgR <= 0) return points.length;
  const closed = [...points];
  const first = closed[0];
  const last = closed[closed.length - 1];
  if (Math.hypot(first.x - last.x, first.y - last.y) > avgR * 0.18) closed.push(first);
  const simplified = simplifyPolyline(closed, avgR * 0.12);
  const count = simplified.length > 1
    && Math.hypot(simplified[0].x - simplified[simplified.length - 1].x, simplified[0].y - simplified[simplified.length - 1].y) < avgR * 0.18
    ? simplified.length - 1
    : simplified.length;
  return count;
}

function simplifyPolyline(points, tolerance) {
  if (points.length <= 2) return points;
  let maxDistance = 0;
  let splitIndex = 0;
  const start = points[0];
  const end = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const distance = perpendicularDistance(points[i], start, end);
    if (distance > maxDistance) {
      maxDistance = distance;
      splitIndex = i;
    }
  }

  if (maxDistance <= tolerance) return [start, end];
  const left = simplifyPolyline(points.slice(0, splitIndex + 1), tolerance);
  const right = simplifyPolyline(points.slice(splitIndex), tolerance);
  return left.slice(0, -1).concat(right);
}

function perpendicularDistance(point, start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  if (dx === 0 && dy === 0) return Math.hypot(point.x - start.x, point.y - start.y);
  const t = clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy), 0, 1);
  const x = start.x + t * dx;
  const y = start.y + t * dy;
  return Math.hypot(point.x - x, point.y - y);
}

function analyzeRegularPolygon(points, sides) {
  const m = analyzeShapeMetrics(points);
  if (!m || m.coverageScore < 0.25) return null;

  const harmonic = computeHarmonicSignal(points, m.cx, m.cy, m.avgR, sides);
  if (!harmonic) return null;

  const closureScore = Math.max(0, 1 - m.closureGap / (m.avgR * 1.6));
  const cornerScore = clamp((m.stdR / m.avgR - 0.07) / 0.24, 0, 1);
  const aspectBonus = sides === 4 ? m.aspectScore : 1;

  const raw =
    harmonic.signal * 0.38 +
    cornerScore * 0.24 +
    closureScore * 0.18 +
    m.coverageScore * 0.12 +
    aspectBonus * 0.08;

  if (harmonic.signal < 0.14) return null;
  return Math.round(Math.max(0, Math.min(1, raw)) * 100);
}

/**
 * Approximates how strongly a drawing matches a regular n-gon by checking
 * whether radial distance changes contain a dominant harmonic at `targetK`.
 * Returns a normalized `signal` value between 0 and 1.
 */
function computeHarmonicSignal(points, cx, cy, avgR, targetK) {
  if (avgR <= HARMONIC_EPSILON) return { signal: 0 };
  const bins = HARMONIC_ANALYSIS_BINS;
  const sums = Array.from({ length: bins }, () => ({ value: 0, count: 0 }));

  points.forEach((p) => {
    const angle = normalizeAngle(Math.atan2(p.y - cy, p.x - cx));
    const idx = Math.min(bins - 1, Math.floor((angle / (2 * Math.PI)) * bins));
    const r = Math.hypot(p.x - cx, p.y - cy);
    sums[idx].value += r;
    sums[idx].count += 1;
  });

  const rs = sums.map((bin) => (bin.count ? bin.value / bin.count : avgR));
  const amps = {};

  for (let k = 1; k <= 8; k++) {
    let c = 0;
    let s = 0;
    for (let i = 0; i < bins; i++) {
      const theta = (i / bins) * 2 * Math.PI;
      const dev = (rs[i] - avgR) / Math.max(HARMONIC_EPSILON, avgR);
      c += dev * Math.cos(k * theta);
      s += dev * Math.sin(k * theta);
    }
    amps[k] = Math.hypot(c, s) / bins;
  }

  const target = amps[targetK] || 0;
  let competitor = 0;
  for (let k = 1; k <= 8; k++) {
    if (k === targetK) continue;
    competitor = Math.max(competitor, amps[k]);
  }

  return {
    signal: target / (target + competitor + HARMONIC_EPSILON),
  };
}

function estimatePolygonOrientation(points, sides) {
  const m = analyzeShapeMetrics(points);
  if (!m) return -Math.PI / 2;

  let c = 0;
  let s = 0;
  points.forEach((p) => {
    const theta = Math.atan2(p.y - m.cy, p.x - m.cx);
    c += Math.cos(sides * theta);
    s += Math.sin(sides * theta);
  });

  return Math.atan2(s, c) / sides;
}

function normalizeAngle(a) {
  let angle = a;
  while (angle < 0) angle += 2 * Math.PI;
  while (angle >= 2 * Math.PI) angle -= 2 * Math.PI;
  return angle;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function setupPlayerButtons() {
  PLAYERS.forEach(({ id }) => {
    $id(`freeze${id}`)?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      requestSubmitPlayer(id);
    });
    $id(`clear${id}`)?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      clearPlayerDrawing(id);
    });
  });
}

function closeSubmitConfirm(id) {
  $id(`submitConfirm${id}`)?.remove();
}

function requestSubmitPlayer(id) {
  const ps = playerState[id];
  if (ps.frozen || ps.score === null || gamePhase !== 'playing') return;
  closeSubmitConfirm(id);
  const wrap = $id(`wrap${id}`);
  if (!wrap) return;

  const overlay = document.createElement('div');
  overlay.className = 'submit-confirm';
  overlay.id = `submitConfirm${id}`;
  overlay.innerHTML = `
    <div class="submit-confirm__card" role="dialog" aria-modal="true" aria-label="Zeichnung abgeben">
      <div class="submit-confirm__title">Abgeben?</div>
      <div class="submit-confirm__text">Danach kannst du deine Zeichnung nicht mehr ändern.</div>
      <div class="submit-confirm__actions">
        <button class="submit-confirm__btn" type="button" aria-label="Abbrechen" data-submit-cancel>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M6 6 18 18M18 6 6 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
          </svg>
        </button>
        <button class="submit-confirm__btn submit-confirm__btn--yes" type="button" aria-label="Abgeben bestätigen" data-submit-confirm>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M20 6 9 17l-5-5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </button>
      </div>
    </div>
  `;
  overlay.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.target.closest('[data-submit-confirm]')) {
      closeSubmitConfirm(id);
      freezePlayer(id);
      return;
    }
    if (e.target.closest('[data-submit-cancel]') || e.target === overlay) closeSubmitConfirm(id);
  });
  wrap.appendChild(overlay);
}

function clearPlayerDrawing(id) {
  if (gamePhase !== 'playing') return;
  const ps = playerState[id];
  if (ps.frozen) return;
  closeSubmitConfirm(id);
  ps.points = [];
  ps.currentStroke = [];
  ps.currentStrokeWidths = [];
  ps.score = null;
  ps.submittedAt = null;

  const canvas = $id(`canvas${id}`);
  if (canvas) clearCanvas(canvas);
  updateScoreDisplay(id, null);

  const freezeBtn = $id(`freeze${id}`);
  if (freezeBtn) {
    freezeBtn.disabled = true;
    freezeBtn.classList.remove('freeze-btn--frozen');
  }

  const hint = $id(`hint${id}`);
  if (hint) hint.classList.remove('hint--hidden');
}

function freezePlayer(id) {
  const ps = playerState[id];
  if (ps.frozen || ps.score === null || gamePhase !== 'playing') return;

  ps.frozen = true;
  ps.submittedAt = performance.now();
  const btn = $id(`freeze${id}`);
  if (!btn) return;
  btn.disabled = true;
  btn.classList.add('freeze-btn--frozen');

  const canvas = $id(`canvas${id}`);
  if (canvas) canvas.classList.add('canvas--frozen');

  if (PLAYERS.every((player) => playerState[player.id].frozen)) {
    endLevel(true);
  }
}

function updateScoreDisplay(playerId, score) {
  const el = $id(`score${playerId}`);
  if (!el) return;
  if (score === null || Number.isNaN(score)) {
    el.textContent = '–';
    delete el.dataset.quality;
    return;
  }

  el.textContent = `${score} %`;
  el.dataset.quality = score >= 80 ? 'high' : score >= 50 ? 'mid' : 'low';
}

function applyLevelUI() {
  const level = getLevel();
  const labelEl = $id('cmLabel');
  if (labelEl) labelEl.textContent = 'Sekunden';

  PLAYERS.forEach(({ id }) => {
    const ps = playerState[id];
    ps.score = null;
    ps.frozen = false;
    ps.activePointer = null;
    ps.points = [];
    ps.currentStroke = [];
    ps.currentStrokeWidths = [];
    ps.submittedAt = null;
    closeSubmitConfirm(id);

    updateScoreDisplay(id, null);

    const hint = $id(`hint${id}`);
    if (hint) {
      hint.textContent = level.hint;
      hint.classList.remove('hint--hidden');
    }

    const canvas = $id(`canvas${id}`);
    if (canvas) {
      canvas.classList.remove('canvas--frozen');
      clearCanvas(canvas);
    }

    const freezeBtn = $id(`freeze${id}`);
    if (freezeBtn) {
      freezeBtn.classList.remove('freeze-btn--frozen');
      freezeBtn.disabled = true;
    }

    const clearBtn = $id(`clear${id}`);
    if (clearBtn) {
      clearBtn.hidden = false;
      clearBtn.disabled = true;
    }
  });
}

function resetLevelResults() {
  LEVELS.forEach((level) => {
    PLAYERS.forEach(({ id }) => {
      levelResults[level.key][id] = null;
    });
  });
}

function restartGameKeepNames() {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
  stopTimerWarningAudio();
  stopResultInfoVoice(false);
  document.body.classList.remove('cm-body--name-entry', 'cm-body--results');
  $id('resultsOverlay').hidden = true;
  $id('readyOverlay').hidden = true;
  PLAYERS.forEach(({ id }) => {
    $id(`nameEntry${id}`)?.remove();
    setPlayerSignatureTitle(id);
  });
  currentLevelIndex = 0;
  resetLevelResults();
  applyLevelUI();
  startCountdown();
}

function startCountdown() {
  gamePhase = 'countdown';
  document.body.classList.remove('cm-body--name-entry', 'cm-body--results');
  document.body.classList.add('cm-body--pre-name-entry');
  stopTimerWarningAudio();
  window.TaurusAudio?.playKey?.('global', 'countdown');
  const level = getLevel();
  const overlay = $id('countdownOverlay');
  const numEl = $id('cdNumber');
  const title = $id('cdTitle');
  const subtitle = $id('cdSubtitle');

  if (title) title.textContent = level.name;
  if (subtitle) subtitle.textContent = level.subtitle;

  let count = COUNTDOWN_FROM;
  overlay.style.display = '';
  overlay.hidden = false;
  overlay.classList.remove('overlay--hidden');

  const animate = () => {
    if (!numEl) return;
    numEl.classList.remove('cd-number--go');
    void numEl.offsetWidth;
    numEl.textContent = count;
  };

  animate();

  const tick = () => {
    count--;
    if (count <= 0) {
      if (numEl) {
        numEl.classList.add('cd-number--go');
        void numEl.offsetWidth;
        numEl.textContent = 'LOS!';
      }
      setTimeout(() => {
        overlay.classList.add('overlay--hidden');
        setTimeout(() => {
          hideCountdownOverlay();
          startLevel();
        }, 420);
      }, 750);
    } else {
      animate();
      setTimeout(tick, 1000);
    }
  };

  setTimeout(tick, 1000);
}

function hideCountdownOverlay() {
  const overlay = $id('countdownOverlay');
  if (!overlay) return;
  overlay.hidden = true;
  overlay.style.display = 'none';
  overlay.classList.remove('overlay--hidden');
}

function startLevel() {
  gamePhase = 'playing';
  document.body.classList.remove('cm-body--pre-name-entry');
  timeLeft = GAME_DURATION;
  lastTimerWarningSecond = null;
  const labelEl = $id('cmLabel');
  if (labelEl) labelEl.textContent = 'Sekunden';
  window.TaurusAudio?.startAppBackgroundMusic?.('line-master', { volume: 0, fadeTo: 1, fadeMs: 900 });
  renderTimer();

  PLAYERS.forEach(({ id }) => {
    const clearBtn = $id(`clear${id}`);
    if (clearBtn && !clearBtn.hidden) clearBtn.disabled = false;
  });

  timerHandle = setInterval(() => {
    timeLeft--;
    renderTimer();
    if (timeLeft <= 0) {
      clearInterval(timerHandle);
      endLevel();
    }
  }, 1000);
}

function renderTimer() {
  const el = $id('cmTimer');
  if (!el) return;
  el.textContent = timeLeft;
  if (timeLeft <= TIMER_WARNING_THRESHOLD) {
    el.classList.add('cm-timer--urgent');
    if (timeLeft === TIMER_WARNING_THRESHOLD && lastTimerWarningSecond !== timeLeft) {
      lastTimerWarningSecond = timeLeft;
      startTimerWarningAudio();
    }
  }
  else el.classList.remove('cm-timer--urgent');
}

function startTimerWarningAudio() {
  if (window.TaurusAudio?.isMuted?.()) return;
  const src = window.TaurusAudio?.resolveAudioFile?.('global', 'timer_warning');
  if (!src) return;
  stopTimerWarningAudio();
  timerWarningAudio = new Audio(src);
  timerWarningAudio.loop = false;
  timerWarningAudio.volume = 1;
  const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
  if (AudioContextCtor) {
    try {
      timerWarningAudioContext = new AudioContextCtor();
      const source = timerWarningAudioContext.createMediaElementSource(timerWarningAudio);
      const gain = timerWarningAudioContext.createGain();
      gain.gain.value = TIMER_WARNING_GAIN;
      source.connect(gain).connect(timerWarningAudioContext.destination);
      timerWarningAudioContext.resume?.();
    } catch (_) {
      timerWarningAudioContext = null;
    }
  }
  timerWarningAudio.addEventListener('ended', stopTimerWarningAudio, { once: true });
  timerWarningAudio.play().catch(() => {});
}

function stopTimerWarningAudio() {
  if (!timerWarningAudio) return;
  const audio = timerWarningAudio;
  const context = timerWarningAudioContext;
  timerWarningAudio = null;
  timerWarningAudioContext = null;
  audio.pause();
  audio.currentTime = 0;
  if (context && context.state !== 'closed') context.close().catch(() => {});
}

function scheduleResultInfoAutoVoice() {
  if (resultInfoAutoPlayed) return;
  resultInfoAutoPlayed = true;
  clearTimeout(resultInfoAutoTimer);
  resultInfoAutoTimer = setTimeout(() => {
    if (gamePhase === 'finished' && !$id('resultsOverlay')?.hidden) {
      playResultInfoVoice({ manual: false });
    }
  }, RESULT_INFO_AUTO_DELAY_MS);
}

async function playResultInfoVoice({ manual = true } = {}) {
  if (window.TaurusAudio?.isMuted?.()) return;
  const src = window.TaurusAudio?.resolveAudioFile?.('line-master', 'result_info_voice');
  if (!src) return;
  if (manual) {
    resultInfoAutoPlayed = true;
    clearTimeout(resultInfoAutoTimer);
  }
  stopResultInfoVoice(false);
  resultInfoAudio = new Audio(src);
  resultInfoAudio.volume = 1;
  resultInfoAudio.addEventListener('ended', () => stopResultInfoVoice(true), { once: true });

  try {
    await window.TaurusAudio?.fadeAppMusicTo?.(RESULT_INFO_MUSIC_DUCK_VOLUME, RESULT_INFO_MUSIC_DUCK_FADE_MS);
    await resultInfoAudio.play();
  } catch (_) {
    stopResultInfoVoice(true);
  }
}

function stopResultInfoVoice(restoreMusic = true) {
  clearTimeout(resultInfoAutoTimer);
  resultInfoAutoTimer = null;
  if (!resultInfoAudio) {
    if (restoreMusic) window.TaurusAudio?.fadeAppMusicTo?.(1, RESULT_INFO_MUSIC_RESTORE_FADE_MS);
    return;
  }
  const audio = resultInfoAudio;
  resultInfoAudio = null;
  audio.pause();
  audio.currentTime = 0;
  if (restoreMusic) window.TaurusAudio?.fadeAppMusicTo?.(1, RESULT_INFO_MUSIC_RESTORE_FADE_MS);
}

function resultBadgeMarkup(isWinner) {
  return isWinner ? '<div class="result-badge">Gewinner!</div>' : '<div class="result-badge-spacer" aria-hidden="true"></div>';
}

function getDailyHighscore() {
  try {
    const raw = sessionStorage.getItem(DAILY_HIGHSCORE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

function setDailyHighscore(entry) {
  try {
    sessionStorage.setItem(DAILY_HIGHSCORE_KEY, JSON.stringify(entry));
  } catch (_) {}
}

function updateDailyHighscore(winner) {
  if (!winner || winner.avg === null) return getDailyHighscore();
  const current = getDailyHighscore();
  if (current && Number(current.score) >= winner.avg) return current;
  const ps = playerState[winner.id];
  const entry = {
    score: winner.avg,
    playerId: winner.id,
    color: winner.color,
    nameImage: ps?.nameImage || null,
  };
  setDailyHighscore(entry);
  return entry;
}

function renderDailyHighscore(entry) {
  const el = $id('dailyHighscore');
  if (!el) return;
  if (!entry || !Number.isFinite(Number(entry.score))) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  const nameMarkup = entry.nameImage
    ? `<img class="daily-highscore__signature" src="${svgDataUrl(entry.nameImage)}" alt="Highscore Name" draggable="false">`
    : `<span class="daily-highscore__fallback">Spieler ${entry.playerId}</span>`;
  el.innerHTML = `
    <span class="daily-highscore__label">Highscore heute</span>
    <span class="daily-highscore__name" style="color:${entry.color || '#eeeeff'}">${nameMarkup}</span>
    <span class="daily-highscore__score" style="color:${entry.color || '#eeeeff'}">${entry.score} %</span>
  `;
  el.hidden = false;
}

function endLevel() {
  if (gamePhase !== 'playing') return;
  gamePhase = 'ready';
  stopTimerWarningAudio();
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }

  PLAYERS.forEach(({ id }) => {
    levelResults[getLevel().key][id] = playerState[id].score;
    if (!playerState[id].frozen) playerState[id].submittedAt = Number.POSITIVE_INFINITY;

    const freezeBtn = $id(`freeze${id}`);
    if (freezeBtn) freezeBtn.disabled = true;
    const clearBtn = $id(`clear${id}`);
    if (clearBtn) clearBtn.disabled = true;
  });

  const timerEl = $id('cmTimer');
  const labelEl = $id('cmLabel');
  if (timerEl) {
    timerEl.textContent = '0';
    timerEl.classList.add('cm-timer--urgent');
  }
  if (labelEl) labelEl.textContent = 'Zeit um!';

  if (currentLevelIndex >= LEVELS.length - 1) {
    setTimeout(showResults, 1000);
    return;
  }

  setTimeout(showReadyOverlay, 500);
}

function showReadyOverlay() {
  const overlay = $id('readyOverlay');
  const grid = $id('readyGrid');
  const title = $id('readyTitle');
  const subtitle = $id('readySubtitle');
  const nextBtn = $id('readyNextBtn');
  const nextLevel = LEVELS[currentLevelIndex + 1];
  if (!overlay || !grid || !nextLevel || !nextBtn) return;

  if (title) title.textContent = `Auswertung · ${getLevel().name}`;
  if (subtitle) subtitle.textContent = `Nächstes Level: ${nextLevel.name}`;
  nextBtn.textContent = 'Weiter';

  grid.innerHTML = PLAYERS.map(({ id }) => {
    const score = playerState[id].score;
    const text = score === null ? '–' : `${score}%`;
    return `<div class="ready-item">${playerNameMarkup(id, 'ready-signature')}: ${text}</div>`;
  }).join('');

  overlay.hidden = false;
}

function showResults() {
  gamePhase = 'finished';
  stopResultInfoVoice(false);
  const overlay = $id('resultsOverlay');
  const grid = $id('resultsGrid');
  if (!overlay || !grid) return;

  const ranked = PLAYERS.map((p) => {
    const byLevel = LEVELS.map((level) => levelResults[level.key][p.id]);
    const values = byLevel.filter((v) => typeof v === 'number');
    const avg = values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : null;
    return {
      id: p.id,
      color: p.accentColor,
      byLevel,
      avg,
      submittedAt: playerState[p.id].submittedAt ?? Number.POSITIVE_INFINITY,
    };
  }).sort((a, b) => {
    const scoreDiff = (b.avg ?? -1) - (a.avg ?? -1);
    if (scoreDiff !== 0) return scoreDiff;
    const timeDiff = (a.submittedAt ?? Number.POSITIVE_INFINITY) - (b.submittedAt ?? Number.POSITIVE_INFINITY);
    if (timeDiff !== 0) return timeDiff;
    return a.id - b.id;
  });

  const medals = ['🥇', '🥈', '🥉', '4.'];
  renderDailyHighscore(updateDailyHighscore(ranked[0]));

  grid.innerHTML = ranked.map((p, idx) => {
    const isWinner = idx === 0 && p.avg !== null;
    const scoreText = p.avg !== null ? `${p.avg} %` : '–';

    return `
      <div class="result-item ${isWinner ? 'result-item--winner' : ''}">
        <div class="result-rank">${medals[idx]}</div>
        <div class="result-name" style="color:${p.color}">${playerNameMarkup(p.id, 'result-signature')}</div>
        ${resultBadgeMarkup(isWinner)}
        <div class="result-score" style="color:${p.color}">${scoreText}</div>
      </div>`;
  }).join('');

  document.body.classList.add('cm-body--results');
  overlay.hidden = false;
  scheduleResultInfoAutoVoice();
}
