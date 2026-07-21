'use strict';

const ROUNDS_PER_LEVEL = 10;
const LEVELS = [
  { name: 'Level 1', label: 'Einstieg', roundMs: 3000, swapButtons: false, colorButtons: false, voiceKey: 'level_1_voice' },
  { name: 'Level 2', label: 'Zeitdruck', roundMs: 2000, swapButtons: false, colorButtons: false, voiceKey: 'level_2_voice' },
  { name: 'Level 3', label: 'Vertauscht', roundMs: 1500, swapButtons: true, colorButtons: false, voiceKey: 'level_3_voice' },
  { name: 'Level 4', label: 'Interferenz', roundMs: 1200, swapButtons: true, colorButtons: true, voiceKey: 'level_4_voice' },
];
const TOTAL_ROUNDS = LEVELS.length * ROUNDS_PER_LEVEL;
const PERSONAL_COUNTDOWN_FROM = 3;
const NAME_MIN_POINTS = 4;
const RESULT_INFO_MUSIC_DUCK_VOLUME = 0.2;
const RESULT_INFO_MUSIC_DUCK_FADE_MS = 650;
const RESULT_INFO_MUSIC_RESTORE_FADE_MS = 900;
const RESULT_INFO_AUTO_DELAY_MS = 3000;
let resultInfoAudio = null;
let resultInfoAutoPlayed = false;
let resultInfoAutoTimer = null;
let tickAudio = null;
let roundInterval = null;
let roundTimeout = null;
let startCountdownTimer = null;
let nextRoundTimer = null;
let gameState = {
  phase: 'waiting',
  currentRound: 0,
  prompt: null,
  roundStart: 0,
  roundMs: LEVELS[0].roundMs,
  announcedLevelIndex: -1,
};

function getStroopPlayerCount() {
  const fromRuntime = window.TaurusRuntime?.getPlayerCount?.();
  const parsed = Number.isInteger(fromRuntime)
    ? fromRuntime
    : parseInt(localStorage.getItem('taurus_players'), 10);
  if (parsed === 2 || parsed === 4) return parsed;
  window.TaurusRuntime?.setPlayerCount?.(4);
  return 4;
}

const PLAYER_COUNT = getStroopPlayerCount();
const ALL_PLAYERS = [
  { id: 1, rotated: false, accentColor: '#3b82f6' },
  { id: 2, rotated: false, accentColor: '#8b5cf6' },
  { id: 3, rotated: true, accentColor: '#14b8a6' },
  { id: 4, rotated: true, accentColor: '#f59e0b' },
];
const PLAYERS = ALL_PLAYERS.filter((p) => p.id <= PLAYER_COUNT);

const COLORS = [
  { name: 'ROT', value: '#ef4444' },
  { name: 'BLAU', value: '#3b82f6' },
  { name: 'GRUEN', label: 'GRÜN', value: '#22c55e' },
  { name: 'GELB', value: '#facc15' },
];

const playerState = {};
PLAYERS.forEach(({ id }) => {
  playerState[id] = {
    nameActivePointer: null,
    namePoints: [],
    nameReady: false,
    nameImage: null,
    phase: 'waiting',
    currentRound: 0,
    prompt: null,
    roundStart: 0,
    countdownTimer: null,
    roundTimer: null,
    answeredThisRound: false,
    lastAnswerCorrect: false,
    lastReactionTime: null,
    score: 0,
    correct: 0,
    wrong: 0,
    missed: 0,
    fastestBonuses: 0,
    total: 0,
    reactionTotal: 0,
    correctReactionTotal: 0,
  };
});

const $id = (id) => document.getElementById(id);

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function randomPrompt() {
  const word = COLORS[Math.floor(Math.random() * COLORS.length)];
  const isMatch = Math.random() < 0.5;
  const ink = isMatch ? word : COLORS.filter((c) => c.name !== word.name)[Math.floor(Math.random() * (COLORS.length - 1))];
  return {
    word: word.label || word.name,
    color: ink.value,
    isMatch,
  };
}

function buildZone(player) {
  const zone = $id(`zone${player.id}`);
  if (!zone) return;
  zone.innerHTML = `
    <div class="player" id="playerLabel${player.id}">
      <span class="player-num">${player.id}</span>
      <span class="player-name">Spieler ${player.id}</span>
      <span class="score-chip" id="score${player.id}">0 Punkte</span>
    </div>
    <div class="word" id="word${player.id}">--</div>
    <div class="zone-actions">
      <button class="zone-btn" id="match${player.id}" type="button">Passt</button>
      <button class="zone-btn zone-btn--ghost" id="mismatch${player.id}" type="button">Passt nicht</button>
    </div>
    <div class="zone-status" id="status${player.id}">Name eintragen</div>
    <div class="player-finished" id="finished${player.id}">FERTIG</div>
  `;

  $id(`match${player.id}`)?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    submit(player.id, true);
  });
  $id(`mismatch${player.id}`)?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    submit(player.id, false);
  });
  setZoneButtonsEnabled(player.id, false);
  makeNameOverlay(player);
}

function setZoneButtonsEnabled(playerId, enabled) {
  const matchBtn = $id(`match${playerId}`);
  const mismatchBtn = $id(`mismatch${playerId}`);
  [matchBtn, mismatchBtn].forEach((btn) => {
    if (!btn) return;
    btn.disabled = !enabled;
    btn.classList.toggle('zone-btn--disabled', !enabled);
  });
}

function eventToPoint(e, canvas, rotated) {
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

function compactPoints(points) {
  return points.filter(Boolean);
}

function fitCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

function drawNameStroke(canvas, player, points) {
  const ctx = canvas.getContext('2d');
  if (points.length < 2) return;
  const prev = points[points.length - 2];
  const pt = points[points.length - 1];
  if (!prev || !pt) return;
  ctx.beginPath();
  ctx.strokeStyle = player.accentColor;
  ctx.lineWidth = 3.6;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.moveTo(prev.x, prev.y);
  ctx.lineTo(pt.x, pt.y);
  ctx.stroke();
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
  const points = compactPoints(playerState[playerId].namePoints);
  const path = signaturePathFromPoints(playerState[playerId].namePoints);
  if (!path) return null;
  const padding = 14;
  const minX = Math.max(0, Math.min(...points.map((pt) => pt.x)) - padding);
  const minY = Math.max(0, Math.min(...points.map((pt) => pt.y)) - padding);
  const maxX = Math.min(width, Math.max(...points.map((pt) => pt.x)) + padding);
  const maxY = Math.min(height, Math.max(...points.map((pt) => pt.y)) + padding);
  const viewW = Math.max(1, maxX - minX);
  const viewH = Math.max(1, maxY - minY);
  return `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX.toFixed(1)} ${minY.toFixed(1)} ${viewW.toFixed(1)} ${viewH.toFixed(1)}">
      <path d="${path}" fill="none" stroke="${player?.accentColor || '#ffffff'}" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `.trim();
}

function svgDataUrl(svg) {
  return `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svg)))}`;
}

function playerNameMarkup(playerId) {
  const svg = playerState[playerId]?.nameImage;
  if (!svg) return `Spieler ${playerId}`;
  return `<img class="player-signature" src="${svgDataUrl(svg)}" alt="Name Spieler ${playerId}" draggable="false">`;
}

function playerLabelMarkup(playerId) {
  return `
    <span class="player-num">${playerId}</span>
    <span class="player-name">${playerNameMarkup(playerId)}</span>
    <span class="score-chip" id="score${playerId}">${formatScore(playerState[playerId]?.score || 0)} Punkte</span>
  `;
}

function redrawNameCanvas(playerId) {
  const canvas = $id(`nameCanvas${playerId}`);
  if (!canvas) return;
  fitCanvas(canvas);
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

function makeNameOverlay(player) {
  const zone = $id(`zone${player.id}`);
  if (!zone) return;
  const overlay = document.createElement('div');
  overlay.className = 'name-entry';
  overlay.id = `nameEntry${player.id}`;
  overlay.innerHTML = `
    <div class="name-entry__prompt">Name schreiben</div>
    <div class="name-entry__pad">
      <canvas class="name-entry__canvas" id="nameCanvas${player.id}"></canvas>
    </div>
    <div class="name-entry__actions">
      <button class="name-entry__btn name-entry__btn--clear" id="nameClear${player.id}" type="button" aria-label="Name löschen">↺</button>
      <button class="name-entry__btn name-entry__btn--confirm" id="nameConfirm${player.id}" type="button" aria-label="Name bestätigen">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path d="M20 6 9 17l-5-5" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
    </div>
    <div class="name-entry__ready">Bereit</div>
  `;
  zone.appendChild(overlay);

  const canvas = $id(`nameCanvas${player.id}`);
  if (!canvas) return;
  fitCanvas(canvas);

  canvas.addEventListener('pointerdown', (e) => {
    const ps = playerState[player.id];
    if (ps.nameReady || ps.nameActivePointer !== null) return;
    e.preventDefault();
    canvas.setPointerCapture(e.pointerId);
    ps.nameActivePointer = e.pointerId;
    if (ps.namePoints.length > 0 && ps.namePoints[ps.namePoints.length - 1] !== null) ps.namePoints.push(null);
    ps.namePoints.push(eventToPoint(e, canvas, player.rotated));
  });
  canvas.addEventListener('pointermove', (e) => {
    const ps = playerState[player.id];
    if (ps.nameReady || ps.nameActivePointer !== e.pointerId) return;
    e.preventDefault();
    ps.namePoints.push(eventToPoint(e, canvas, player.rotated));
    drawNameStroke(canvas, player, ps.namePoints);
  });
  const endStroke = (e) => {
    const ps = playerState[player.id];
    if (ps.nameActivePointer === e.pointerId) ps.nameActivePointer = null;
  };
  canvas.addEventListener('pointerup', endStroke);
  canvas.addEventListener('pointercancel', endStroke);

  $id(`nameClear${player.id}`)?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    const ps = playerState[player.id];
    if (ps.nameReady) return;
    ps.namePoints = [];
    redrawNameCanvas(player.id);
  });
  $id(`nameConfirm${player.id}`)?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    confirmPlayerName(player.id);
  });
}

function confirmPlayerName(playerId) {
  const ps = playerState[playerId];
  if (!ps || ps.nameReady) return;
  if (compactPoints(ps.namePoints).length < NAME_MIN_POINTS) {
    $id(`nameEntry${playerId}`)?.classList.add('name-entry--needs-input');
    setTimeout(() => $id(`nameEntry${playerId}`)?.classList.remove('name-entry--needs-input'), 300);
    return;
  }
  const canvas = $id(`nameCanvas${playerId}`);
  const rect = canvas?.getBoundingClientRect();
  ps.nameReady = true;
  ps.nameImage = createSignatureSvg(playerId, Math.round(rect?.width || 1), Math.round(rect?.height || 1));
  const label = $id(`playerLabel${playerId}`);
  if (label) label.innerHTML = playerLabelMarkup(playerId);
  $id(`nameEntry${playerId}`)?.classList.add('name-entry--ready');
  if (PLAYERS.every((player) => playerState[player.id].nameReady)) {
    setTimeout(startGame, 550);
  }
}

function startGame() {
  document.body.classList.remove('sd-body--name-entry');
  document.body.classList.remove('sd-body--results');
  PLAYERS.forEach(({ id }) => $id(`nameEntry${id}`)?.remove());
  resetGameRoundState();
  $id('sdTitle').textContent = 'Farben-Duell';
  $id('roundInfo').textContent = 'Gemeinsame Runden';
  window.TaurusAudio?.startAppBackgroundMusic?.('stroop-duell', { volume: 0, fadeTo: 1, fadeMs: 900, forceVolume: true });
  window.TaurusAudio?.playKey?.('global', 'countdown');
  startOpeningCountdown();
  updateCenterProgress();
}

function resetGameRoundState() {
  clearGlobalTimers();
  gameState = {
    phase: 'waiting',
    currentRound: 0,
    prompt: null,
    roundStart: 0,
    roundMs: LEVELS[0].roundMs,
    announcedLevelIndex: -1,
  };
  PLAYERS.forEach(({ id }) => {
    const ps = playerState[id];
    clearTimers(id);
    ps.phase = 'waiting';
    ps.currentRound = 0;
    ps.prompt = null;
    ps.roundStart = 0;
    ps.answeredThisRound = false;
    ps.lastAnswerCorrect = false;
    ps.lastReactionTime = null;
    ps.score = 0;
    ps.correct = 0;
    ps.wrong = 0;
    ps.missed = 0;
    ps.fastestBonuses = 0;
    ps.total = 0;
    ps.reactionTotal = 0;
    ps.correctReactionTotal = 0;
    setZoneButtonsEnabled(id, false);
    updateScoreChip(id);
    resetRoundButtons(id);
    setZoneText(id, '--', 'Startet gleich');
    $id(`finished${id}`)?.classList.remove('player-finished--visible');
  });
}

function startOpeningCountdown() {
  clearGlobalTimers();
  gameState.phase = 'countdown';
  let count = PERSONAL_COUNTDOWN_FROM;
  PLAYERS.forEach(({ id }) => {
    playerState[id].phase = 'countdown';
    setZoneButtonsEnabled(id, false);
    resetRoundButtons(id);
    setZoneText(id, String(count), 'Bereit machen');
  });
  $id('roundInfo').textContent = 'Start in';
  $id('roundTimer').textContent = String(count);

  startCountdownTimer = setInterval(() => {
    count -= 1;
    if (count <= 0) {
      clearInterval(startCountdownTimer);
      startCountdownTimer = null;
      startSharedRound();
    } else {
      PLAYERS.forEach(({ id }) => setZoneText(id, String(count), 'Bereit machen'));
      $id('roundTimer').textContent = String(count);
    }
  }, 1000);
}

function getLevelForRound(roundNum) {
  const index = clamp(Math.ceil(roundNum / ROUNDS_PER_LEVEL) - 1, 0, LEVELS.length - 1);
  return LEVELS[index];
}

function getLevelIndexForRound(roundNum) {
  return clamp(Math.ceil(roundNum / ROUNDS_PER_LEVEL) - 1, 0, LEVELS.length - 1);
}

function maybeStartLevelIntro() {
  const nextRound = gameState.currentRound + 1;
  const levelIndex = getLevelIndexForRound(nextRound);
  if (levelIndex === gameState.announcedLevelIndex) return false;

  gameState.announcedLevelIndex = levelIndex;
  gameState.phase = 'level-intro';
  const level = LEVELS[levelIndex];
  PLAYERS.forEach(({ id }) => {
    const ps = playerState[id];
    ps.phase = 'level-intro';
    setZoneButtonsEnabled(id, false);
    resetRoundButtons(id);
    setZoneText(id, level.name, level.label);
    showPointFeedback(id, level.name, 'neutral');
  });
  $id('roundInfo').textContent = level.label;
  $id('roundTimer').textContent = level.name;
  stopTickLoop();
  window.TaurusAudio?.playKey?.('stroop-duell', level.voiceKey);
  nextRoundTimer = window.setTimeout(() => {
    nextRoundTimer = null;
    if (gameState.phase === 'level-intro') startSharedRound();
  }, 1100);
  return true;
}

function startSharedRound() {
  clearGlobalTimers();
  if (gameState.currentRound >= TOTAL_ROUNDS) {
    finishGame();
    return;
  }
  if (maybeStartLevelIntro()) return;

  startTickLoop();
  gameState.currentRound += 1;
  const level = getLevelForRound(gameState.currentRound);
  gameState.phase = 'round';
  gameState.prompt = randomPrompt();
  gameState.roundStart = performance.now();
  gameState.roundMs = level.roundMs;

  PLAYERS.forEach(({ id }) => {
    const ps = playerState[id];
    ps.phase = 'round';
    ps.currentRound = gameState.currentRound;
    ps.prompt = gameState.prompt;
    ps.roundStart = gameState.roundStart;
    ps.answeredThisRound = false;
    ps.lastAnswerCorrect = false;
    ps.lastReactionTime = null;
    clearPointFeedback(id);
    setZoneButtonsEnabled(id, true);
    applyRoundButtons(id, level);
    const wordEl = $id(`word${id}`);
    if (wordEl) {
      wordEl.textContent = gameState.prompt.word;
      wordEl.style.color = gameState.prompt.color;
    }
    const statusEl = $id(`status${id}`);
    if (statusEl) statusEl.textContent = 'Antwort wählen';
  });

  updateCenterProgress();
  updateRoundTimer();
  roundInterval = setInterval(updateRoundTimer, 50);
  roundTimeout = setTimeout(() => completeRound('timeout'), level.roundMs + 20);
}

function updateRoundTimer() {
  if (gameState.phase !== 'round') return;
  const left = Math.max(0, gameState.roundMs - (performance.now() - gameState.roundStart));
  $id('roundTimer').textContent = `${(left / 1000).toFixed(1)}s`;
  PLAYERS.forEach(({ id }) => {
    const ps = playerState[id];
    if (ps.phase !== 'round' || ps.answeredThisRound) return;
    const statusEl = $id(`status${id}`);
    if (statusEl) statusEl.textContent = `${(left / 1000).toFixed(1)}s`;
  });
}

function setZoneText(playerId, word, status) {
  const wordEl = $id(`word${playerId}`);
  const statusEl = $id(`status${playerId}`);
  if (wordEl) {
    wordEl.textContent = word;
    wordEl.style.color = '#eef0ff';
  }
  if (statusEl) statusEl.textContent = status;
}

function submit(playerId, answerMatch) {
  const ps = playerState[playerId];
  if (!ps || gameState.phase !== 'round' || ps.phase !== 'round' || ps.answeredThisRound || !gameState.prompt) return;
  const rt = Math.min(gameState.roundMs, performance.now() - gameState.roundStart);
  const correct = answerMatch === gameState.prompt.isMatch;
  recordAnswer(playerId, correct, rt, correct ? 'Richtig +1' : 'Falsch -1');
  if (PLAYERS.every(({ id }) => playerState[id].answeredThisRound)) {
    completeRound('answered');
  }
}

function recordAnswer(playerId, correct, reactionTime, statusText) {
  const ps = playerState[playerId];
  ps.answeredThisRound = true;
  ps.lastAnswerCorrect = correct;
  ps.lastReactionTime = reactionTime;
  ps.total += 1;
  ps.reactionTotal += reactionTime;
  if (correct) {
    ps.correct += 1;
    ps.score += 1;
    ps.correctReactionTotal += reactionTime;
  } else {
    ps.wrong += 1;
    ps.score -= 1;
  }
  setZoneButtonsEnabled(playerId, false);
  updateScoreChip(playerId);
  showPointFeedback(playerId, correct ? '+1 Punkt' : '-1 Punkt', correct ? 'positive' : 'negative');
  const statusEl = $id(`status${playerId}`);
  if (statusEl) statusEl.textContent = statusText;
  updateCenterProgress();
}

function completeRound(reason = 'timeout') {
  if (gameState.phase !== 'round') return;
  gameState.phase = 'feedback';
  clearGlobalTimers();

  PLAYERS.forEach(({ id }) => {
    const ps = playerState[id];
    if (!ps.answeredThisRound) {
      ps.answeredThisRound = true;
      ps.phase = 'feedback';
      ps.total += 1;
      ps.missed += 1;
      ps.score -= 1;
      setZoneButtonsEnabled(id, false);
      updateScoreChip(id);
      showPointFeedback(id, '-1 Punkt', 'negative');
      const statusEl = $id(`status${id}`);
      if (statusEl) statusEl.textContent = 'Zu langsam';
    } else {
      ps.phase = 'feedback';
    }
  });

  awardFastestBonus();
  updateCenterProgress();
  nextRoundTimer = window.setTimeout(() => {
    nextRoundTimer = null;
    if (gameState.phase !== 'feedback') return;
    if (gameState.currentRound >= TOTAL_ROUNDS) finishGame();
    else startSharedRound();
  }, reason === 'answered' ? 520 : 720);
}

function awardFastestBonus() {
  const eligible = PLAYERS
    .map(({ id }) => ({ id, state: playerState[id] }))
    .filter(({ state }) => state.lastAnswerCorrect && state.lastReactionTime !== null);

  const fastest = eligible.sort((a, b) => a.state.lastReactionTime - b.state.lastReactionTime)[0];
  if (!fastest) return;
  fastest.state.score += 0.5;
  fastest.state.fastestBonuses += 1;
  updateScoreChip(fastest.id);
  showPointFeedback(fastest.id, '+1,5 schnellste!', 'bonus');
  const statusEl = $id(`status${fastest.id}`);
  if (statusEl) statusEl.textContent = 'Schnellste richtige';
}

function updateScoreChip(playerId) {
  const el = $id(`score${playerId}`);
  if (el) el.textContent = `${formatScore(playerState[playerId].score)} Punkte`;
}

function showPointFeedback(playerId, text, tone) {
  const wordEl = $id(`word${playerId}`);
  if (!wordEl) return;
  wordEl.dataset.feedback = text;
  wordEl.dataset.feedbackTone = tone;
  wordEl.classList.remove('word--feedback-pop');
  void wordEl.offsetWidth;
  wordEl.classList.add('word--feedback-pop');
}

function clearPointFeedback(playerId) {
  const wordEl = $id(`word${playerId}`);
  if (!wordEl) return;
  wordEl.dataset.feedback = '';
  wordEl.dataset.feedbackTone = '';
  wordEl.classList.remove('word--feedback-pop');
}

function clearTimers(playerId) {
  const ps = playerState[playerId];
  if (!ps) return;
  clearInterval(ps.countdownTimer);
  clearInterval(ps.roundTimer);
  ps.countdownTimer = null;
  ps.roundTimer = null;
}

function clearGlobalTimers() {
  clearInterval(roundInterval);
  clearTimeout(roundTimeout);
  clearTimeout(nextRoundTimer);
  clearInterval(startCountdownTimer);
  roundInterval = null;
  roundTimeout = null;
  nextRoundTimer = null;
  startCountdownTimer = null;
}

function updateCenterProgress() {
  if (gameState.phase === 'round' || gameState.phase === 'feedback') {
    const level = getLevelForRound(Math.max(1, gameState.currentRound));
    const answered = PLAYERS.filter(({ id }) => playerState[id].answeredThisRound).length;
    $id('roundInfo').textContent = `Runde ${gameState.currentRound}/${TOTAL_ROUNDS} · ${level.name} · ${answered}/${PLAYERS.length}`;
    return;
  }
  if (gameState.phase === 'waiting') {
    $id('roundTimer').textContent = `0/${TOTAL_ROUNDS}`;
  }
}

function contrastColor(hex) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.58 ? '#12131f' : '#ffffff';
}

function resetRoundButtons(playerId) {
  const matchBtn = $id(`match${playerId}`);
  const mismatchBtn = $id(`mismatch${playerId}`);
  if (matchBtn) {
    matchBtn.textContent = 'Passt';
    matchBtn.style.order = '';
  }
  if (mismatchBtn) {
    mismatchBtn.textContent = 'Passt nicht';
    mismatchBtn.style.order = '';
  }
  [matchBtn, mismatchBtn].forEach((btn) => {
    if (!btn) return;
    btn.style.background = '';
    btn.style.color = '';
    btn.style.borderColor = '';
  });
}

function applyRoundButtons(playerId, level) {
  resetRoundButtons(playerId);
  const matchBtn = $id(`match${playerId}`);
  const mismatchBtn = $id(`mismatch${playerId}`);
  if (!matchBtn || !mismatchBtn) return;

  if (level.swapButtons) {
    matchBtn.style.order = '2';
    mismatchBtn.style.order = '1';
  }

  if (!level.colorButtons) return;
  const first = COLORS[Math.floor(Math.random() * COLORS.length)].value;
  const second = COLORS.filter((c) => c.value !== first)[Math.floor(Math.random() * (COLORS.length - 1))].value;
  matchBtn.style.background = first;
  matchBtn.style.color = contrastColor(first);
  matchBtn.style.borderColor = 'transparent';
  mismatchBtn.style.background = second;
  mismatchBtn.style.color = contrastColor(second);
  mismatchBtn.style.borderColor = 'transparent';
}

function finishGame() {
  clearGlobalTimers();
  gameState.phase = 'done';
  PLAYERS.forEach(({ id }) => clearTimers(id));
  stopTickLoop();
  PLAYERS.forEach(({ id }) => $id(`finished${id}`)?.classList.remove('player-finished--visible'));
  stopResultInfoVoice(false);
  const ranked = PLAYERS.map(({ id }) => {
    const s = playerState[id];
    const avgCorrectMs = s.correct ? s.correctReactionTotal / s.correct : Number.POSITIVE_INFINITY;
    return {
      id,
      score: s.score,
      correct: s.correct,
      wrong: s.wrong,
      missed: s.missed,
      avgCorrectMs,
    };
  }).sort((a, b) => (b.score - a.score) || (b.correct - a.correct) || (a.avgCorrectMs - b.avgCorrectMs));

  const medals = ['🥇', '🥈', '🥉', '4.'];

  $id('resultGrid').innerHTML = ranked.map((r, i) => `
    <div class="result-item ${i === 0 ? 'result-item--winner' : ''}">
      <div class="result-rank">${medals[i]}</div>
      <div class="result-name">${playerNameMarkup(r.id)}</div>
      ${resultBadgeMarkup(i === 0)}
      <div class="result-score">${formatScore(r.score)} Punkte · ${r.correct}/${TOTAL_ROUNDS}</div>
    </div>
  `).join('');

  document.body.classList.add('sd-body--results');
  $id('resultOverlay').hidden = false;
  scheduleResultInfoAutoVoice();
}

function formatScore(score) {
  return Number.isInteger(score) ? String(score) : score.toFixed(1).replace('.', ',');
}

function resultBadgeMarkup(isWinner) {
  return isWinner ? '<div class="result-badge">Gewinner!</div>' : '<div class="result-badge-spacer" aria-hidden="true"></div>';
}

function restartGameKeepNames() {
  stopTickLoop();
  stopResultInfoVoice(false);
  document.body.classList.remove('sd-body--results');
  $id('resultOverlay').hidden = true;
  const run = () => startGame();
  if (window.TaurusRuntime?.runScreenTransition) window.TaurusRuntime.runScreenTransition(run);
  else run();
}

async function startTickLoop() {
  if (tickAudio || window.TaurusAudio?.isMuted?.()) return;
  const src = window.TaurusAudio?.resolveAudioFile?.('stroop-duell', 'tick_loop')
    || window.TaurusAudio?.resolveAudioFile?.('global', 'timer_warning');
  if (!src) return;
  tickAudio = new Audio(src);
  tickAudio.loop = true;
  tickAudio.volume = 0;
  try {
    await tickAudio.play();
    fadeTickTo(1, 650);
  } catch (_) {
    tickAudio = null;
  }
}

function stopTickLoop() {
  if (!tickAudio) return;
  const audio = tickAudio;
  tickAudio = null;
  audio.pause();
  audio.currentTime = 0;
}

function fadeTickTo(targetVolume, durationMs) {
  const audio = tickAudio;
  if (!audio) return;
  const from = audio.volume;
  const to = Math.max(0, Math.min(1, targetVolume));
  const start = performance.now();
  const step = () => {
    if (tickAudio !== audio) return;
    const t = Math.min(1, (performance.now() - start) / durationMs);
    audio.volume = from + (to - from) * t;
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function scheduleResultInfoAutoVoice() {
  if (resultInfoAutoPlayed) return;
  resultInfoAutoPlayed = true;
  clearTimeout(resultInfoAutoTimer);
  resultInfoAutoTimer = setTimeout(() => {
    if (document.body.classList.contains('sd-body--results') && !$id('resultOverlay')?.hidden) {
      playResultInfoVoice({ manual: false });
    }
  }, RESULT_INFO_AUTO_DELAY_MS);
}

async function playResultInfoVoice({ manual = true } = {}) {
  if (window.TaurusAudio?.isMuted?.()) return;
  const src = window.TaurusAudio?.resolveAudioFile?.('stroop-duell', 'result_info_voice');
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

function init() {
  document.body.classList.add('sd-body--name-entry');
  document.body.classList.toggle('sd-body--2p', PLAYER_COUNT === 2);
  ALL_PLAYERS.forEach(({ id }) => {
    const zone = $id(`zone${id}`);
    if (zone) zone.hidden = id > PLAYER_COUNT;
  });
  PLAYERS.forEach(buildZone);
  $id('sdTitle').textContent = '✎';
  $id('roundInfo').textContent = 'Namen';
  $id('roundTimer').textContent = '';

  window.addEventListener('resize', () => {
    PLAYERS.forEach(({ id }) => redrawNameCanvas(id));
  });

  $id('restartBtn')?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    restartGameKeepNames();
  });
  $id('resultsInfoVoiceBtn')?.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    playResultInfoVoice({ manual: true });
  });
}

document.addEventListener('DOMContentLoaded', () => {
  Promise.resolve(window.TaurusRuntime?.awaitLaunchStart?.()).then(init);
});
