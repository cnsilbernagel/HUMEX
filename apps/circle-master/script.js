/* ═══════════════════════════════════════════════════════════════════════════
   Kreis-Meister – TAURUS / eyefactive AppSuite
   4-player freehand-circle drawing game for the TAURUS touch table.

   Layout (mirrors Persona Creator):
     Zone 1 (bottom-right, 0°)   → Spieler 1  – blue
     Zone 2 (bottom-left,  0°)   → Spieler 2  – violet
     Zone 3 (top-right,   180°)  → Spieler 3  – teal
     Zone 4 (top-left,    180°)  → Spieler 4  – amber

   Game flow:
     1. Countdown overlay: 3 → 2 → 1 → GO!
     2. 90-second drawing phase – each player draws circles freehand.
        · Touch/mouse down starts a new stroke (clears previous drawing).
        · Touch/mouse up triggers circle-quality analysis.
        · If the path is a valid closed circle the score (0–100 %) is shown.
        · The player can tap "Einfrieren" to lock in their current score.
     3. Results overlay: ranked list of scores, winner highlighted.
═══════════════════════════════════════════════════════════════════════════ */

'use strict';

/* ── Constants ───────────────────────────────────────────────────────────── */
const GAME_DURATION   = 90;   // seconds
const COUNTDOWN_FROM  = 3;
const MIN_POINTS      = 28;   // minimum pointer samples for a valid stroke
const MIN_RADIUS_CSS  = 22;   // minimum circle radius in CSS px (before DPR)
const MAX_CLOSURE_R   = 2.2;  // path is "open" when closure gap > this × avgR
const PLAYER_COUNT = (() => {
  const fromRuntime = window.TaurusRuntime?.getPlayerCount?.();
  const parsed = Number.isInteger(fromRuntime) ? fromRuntime : parseInt(localStorage.getItem('taurus_players'), 10);
  return parsed === 2 || parsed === 3 || parsed === 4 ? parsed : 4;
})();

/* ── Player configuration ────────────────────────────────────────────────── */
const ALL_PLAYER_CONFIGS = [
  { id: 1, rotated: false, accentColor: '#3b82f6', glowColor: 'rgba(59,130,246,0.50)' },
  { id: 2, rotated: false, accentColor: '#8b5cf6', glowColor: 'rgba(139,92,246,0.50)' },
  { id: 3, rotated: true,  accentColor: '#14b8a6', glowColor: 'rgba(20,184,166,0.50)' },
  { id: 4, rotated: true,  accentColor: '#f59e0b', glowColor: 'rgba(245,158,11,0.50)' },
];
const PLAYERS = ALL_PLAYER_CONFIGS.filter((p) => p.id <= PLAYER_COUNT);

/* ── Application state ───────────────────────────────────────────────────── */
let gamePhase    = 'countdown'; // 'countdown' | 'playing' | 'finished'
let timerHandle  = null;
let timeLeft     = GAME_DURATION;

/** @type {Object.<number, {score:number|null, frozen:boolean, activePointer:number|null, points:Array}>} */
const playerState = {};
PLAYERS.forEach(({ id }) => {
  playerState[id] = { score: null, frozen: false, activePointer: null, points: [] };
});

/* ── DOM helper ──────────────────────────────────────────────────────────── */
const $id = (id) => document.getElementById(id);

/* ── Entry point ─────────────────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  // Two rAF passes ensure CSS layout is fully computed before we read sizes.
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      initCanvases();
      setupFreezeButtons();
      window.TaurusAudio?.playKey('circle-master', 'game_intro');
      startCountdown();
    });
  });

  $id('playAgainBtn')?.addEventListener('click', () => location.reload());
});

/* ═══════════════════════════════════════════════════════════════════════════
   CANVAS SETUP
═══════════════════════════════════════════════════════════════════════════ */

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
      if (canvas) fitCanvas(canvas);
    });
  });
}

/**
 * Set the canvas bitmap resolution to match its CSS display size × DPR,
 * then scale the 2D context so that all draw calls use CSS-pixel coordinates.
 */
function fitCanvas(canvas) {
  const wrap = canvas.parentElement;
  const { width, height } = wrap.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;

  canvas.width  = Math.round(width  * dpr);
  canvas.height = Math.round(height * dpr);

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); // replaces any previous scale
}

/* ── CSS dimensions of a canvas (independent of DPR) ── */
function cssSize(canvas) {
  return { w: canvas.clientWidth, h: canvas.clientHeight };
}

/* ═══════════════════════════════════════════════════════════════════════════
   POINTER / TOUCH INPUT
═══════════════════════════════════════════════════════════════════════════ */

function setupDrawing(canvas, player) {
  canvas.addEventListener('pointerdown',   (e) => onDown(e, canvas, player));
  canvas.addEventListener('pointermove',   (e) => onMove(e, canvas, player));
  canvas.addEventListener('pointerup',     (e) => onUp(e, canvas, player));
  canvas.addEventListener('pointercancel', (e) => onUp(e, canvas, player));
}

/**
 * Convert a pointer event into canvas CSS-pixel coordinates.
 * For zones that are CSS-rotated 180° the coordinate axes are flipped
 * so the drawing feels natural to the player on the opposite side.
 */
function eventToCanvasPoint(e, canvas, rotated) {
  const rect = canvas.getBoundingClientRect();
  let x = e.clientX - rect.left;
  let y = e.clientY - rect.top;
  if (rotated) {
    x = rect.width  - x;
    y = rect.height - y;
  }
  return { x, y };
}

function onDown(e, canvas, player) {
  if (gamePhase !== 'playing')           return;
  if (playerState[player.id].frozen)     return;
  // Accept only the first pointer per zone (ignore additional fingers).
  if (playerState[player.id].activePointer !== null) return;

  e.preventDefault();
  canvas.setPointerCapture(e.pointerId);

  playerState[player.id].activePointer = e.pointerId;
  playerState[player.id].points        = [];

  // Clear previous drawing on new attempt start.
  const { w, h } = cssSize(canvas);
  canvas.getContext('2d').clearRect(0, 0, w, h);

  // Hide the drawing hint once the player starts.
  const hint = $id(`hint${player.id}`);
  if (hint) hint.classList.add('hint--hidden');

  const pt = eventToCanvasPoint(e, canvas, player.rotated);
  playerState[player.id].points.push(pt);
}

function onMove(e, canvas, player) {
  if (gamePhase !== 'playing')                               return;
  if (playerState[player.id].frozen)                        return;
  if (playerState[player.id].activePointer !== e.pointerId) return;

  e.preventDefault();

  const pt = eventToCanvasPoint(e, canvas, player.rotated);
  playerState[player.id].points.push(pt);

  drawLivePath(canvas, player);
}

function onUp(e, canvas, player) {
  if (playerState[player.id].activePointer !== e.pointerId) return;
  playerState[player.id].activePointer = null;

  if (gamePhase !== 'playing')     return;
  if (playerState[player.id].frozen) return;

  const points = playerState[player.id].points;
  if (points.length < MIN_POINTS) return; // ignore accidental taps

  const score = analyzeCircle(points);
  if (score !== null) {
    playerState[player.id].score = score;
    renderCircleResult(canvas, player, points, score);
    updateScoreDisplay(player.id, score);

    // Enable freeze button on first valid score.
    const btn = $id(`freeze${player.id}`);
    if (btn && !playerState[player.id].frozen) btn.disabled = false;
  } else {
    // Not a valid circle – leave the messy stroke in a muted colour.
    redrawPath(canvas, points, 'rgba(255,255,255,0.18)', 2);
  }
}

/* ── Live stroke rendering (smooth) ── */
function drawLivePath(canvas, player) {
  const ctx    = canvas.getContext('2d');
  const { w, h } = cssSize(canvas);
  const points = playerState[player.id].points;

  ctx.clearRect(0, 0, w, h);
  if (points.length < 2) return;

  ctx.beginPath();
  ctx.strokeStyle = player.accentColor;
  ctx.lineWidth   = 3;
  ctx.lineCap     = 'round';
  ctx.lineJoin    = 'round';

  ctx.moveTo(points[0].x, points[0].y);

  // Smooth quadratic curves through midpoints.
  for (let i = 1; i < points.length - 1; i++) {
    const mx = (points[i].x + points[i + 1].x) / 2;
    const my = (points[i].y + points[i + 1].y) / 2;
    ctx.quadraticCurveTo(points[i].x, points[i].y, mx, my);
  }
  ctx.lineTo(points[points.length - 1].x, points[points.length - 1].y);
  ctx.stroke();
}

/**
 * Draw the completed-circle result: the player's path coloured by quality,
 * plus a faint dashed ideal-circle overlay.
 */
function renderCircleResult(canvas, player, points, score) {
  const ctx    = canvas.getContext('2d');
  const { w, h } = cssSize(canvas);
  ctx.clearRect(0, 0, w, h);

  const strokeColor = qualityColor(score);

  // Player's drawn path.
  ctx.beginPath();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth   = 3.5;
  ctx.lineCap     = 'round';
  ctx.lineJoin    = 'round';
  ctx.shadowColor = strokeColor;
  ctx.shadowBlur  = 12;

  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length - 1; i++) {
    const mx = (points[i].x + points[i + 1].x) / 2;
    const my = (points[i].y + points[i + 1].y) / 2;
    ctx.quadraticCurveTo(points[i].x, points[i].y, mx, my);
  }
  ctx.lineTo(points[points.length - 1].x, points[points.length - 1].y);
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Ideal circle overlay (centroid + average radius).
  const cx   = points.reduce((s, p) => s + p.x, 0) / points.length;
  const cy   = points.reduce((s, p) => s + p.y, 0) / points.length;
  const avgR = points.reduce((s, p) => s + Math.hypot(p.x - cx, p.y - cy), 0) / points.length;

  ctx.beginPath();
  ctx.arc(cx, cy, avgR, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth   = 1.5;
  ctx.setLineDash([5, 5]);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** Redraw a path in a single uniform colour (used for invalid strokes). */
function redrawPath(canvas, points, color, lineWidth) {
  const ctx    = canvas.getContext('2d');
  const { w, h } = cssSize(canvas);
  ctx.clearRect(0, 0, w, h);
  if (points.length < 2) return;

  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth   = lineWidth;
  ctx.lineCap     = 'round';
  ctx.lineJoin    = 'round';
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.stroke();
}

/* ═══════════════════════════════════════════════════════════════════════════
   CIRCLE QUALITY ANALYSIS
═══════════════════════════════════════════════════════════════════════════ */

/**
 * Analyse an array of {x,y} points and return a circle-quality score
 * between 0 and 100, or null if the path does not look like a closed circle.
 *
 * Scoring components:
 *   · Radial consistency  (55 %) – how uniform the radii are
 *   · Closure             (20 %) – how close start and end points are
 *   · Aspect ratio        (10 %) – how square the bounding box is
 *   · Angular coverage    (15 %) – whether the full 360° was swept
 */
function analyzeCircle(points) {
  if (points.length < MIN_POINTS) return null;

  // Centroid
  const cx = points.reduce((s, p) => s + p.x, 0) / points.length;
  const cy = points.reduce((s, p) => s + p.y, 0) / points.length;

  // Radii from centroid
  const radii = points.map((p) => Math.hypot(p.x - cx, p.y - cy));
  const avgR  = radii.reduce((s, r) => s + r, 0) / radii.length;

  if (avgR < MIN_RADIUS_CSS) return null; // circle too tiny

  // Radial consistency score
  const variance   = radii.reduce((s, r) => s + (r - avgR) ** 2, 0) / radii.length;
  const stdR       = Math.sqrt(variance);
  const radialScore = Math.max(0, 1 - stdR / avgR);

  // Closure score
  const first   = points[0];
  const last    = points[points.length - 1];
  const closureGap = Math.hypot(first.x - last.x, first.y - last.y);

  if (closureGap > avgR * MAX_CLOSURE_R) return null; // path is open, not a circle

  const closureScore = Math.max(0, 1 - closureGap / (avgR * 1.4));

  // Aspect ratio score (bounding box should be roughly square)
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const bw = Math.max(...xs) - Math.min(...xs);
  const bh = Math.max(...ys) - Math.min(...ys);
  const aspectScore = bw > 0 && bh > 0 ? Math.min(bw, bh) / Math.max(bw, bh) : 0;

  // Angular coverage score (full 360° should be drawn)
  const angles = points.map((p) => Math.atan2(p.y - cy, p.x - cx));
  const sorted = [...angles].sort((a, b) => a - b);
  let maxGap = 0;
  for (let i = 1; i < sorted.length; i++) {
    maxGap = Math.max(maxGap, sorted[i] - sorted[i - 1]);
  }
  // Wrap-around gap between last and first angle
  maxGap = Math.max(maxGap, sorted[0] + 2 * Math.PI - sorted[sorted.length - 1]);

  const coverageScore = Math.max(0, 1 - Math.max(0, maxGap - Math.PI / 3) / (Math.PI / 2));

  if (coverageScore < 0.25) return null; // did not sweep a full circle

  const raw = radialScore * 0.55 + closureScore * 0.20 + aspectScore * 0.10 + coverageScore * 0.15;
  return Math.round(Math.max(0, Math.min(1, raw)) * 100);
}

/* ── Score colour helper ── */
function qualityColor(score) {
  if (score >= 80) return '#4ade80'; // green
  if (score >= 50) return '#fbbf24'; // amber
  return '#f87171';                  // red
}

/* ═══════════════════════════════════════════════════════════════════════════
   UI UPDATES
═══════════════════════════════════════════════════════════════════════════ */

function updateScoreDisplay(playerId, score) {
  const el = $id(`score${playerId}`);
  if (!el) return;
  el.textContent = `${score} %`;
  el.dataset.quality = score >= 80 ? 'high' : score >= 50 ? 'mid' : 'low';
}

/* ═══════════════════════════════════════════════════════════════════════════
   FREEZE
═══════════════════════════════════════════════════════════════════════════ */

function setupFreezeButtons() {
  PLAYERS.forEach(({ id }) => {
    $id(`freeze${id}`)?.addEventListener('click', () => freezePlayer(id));
  });
}

function freezePlayer(id) {
  const ps = playerState[id];
  if (ps.frozen || ps.score === null) return;

  ps.frozen = true;

  const btn = $id(`freeze${id}`);
  if (btn) {
    btn.textContent = '❄ Eingefroren';
    btn.disabled    = true;
    btn.classList.add('freeze-btn--frozen');
  }

  const canvas = $id(`canvas${id}`);
  if (canvas) canvas.classList.add('canvas--frozen');
}

/* ═══════════════════════════════════════════════════════════════════════════
   COUNTDOWN
═══════════════════════════════════════════════════════════════════════════ */

function startCountdown() {
  const overlay = $id('countdownOverlay');
  const numEl   = $id('cdNumber');
  let count     = COUNTDOWN_FROM;

  const animate = () => {
    // Re-trigger the pop animation on each tick.
    if (numEl) {
      numEl.classList.remove('cd-number--go');
      // Force reflow so the animation restarts.
      void numEl.offsetWidth; // eslint-disable-line no-void
      numEl.textContent = count;
    }

    if (count === 3) window.TaurusAudio?.playKey('circle-master', 'countdown_3');
    if (count === 2) window.TaurusAudio?.playKey('circle-master', 'countdown_2');
    if (count === 1) window.TaurusAudio?.playKey('circle-master', 'countdown_1');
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
      window.TaurusAudio?.playKey('circle-master', 'countdown_go');
      setTimeout(() => {
        if (overlay) overlay.classList.add('overlay--hidden');
        setTimeout(() => {
          if (overlay) overlay.hidden = true;
          startGame();
        }, 420);
      }, 750);
    } else {
      animate();
      setTimeout(tick, 1000);
    }
  };

  setTimeout(tick, 1000);
}

/* ═══════════════════════════════════════════════════════════════════════════
   GAME TIMER
═══════════════════════════════════════════════════════════════════════════ */

function startGame() {
  gamePhase = 'playing';
  timeLeft  = GAME_DURATION;
  renderTimer();

  timerHandle = setInterval(() => {
    timeLeft--;
    renderTimer();
    if (timeLeft <= 0) {
      clearInterval(timerHandle);
      endGame();
    }
  }, 1000);
}

function renderTimer() {
  const el = $id('cmTimer');
  if (!el) return;
  el.textContent = timeLeft;
  if (timeLeft <= 10) el.classList.add('cm-timer--urgent');
  else                el.classList.remove('cm-timer--urgent');
}

/* ═══════════════════════════════════════════════════════════════════════════
   GAME END & RESULTS
═══════════════════════════════════════════════════════════════════════════ */

function endGame() {
  gamePhase = 'finished';
  window.TaurusAudio?.playKey('circle-master', 'game_end');

  // Disable all drawing / freeze buttons.
  PLAYERS.forEach(({ id }) => {
    const btn = $id(`freeze${id}`);
    if (btn && !playerState[id].frozen) btn.disabled = true;
  });

  // Update centre to show "Ende".
  const timerEl = $id('cmTimer');
  const labelEl = $id('cmLabel');
  if (timerEl) { timerEl.textContent = '0'; timerEl.classList.add('cm-timer--urgent'); }
  if (labelEl) labelEl.textContent = 'Zeit um!';

  setTimeout(showResults, 1200);
}

function showResults() {
  const overlay = $id('resultsOverlay');
  const grid    = $id('resultsGrid');
  if (!overlay || !grid) return;
  window.TaurusAudio?.playKey('circle-master', 'results');

  // Sort by score descending; null scores sort to the bottom.
  const ranked = PLAYERS.map((p) => ({
    id:    p.id,
    color: p.accentColor,
    score: playerState[p.id].score,
  })).sort((a, b) => (b.score ?? -1) - (a.score ?? -1));

  const medals = ['🥇', '🥈', '🥉', '4.'];

  grid.innerHTML = ranked.map((p, i) => {
    const isWinner  = i === 0 && p.score !== null;
    const scoreText = p.score !== null ? `${p.score} %` : '–';

    return `
      <div class="result-item ${isWinner ? 'result-item--winner' : ''}">
        <div class="result-rank">${medals[i]}</div>
        <div class="result-name" style="color:${p.color}">Spieler ${p.id}</div>
        <div class="result-score">${scoreText}</div>
        ${isWinner ? '<div class="result-badge">Gewinner!</div>' : ''}
      </div>`;
  }).join('');

  overlay.hidden = false;
}
