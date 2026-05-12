/* ═══════════════════════════════════════════════════════════════════════════
   TAURUS App Hub – Bubble Physics Engine
   Physics-based floating app bubbles for the eyefactive Taurus 70" touch table.
   Supports up to 10 simultaneous touch points via Pointer Events API.
═══════════════════════════════════════════════════════════════════════════ */

'use strict';

/* ── App data ────────────────────────────────────────────────────────────── */
const APPS = [
  {
    id:    'klischee-check',
    icon:  '🔍',
    name:  'Klischee-Check',
    desc:  'Baut gemeinsam eine Persona aus Hinweisen – dann kommt die Auflösung! Werden eure Vorurteile sichtbar?',
    href:  'apps/klischee-check/',
    color: '#b06af9',
    glow:  'rgba(176,106,249,0.55)',
    bg:    'rgba(176,106,249,0.18)',
  },
  {
    id:    'foto-labor',
    icon:  '📷',
    name:  'Foto-Labor',
    desc:  'Lerne Kameraeinstellungen kennen! Blende, Verschlusszeit und ISO – stelle ein und entdecke, wie das Bild entsteht.',
    href:  'apps/foto-labor/',
    color: '#14b8a6',
    glow:  'rgba(20,184,166,0.55)',
    bg:    'rgba(20,184,166,0.18)',
  },
  {
    id:    'magazin-reader',
    icon:  '📖',
    name:  'Magazine',
    desc:  'Stöbere im Archiv aller Ausgaben des Get it Magazins – jeder Jahrgang, jeder Spieler sein eigenes Heft.',
    href:  'apps/magazin-reader/',
    color: '#f59e0b',
    glow:  'rgba(245,158,11,0.55)',
    bg:    'rgba(245,158,11,0.18)',
  },
  {
    id:    'circle-master',
    icon:  '⭕',
    name:  'Kreis-Meister',
    desc:  'Startet mit Kreis-Meister und spielt danach Quadrat & Dreieck: pro Runde 90 Sekunden, Prozentwertung und gemeinsamer Ready-Start.',
    href:  'apps/circle-master/',
    color: '#f43f5e',
    glow:  'rgba(244,63,94,0.55)',
    bg:    'rgba(244,63,94,0.18)',
  },
  {
    id:    'klangformen',
    icon:  '🖍️',
    name:  'Klangformen',
    desc:  'Zeichnet erst „Maluma“, dann „Takete“ so, wie es sich anhört – danach diskutiert ihr eure unterschiedlichen Formen.',
    href:  'apps/klangformen/',
    color: '#22c55e',
    glow:  'rgba(34,197,94,0.55)',
    bg:    'rgba(34,197,94,0.18)',
  },
  {
    id:    'perspektiven-spiegel',
    icon:  '🧩',
    name:  'Perspektiven-Spiegel',
    desc:  'Kooperatives Empathie-Spiel: Jeder sieht die Welt anders! Kommuniziert, beschreibt eure Sichtweisen und löst gemeinsam das UX-Rätsel.',
    href:  'apps/perspektiven-spiegel/',
    color: '#06b6d4',
    glow:  'rgba(6,182,212,0.55)',
    bg:    'rgba(6,182,212,0.18)',
  },
];

/* ── Constants ───────────────────────────────────────────────────────────── */
const BUBBLE_RADIUS   = 90;   // CSS px
const FRICTION        = 0.986;
const RESTITUTION     = 0.72; // bounciness (0–1)
const MAX_SPEED       = 28;
const MIN_SPEED       = 0.08; // below this, zero velocity
const THROW_HISTORY   = 6;    // pointer positions kept for throw calculation
const THROW_LOOKBACK  = 4;    // history frames to average for throw velocity
const MS_PER_FRAME    = 1000 / 60; // target frame time (≈16.67 ms @ 60 fps)
const TAP_DIST_PX     = 14;   // max drag distance to be counted as a tap
const TAP_TIME_MS     = 350;  // max duration to be counted as a tap
const SAFE_PADDING    = 12;   // minimum distance from arena edge (px)

/* ── State ───────────────────────────────────────────────────────────────── */
let arenaW = 0;
let arenaH = 0;
let playerCount = 4;
let audioMuted = false;
let rafId = null;

/** @type {{ app: object, x: number, y: number, vx: number, vy: number,
 *            r: number, el: HTMLElement, captured: number|null,
 *            history: Array, startX: number, startY: number, startT: number }[]} */
const bubbles = [];

/* ── DOM refs ────────────────────────────────────────────────────────────── */
const arena          = document.getElementById('bubbleArena');
const settingsBtn    = document.getElementById('settingsBtn');
const settingsOverlay = document.getElementById('settingsOverlay');
const settingsClose  = document.getElementById('settingsClose');
const detailOverlay  = document.getElementById('detailOverlay');
const detailClose    = document.getElementById('detailClose');
const detailIcon     = document.getElementById('detailIcon');
const detailName     = document.getElementById('detailName');
const detailDesc     = document.getElementById('detailDesc');
const detailLaunch   = document.getElementById('detailLaunch');
const audioToggle    = document.getElementById('audioToggle');
const audioToggleIcon = document.getElementById('audioToggleIcon');
const audioToggleText = document.getElementById('audioToggleText');

/* ═══════════════════════════════════════════════════════════════════════════
   INIT
═══════════════════════════════════════════════════════════════════════════ */

document.addEventListener('DOMContentLoaded', () => {
  loadSettings();
  loadTheme();
  measureArena();
  createBubbles();
  bindSettings();
  bindDetail();
  bindTheme();
  startLoop();

  window.addEventListener('resize', onResize);
});

/* ── Arena measurement ───────────────────────────────────────────────────── */
function measureArena() {
  const rect = arena.getBoundingClientRect();
  arenaW = rect.width;
  arenaH = rect.height;
}

function onResize() {
  measureArena();
  // Clamp all bubbles inside new bounds
  bubbles.forEach((b) => {
    b.x = clamp(b.x, b.r + SAFE_PADDING, arenaW - b.r - SAFE_PADDING);
    b.y = clamp(b.y, b.r + SAFE_PADDING, arenaH - b.r - SAFE_PADDING);
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   BUBBLE CREATION
═══════════════════════════════════════════════════════════════════════════ */

function createBubbles() {
  const count = APPS.length;
  const r = BUBBLE_RADIUS;

  APPS.forEach((app, i) => {
    // Spread bubbles evenly across the arena, avoiding overlap
    const angle   = (i / count) * Math.PI * 2;
    const spreadR = Math.min(arenaW, arenaH) * 0.28;
    const cx      = arenaW / 2 + Math.cos(angle) * spreadR;
    const cy      = arenaH / 2 + Math.sin(angle) * spreadR;

    const vAngle  = angle + Math.PI / 2;
    const speed   = 1.5 + Math.random() * 2;

    const bubble = {
      app,
      x:        cx,
      y:        cy,
      vx:       Math.cos(vAngle) * speed,
      vy:       Math.sin(vAngle) * speed,
      r,
      el:       null,
      captured: null,
      history:  [],
      startX:   0,
      startY:   0,
      startT:   0,
    };

    bubble.el = buildBubbleEl(bubble, app);
    arena.appendChild(bubble.el);
    bubbles.push(bubble);

    bindBubblePointer(bubble);
  });
}

function buildBubbleEl(bubble, app) {
  const d = bubble.r * 2;
  const el = document.createElement('div');
  el.className = 'bubble';
  el.style.cssText = `
    width: ${d}px;
    height: ${d}px;
    background: radial-gradient(circle at 35% 35%, ${app.bg.replace('0.18)', '0.32)')}, ${app.bg});
    border: 2px solid ${app.color}55;
    box-shadow: 0 0 28px 4px ${app.glow.replace('0.55)', '0.22)')}, inset 0 0 20px rgba(255,255,255,0.04);
    --bubble-glow: ${app.glow};
  `;

  const iconEl = document.createElement('div');
  iconEl.className = 'bubble__icon';
  iconEl.textContent = app.icon;

  const nameEl = document.createElement('div');
  nameEl.className = 'bubble__name';
  nameEl.textContent = app.name;

  el.appendChild(iconEl);
  el.appendChild(nameEl);
  return el;
}

/* ═══════════════════════════════════════════════════════════════════════════
   POINTER INTERACTION
═══════════════════════════════════════════════════════════════════════════ */

function bindBubblePointer(bubble) {
  const el = bubble.el;

  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (bubble.captured !== null) return;

    bubble.captured = e.pointerId;
    el.setPointerCapture(e.pointerId);
    el.classList.add('bubble--pressed');

    bubble.startX = e.clientX;
    bubble.startY = e.clientY;
    bubble.startT = performance.now();
    bubble.vx = 0;
    bubble.vy = 0;
    bubble.history = [{ x: e.clientX, y: e.clientY, t: bubble.startT }];
  }, { passive: false });

  el.addEventListener('pointermove', (e) => {
    if (bubble.captured !== e.pointerId) return;
    e.preventDefault();

    const rect = arena.getBoundingClientRect();
    bubble.x = clamp(e.clientX - rect.left, bubble.r + SAFE_PADDING, arenaW - bubble.r - SAFE_PADDING);
    bubble.y = clamp(e.clientY - rect.top,  bubble.r + SAFE_PADDING, arenaH - bubble.r - SAFE_PADDING);

    const now = performance.now();
    bubble.history.push({ x: e.clientX, y: e.clientY, t: now });
    if (bubble.history.length > THROW_HISTORY) bubble.history.shift();
  }, { passive: false });

  el.addEventListener('pointerup', (e) => {
    if (bubble.captured !== e.pointerId) return;
    finishCapture(bubble, e);
  });

  el.addEventListener('pointercancel', (e) => {
    if (bubble.captured !== e.pointerId) return;
    bubble.captured = null;
    bubble.vx = 0;
    bubble.vy = 0;
    el.classList.remove('bubble--pressed');
  });
}

function finishCapture(bubble, e) {
  const el = bubble.el;
  el.classList.remove('bubble--pressed');

  const dx   = e.clientX - bubble.startX;
  const dy   = e.clientY - bubble.startY;
  const dist = Math.hypot(dx, dy);
  const dt   = performance.now() - bubble.startT;

  if (dist < TAP_DIST_PX && dt < TAP_TIME_MS) {
    // ── Tap: show detail popup ──
    bubble.captured = null;
    el.releasePointerCapture(e.pointerId);
    showDetail(bubble.app);
    return;
  }

  // ── Throw: compute velocity from recent history ──
  if (bubble.history.length >= 2) {
    const last = bubble.history[bubble.history.length - 1];
    const prev = bubble.history[Math.max(0, bubble.history.length - THROW_LOOKBACK)];
    const dts  = last.t - prev.t;
    if (dts > 0 && dts < 250) {
      const pxPerMs = { x: (last.x - prev.x) / dts, y: (last.y - prev.y) / dts };
      // Convert px/ms → px/frame using target frame time
      bubble.vx = pxPerMs.x * MS_PER_FRAME;
      bubble.vy = pxPerMs.y * MS_PER_FRAME;
      const spd = Math.hypot(bubble.vx, bubble.vy);
      if (spd > MAX_SPEED) {
        bubble.vx = (bubble.vx / spd) * MAX_SPEED;
        bubble.vy = (bubble.vy / spd) * MAX_SPEED;
      }
    }
  }

  bubble.captured = null;
  el.releasePointerCapture(e.pointerId);
}

/* ═══════════════════════════════════════════════════════════════════════════
   PHYSICS LOOP
═══════════════════════════════════════════════════════════════════════════ */

function startLoop() {
  rafId = requestAnimationFrame(tick);
}

function tick() {
  rafId = requestAnimationFrame(tick);
  updatePhysics();
  renderBubbles();
}

function updatePhysics() {
  const n = bubbles.length;

  // 1. Update free (non-captured) bubbles
  for (let i = 0; i < n; i++) {
    const b = bubbles[i];
    if (b.captured !== null) continue;

    b.vx *= FRICTION;
    b.vy *= FRICTION;

    // Zero out tiny velocities to reduce jitter
    if (Math.abs(b.vx) < MIN_SPEED) b.vx = 0;
    if (Math.abs(b.vy) < MIN_SPEED) b.vy = 0;

    b.x += b.vx;
    b.y += b.vy;

    // Wall bouncing (with safe padding)
    const minX = b.r + SAFE_PADDING;
    const maxX = arenaW - b.r - SAFE_PADDING;
    const minY = b.r + SAFE_PADDING;
    const maxY = arenaH - b.r - SAFE_PADDING;

    if (b.x < minX) { b.x = minX; b.vx =  Math.abs(b.vx) * RESTITUTION; }
    if (b.x > maxX) { b.x = maxX; b.vx = -Math.abs(b.vx) * RESTITUTION; }
    if (b.y < minY) { b.y = minY; b.vy =  Math.abs(b.vy) * RESTITUTION; }
    if (b.y > maxY) { b.y = maxY; b.vy = -Math.abs(b.vy) * RESTITUTION; }
  }

  // 2. Bubble–bubble collisions (elastic)
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      resolveCollision(bubbles[i], bubbles[j]);
    }
  }
}

function resolveCollision(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distSq = dx * dx + dy * dy;
  const minDist = a.r + b.r;

  if (distSq >= minDist * minDist || distSq === 0) return;

  const dist   = Math.sqrt(distSq);
  const nx     = dx / dist;
  const ny     = dy / dist;
  const overlap = (minDist - dist) * 0.5;

  // Separate them (only move free bubbles)
  const aFree = a.captured === null;
  const bFree = b.captured === null;

  if (aFree && bFree) {
    a.x -= nx * overlap;
    a.y -= ny * overlap;
    b.x += nx * overlap;
    b.y += ny * overlap;
  } else if (aFree) {
    a.x -= nx * overlap * 2;
    a.y -= ny * overlap * 2;
  } else if (bFree) {
    b.x += nx * overlap * 2;
    b.y += ny * overlap * 2;
  } else {
    return; // both captured, skip
  }

  // Impulse exchange (equal mass assumption)
  const dvx = b.vx - a.vx;
  const dvy = b.vy - a.vy;
  const dot  = dvx * nx + dvy * ny;
  if (dot > 0) return; // already separating

  const impulse = dot * (1 + RESTITUTION) * 0.5;

  if (aFree) { a.vx += impulse * nx; a.vy += impulse * ny; }
  if (bFree) { b.vx -= impulse * nx; b.vy -= impulse * ny; }

  // Cap speeds
  [a, b].forEach((bubble) => {
    const spd = Math.hypot(bubble.vx, bubble.vy);
    if (spd > MAX_SPEED) {
      bubble.vx = (bubble.vx / spd) * MAX_SPEED;
      bubble.vy = (bubble.vy / spd) * MAX_SPEED;
    }
  });
}

function renderBubbles() {
  bubbles.forEach((b) => {
    b.el.style.transform = `translate(${b.x - b.r}px, ${b.y - b.r}px)`;
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   DETAIL POPUP
═══════════════════════════════════════════════════════════════════════════ */

function updateDetailPlayerUI() {
  const display  = document.getElementById('detailPlayersDisplay');
  const selector = document.getElementById('detailPlayersSelector');
  if (display)  display.textContent = `${playerCount} Spieler`;
  if (selector) {
    selector.querySelectorAll('.player-btn').forEach((btn) => {
      const n = parseInt(btn.dataset.count, 10);
      btn.classList.toggle('player-btn--active', n === playerCount);
    });
  }
}

function showDetail(app) {
  detailIcon.textContent   = app.icon;
  detailName.textContent   = app.name;
  detailDesc.textContent   = app.desc;
  detailLaunch.href        = app.href;
  updateDetailPlayerUI();

  // Collapse player selector on open
  const selector = document.getElementById('detailPlayersSelector');
  if (selector) selector.setAttribute('hidden', '');

  detailOverlay.removeAttribute('hidden');
}

function hideDetail() {
  detailOverlay.setAttribute('hidden', '');
}

function bindDetail() {
  detailClose.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    hideDetail();
  });

  // Close on backdrop tap
  detailOverlay.addEventListener('pointerdown', (e) => {
    if (e.target === detailOverlay) hideDetail();
  });

  // Player count edit button (pencil icon in detail card)
  const editBtn  = document.getElementById('detailPlayersEdit');
  const selector = document.getElementById('detailPlayersSelector');
  if (editBtn && selector) {
    editBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      const hidden = selector.hasAttribute('hidden');
      if (hidden) selector.removeAttribute('hidden');
      else        selector.setAttribute('hidden', '');
    });

    selector.querySelectorAll('.player-btn').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        playerCount = parseInt(btn.dataset.count, 10);
        saveSettings();
        updateDetailPlayerUI();
        selector.setAttribute('hidden', '');
      });
    });
  }
}

/* ═══════════════════════════════════════════════════════════════════════════
   THEME
═══════════════════════════════════════════════════════════════════════════ */

function loadTheme() {
  const theme = window.TaurusRuntime?.getTheme ? window.TaurusRuntime.getTheme() : (localStorage.getItem('taurus_theme') === 'light' ? 'light' : 'dark');
  if (theme === 'light') {
    document.body.classList.add('light-mode');
  }
  updateThemeBtn();
}

function bindTheme() {
  const btn = document.getElementById('themeBtn');
  if (!btn) return;
  btn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    const isLight = document.body.classList.toggle('light-mode');
    if (window.TaurusRuntime?.setTheme) window.TaurusRuntime.setTheme(isLight ? 'light' : 'dark');
    else localStorage.setItem('taurus_theme', isLight ? 'light' : 'dark');
    updateThemeBtn();
  });
}

function updateThemeBtn() {
  const btn = document.getElementById('themeBtn');
  if (!btn) return;
  const isLight = document.body.classList.contains('light-mode');
  btn.setAttribute('aria-label', isLight ? 'Dunkelmodus aktivieren' : 'Hellmodus aktivieren');
  btn.querySelector('.icon-sun').style.display  = isLight ? 'none'  : '';
  btn.querySelector('.icon-moon').style.display = isLight ? ''      : 'none';
}

/* ═══════════════════════════════════════════════════════════════════════════
   SETTINGS
═══════════════════════════════════════════════════════════════════════════ */

function loadSettings() {
  const stored = window.TaurusRuntime?.getPlayerCount ? window.TaurusRuntime.getPlayerCount() : parseInt(localStorage.getItem('taurus_players'), 10);
  if (stored === 2 || stored === 3 || stored === 4) playerCount = stored;
  else playerCount = 4;

  if (window.TaurusRuntime?.isMuted) audioMuted = window.TaurusRuntime.isMuted();
  else audioMuted = localStorage.getItem('taurus_audio_muted') === '1';
}

function saveSettings() {
  if (window.TaurusRuntime?.setPlayerCount) window.TaurusRuntime.setPlayerCount(playerCount);
  else localStorage.setItem('taurus_players', String(playerCount));

  if (window.TaurusRuntime?.setMuted) window.TaurusRuntime.setMuted(audioMuted);
  else localStorage.setItem('taurus_audio_muted', audioMuted ? '1' : '0');
}

function updateAudioUI() {
  if (!audioToggle || !audioToggleIcon || !audioToggleText) return;
  audioToggle.setAttribute('aria-pressed', audioMuted ? 'false' : 'true');
  audioToggle.setAttribute('aria-label', audioMuted ? 'Audio einschalten' : 'Audio ausschalten');
  audioToggleIcon.textContent = audioMuted ? '🔇' : '🔊';
  audioToggleText.textContent = audioMuted ? 'Audio aus' : 'Audio an';
}

function bindSettings() {
  settingsBtn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    settingsOverlay.removeAttribute('hidden');
  });

  settingsClose.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    settingsOverlay.setAttribute('hidden', '');
  });

  settingsOverlay.addEventListener('pointerdown', (e) => {
    if (e.target === settingsOverlay) settingsOverlay.setAttribute('hidden', '');
  });

  if (audioToggle) {
    updateAudioUI();
    audioToggle.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      audioMuted = !audioMuted;
      saveSettings();
      updateAudioUI();
    });
  }
}

/* ── Utility ─────────────────────────────────────────────────────────────── */
function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
