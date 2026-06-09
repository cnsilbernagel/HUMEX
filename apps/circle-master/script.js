'use strict';

const GAME_DURATION = 90;
const COUNTDOWN_FROM = 3;
const MIN_POINTS = 28;
const MIN_RADIUS_CSS = 22;
const MAX_CLOSURE_R = 2.2;
const TIMER_WARNING_THRESHOLD = 10;
const TIMER_WARNING_GAIN = 1.7;
const CIRCLE_RADIAL_TOLERANCE = 0.16;
const CIRCLE_MIN_ROUNDNESS = 0.84;
const CIRCLE_ROUNDNESS_RANGE = 0.16;
// 72 bins = 5° resolution across 360°, used to sample radial distance per angle segment for harmonic shape matching.
const HARMONIC_ANALYSIS_BINS = 72;
const HARMONIC_EPSILON = 1e-6;

function getCirclePlayerCount() {
  const fromRuntime = window.TaurusRuntime?.getPlayerCount?.();
  const parsed = Number.isInteger(fromRuntime)
    ? fromRuntime
    : parseInt(localStorage.getItem('taurus_players'), 10);
  if (parsed === 2 || parsed === 4) return parsed;
  window.TaurusRuntime?.setPlayerCount?.(4);
  return 4;
}

const PLAYER_COUNT = (() => {
  return getCirclePlayerCount();
})();

const ALL_PLAYER_CONFIGS = [
  { id: 1, rotated: PLAYER_COUNT === 2, accentColor: '#3b82f6' },
  { id: 2, rotated: false, accentColor: '#8b5cf6' },
  { id: 3, rotated: true, accentColor: '#14b8a6' },
  { id: 4, rotated: true, accentColor: '#f59e0b' },
];
const PLAYERS = ALL_PLAYER_CONFIGS.filter((p) => p.id <= PLAYER_COUNT);

const LEVELS = [
  {
    key: 'circle',
    name: 'Kreis-Meister',
    subtitle: 'Zeichne in 90 Sekunden den perfekten Kreis!',
    hint: '○',
    clearOnDown: true,
    analyzer: analyzeCircle,
    shape: 'circle',
  },
];

let currentLevelIndex = 0;
let gamePhase = 'countdown';
let timerHandle = null;
let timerWarningAudio = null;
let timerWarningAudioContext = null;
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
    points: [],
    currentStroke: [],
  };
});

const $id = (id) => document.getElementById(id);

document.addEventListener('DOMContentLoaded', () => {
  const boot = () => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        initCanvases();
        setupPlayerButtons();
        applyLevelUI();
        startCountdown();
      });
    });
  };
  Promise.resolve(window.TaurusRuntime?.awaitLaunchStart?.()).then(boot);

  $id('playAgainBtn')?.addEventListener('click', () => {
    window.location.href = window.location.pathname;
  });
  document.querySelectorAll('a[href="../../"]').forEach((link) => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      navigateWithFade(link.href);
    });
  });
  $id('readyNextBtn')?.addEventListener('click', () => {
    $id('readyOverlay').hidden = true;
    currentLevelIndex += 1;
    applyLevelUI();
    startCountdown();
  });
});

function getLevel() {
  return LEVELS[currentLevelIndex];
}

function initCanvases() {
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

function setupDrawing(canvas, player) {
  canvas.addEventListener('pointerdown', (e) => onDown(e, canvas, player));
  canvas.addEventListener('pointermove', (e) => onMove(e, canvas, player));
  canvas.addEventListener('pointerup', (e) => onUp(e, canvas, player));
  canvas.addEventListener('pointercancel', (e) => onUp(e, canvas, player));
}

function eventToCanvasPoint(e, canvas, rotated) {
  const rect = canvas.getBoundingClientRect();
  let x = e.clientX - rect.left;
  let y = e.clientY - rect.top;
  if (rotated) {
    x = rect.width - x;
    y = rect.height - y;
  }
  return { x, y };
}

function onDown(e, canvas, player) {
  const level = getLevel();
  if (gamePhase !== 'playing') return;
  if (playerState[player.id].frozen) return;
  if (playerState[player.id].activePointer !== null) return;

  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);

  const ps = playerState[player.id];
  ps.activePointer = e.pointerId;
  ps.currentStroke = [];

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
  ps.points.push(pt);
}

function onMove(e, canvas, player) {
  if (gamePhase !== 'playing') return;
  const ps = playerState[player.id];
  if (ps.frozen) return;
  if (ps.activePointer !== e.pointerId) return;

  e.preventDefault();

  const pt = eventToCanvasPoint(e, canvas, player.rotated);
  const prev = ps.currentStroke[ps.currentStroke.length - 1];
  ps.currentStroke.push(pt);
  ps.points.push(pt);

  const ctx = canvas.getContext('2d');
  ctx.beginPath();
  ctx.strokeStyle = player.accentColor;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (prev) {
    ctx.moveTo(prev.x, prev.y);
    ctx.lineTo(pt.x, pt.y);
  } else {
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
  }
  ctx.stroke();
}

function onUp(e, canvas, player) {
  const ps = playerState[player.id];
  if (ps.activePointer !== e.pointerId) return;
  ps.activePointer = null;
  ps.currentStroke = [];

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

  renderShapeResult(canvas, ps.points, score, level);

  const freezeBtn = $id(`freeze${player.id}`);
  if (freezeBtn && !ps.frozen) freezeBtn.disabled = false;
}

function compactPoints(points) {
  return points.filter(Boolean);
}

function clearCanvas(canvas) {
  const ctx = canvas.getContext('2d');
  const { w, h } = cssSize(canvas);
  ctx.clearRect(0, 0, w, h);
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

function renderShapeResult(canvas, pointsWithBreaks, score, level) {
  const ctx = canvas.getContext('2d');
  const { w, h } = cssSize(canvas);
  ctx.clearRect(0, 0, w, h);
  const points = compactPoints(pointsWithBreaks);
  if (points.length < 2) return;

  const strokeColor = qualityColor(score);
  redrawPath(canvas, pointsWithBreaks, strokeColor, 3.5);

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

function analyzeShapeMetrics(points) {
  if (points.length < MIN_POINTS) return null;

  const cx = points.reduce((s, p) => s + p.x, 0) / points.length;
  const cy = points.reduce((s, p) => s + p.y, 0) / points.length;
  const radii = points.map((p) => Math.hypot(p.x - cx, p.y - cy));
  const avgR = radii.reduce((s, r) => s + r, 0) / radii.length;
  const maxR = Math.max(...radii);
  if (avgR < MIN_RADIUS_CSS) return null;

  const variance = radii.reduce((s, r) => s + (r - avgR) ** 2, 0) / radii.length;
  const stdR = Math.sqrt(variance);

  const first = points[0];
  const last = points[points.length - 1];
  const closureGap = Math.hypot(first.x - last.x, first.y - last.y);
  if (closureGap > avgR * MAX_CLOSURE_R) return null;

  let perimeter = closureGap;
  let twiceArea = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const next = points[(i + 1) % points.length];
    twiceArea += p.x * next.y - next.x * p.y;
    if (i < points.length - 1) {
      perimeter += Math.hypot(next.x - p.x, next.y - p.y);
    }
  }
  const area = Math.abs(twiceArea) / 2;
  const roundnessScore = perimeter > 0
    ? clamp((4 * Math.PI * area) / (perimeter * perimeter), 0, 1)
    : 0;

  const angles = points.map((p) => Math.atan2(p.y - cy, p.x - cx));
  const sorted = [...angles].sort((a, b) => a - b);
  let maxGap = 0;
  for (let i = 1; i < sorted.length; i++) {
    maxGap = Math.max(maxGap, sorted[i] - sorted[i - 1]);
  }
  maxGap = Math.max(maxGap, sorted[0] + 2 * Math.PI - sorted[sorted.length - 1]);
  const coverageScore = Math.max(0, 1 - Math.max(0, maxGap - Math.PI / 3) / (Math.PI / 2));

  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const bw = Math.max(...xs) - Math.min(...xs);
  const bh = Math.max(...ys) - Math.min(...ys);

  return {
    cx,
    cy,
    avgR,
    maxR,
    stdR,
    closureGap,
    roundnessScore,
    coverageScore,
    aspectScore: bw > 0 && bh > 0 ? Math.min(bw, bh) / Math.max(bw, bh) : 0,
  };
}

function analyzeCircle(points) {
  const m = analyzeShapeMetrics(points);
  if (!m) return null;

  const radialScore = clamp(1 - (m.stdR / m.avgR) / CIRCLE_RADIAL_TOLERANCE, 0, 1);
  const roundnessScore = clamp(
    (m.roundnessScore - CIRCLE_MIN_ROUNDNESS) / CIRCLE_ROUNDNESS_RANGE,
    0,
    1
  );
  const closureScore = Math.max(0, 1 - m.closureGap / (m.avgR * 1.4));
  if (m.coverageScore < 0.25) return null;

  const raw =
    roundnessScore * 0.60 +
    radialScore * 0.30 +
    closureScore * 0.06 +
    m.coverageScore * 0.04;

  const uncapped = Math.round(Math.max(0, Math.min(1, raw)) * 100);
  if (m.roundnessScore < 0.70) return Math.min(uncapped, 20);
  if (m.roundnessScore < 0.82) return Math.min(uncapped, 35);

  return uncapped;
}

function navigateWithFade(targetHref) {
  const overlay = document.createElement('div');
  overlay.className = 'nav-fade';
  document.body.appendChild(overlay);
  requestAnimationFrame(() => {
    overlay.classList.add('nav-fade--visible');
  });
  setTimeout(() => {
    window.location.href = targetHref;
  }, 650);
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
      freezePlayer(id);
    });
    $id(`clear${id}`)?.addEventListener('click', () => clearPlayerDrawing(id));
  });
}

function clearPlayerDrawing(id) {
  if (gamePhase !== 'playing') return;
  const ps = playerState[id];
  if (ps.frozen) return;
  ps.points = [];
  ps.currentStroke = [];
  ps.score = null;

  const canvas = $id(`canvas${id}`);
  if (canvas) clearCanvas(canvas);
  updateScoreDisplay(id, null);

  const freezeBtn = $id(`freeze${id}`);
  if (freezeBtn) {
    freezeBtn.disabled = true;
    freezeBtn.classList.remove('freeze-btn--frozen');
    freezeBtn.textContent = '✅ Einreichen';
  }

  const hint = $id(`hint${id}`);
  if (hint) hint.classList.remove('hint--hidden');
}

function freezePlayer(id) {
  const ps = playerState[id];
  if (ps.frozen || ps.score === null || gamePhase !== 'playing') return;

  ps.frozen = true;
  const btn = $id(`freeze${id}`);
  if (!btn) return;
  btn.textContent = '✅ Eingereicht';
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
      freezeBtn.textContent = '✅ Einreichen';
      freezeBtn.classList.remove('freeze-btn--frozen');
      freezeBtn.disabled = true;
    }

    const clearBtn = $id(`clear${id}`);
    if (clearBtn) {
      clearBtn.hidden = !!level.clearOnDown;
      clearBtn.disabled = level.clearOnDown;
    }
  });
}

function startCountdown() {
  gamePhase = 'countdown';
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
          overlay.hidden = true;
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

function startLevel() {
  gamePhase = 'playing';
  timeLeft = GAME_DURATION;
  lastTimerWarningSecond = null;
  window.TaurusAudio?.startAppBackgroundMusic?.('circle-master', { volume: 0, fadeTo: 1, fadeMs: 900 });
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

function resultBadgeMarkup(isWinner) {
  return isWinner ? '<div class="result-badge">Gewinner!</div>' : '<div class="result-badge-spacer" aria-hidden="true"></div>';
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
    return `<div class="ready-item">Spieler ${id}: ${text}</div>`;
  }).join('');

  overlay.hidden = false;
}

function showResults() {
  gamePhase = 'finished';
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
    };
  }).sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1));

  const medals = ['🥇', '🥈', '🥉', '4.'];

  grid.innerHTML = ranked.map((p, idx) => {
    const isWinner = idx === 0 && p.avg !== null;
    const scoreText = p.avg !== null ? `${p.avg} %` : '–';

    return `
      <div class="result-item ${isWinner ? 'result-item--winner' : ''}">
        <div class="result-rank">${medals[idx]}</div>
        <div class="result-name" style="color:${p.color}">Spieler ${p.id}</div>
        ${resultBadgeMarkup(isWinner)}
        <div class="result-score" style="color:${p.color}">${scoreText}</div>
      </div>`;
  }).join('');

  overlay.hidden = false;
}
