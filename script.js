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
    defaultVisible: false,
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
    defaultVisible: false,
  },
  {
    id:    'magazin-reader',
    icon:  '📖',
    name:  'Magazine',
    desc:  'Stöbere im Archiv aller Ausgaben des Get it Magazins – jeder Jahrgang, jeder Leser sein eigenes Heft.',
    href:  'apps/magazin-reader/',
    color: '#f59e0b',
    glow:  'rgba(245,158,11,0.55)',
    bg:    'rgba(245,158,11,0.18)',
    playerLabel: 'Leser',
    allowedPlayers: [2, 4],
    launchLabel: 'Magazine öffnen',
  },
  {
    id:    'circle-master',
    icon:  '⭕',
    name:  'Kreis-Meister',
    desc:  'Zeichnet in 60 Sekunden den perfektesten Kreis. Wer erreicht die höchste Genauigkeit?',
    href:  'apps/circle-master/',
    color: '#f43f5e',
    glow:  'rgba(244,63,94,0.55)',
    bg:    'rgba(244,63,94,0.18)',
    allowedPlayers: [2, 4],
  },
  {
    id:    'line-master',
    icon:  '━',
    name:  'Linien-Meister',
    desc:  'Zeichnet in 60 Sekunden die geradeste Linie. Wer bleibt am ruhigsten und trifft die sauberste Strecke?',
    href:  'apps/line-master/',
    color: '#38bdf8',
    glow:  'rgba(56,189,248,0.55)',
    bg:    'rgba(56,189,248,0.18)',
    allowedPlayers: [2, 4],
  },
  {
    id:    'formen-meister',
    icon:  '◻️',
    name:  'Formen-Meister',
    desc:  'Zeichnet Kreis, Quadrat und Dreieck. Nach jedem Level kommt direkt die Auswertung, dann geht es weiter.',
    href:  'apps/formen-meister/',
    color: '#ec4899',
    glow:  'rgba(236,72,153,0.55)',
    bg:    'rgba(236,72,153,0.18)',
    defaultVisible: false,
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
    defaultVisible: false,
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
    defaultVisible: false,
  },
  {
    id:    'stroop-duell',
    icon:  '🎨',
    name:  'Farben-Duell',
    desc:  'Stroop-Spiel für 2 oder 4 Personen: Entscheidet schnell, ob Wortfarbe und Farbwort zusammenpassen.',
    href:  'apps/stroop-duell/',
    color: '#ef4444',
    glow:  'rgba(239,68,68,0.55)',
    bg:    'rgba(239,68,68,0.18)',
    allowedPlayers: [2, 4],
  },
];

/* ── Constants ───────────────────────────────────────────────────────────── */
const BUBBLE_RADIUS   = 90;   // CSS px
const FRICTION        = 0.986;
const RESTITUTION     = 0.72; // bounciness (0–1)
const MAX_SPEED       = 28;
const MIN_SPEED       = 0.08; // below this, zero velocity
const HOVER_AMPLITUDE = 7;    // visual floating distance in px
const HOVER_SPEED     = 0.0014; // visual floating speed
const THROW_HISTORY   = 6;    // pointer positions kept for throw calculation
const THROW_LOOKBACK  = 4;    // history frames to average for throw velocity
const MS_PER_FRAME    = 1000 / 60; // target frame time (≈16.67 ms @ 60 fps)
const TAP_DIST_PX     = 14;   // max drag distance to be counted as a tap
const TAP_TIME_MS     = 350;  // max duration to be counted as a tap
const SAFE_PADDING    = 12;   // minimum distance from arena edge (px)
const LAUNCH_FADE_DURATION_MS = 3000;
const BUBBLE_COLLISION_SOUND_THROTTLE_MS = 420;
const BUBBLE_COLLISION_SOUND_MIN_SPEED = 3.2;
const HUB_MUSIC_VOLUME = 0.42;
const HOME_BOOT_MODE_KEY = 'humex_home_boot_mode';
const FULL_BOOT_DURATION_MS = 7000;
const QUICK_BOOT_DURATION_MS = 3000;
const AIR_HOCKEY_THROW_WINDOW_MS = 4500;
const AIR_HOCKEY_THROW_MIN_SPEED = 13.5;
const AIR_HOCKEY_IMPACT_MIN_SPEED = 8.5;
const AIR_HOCKEY_IMPACT_WINDOW_MS = 4200;
const AIR_HOCKEY_GOAL_RATIO = 0.36;
const AIR_HOCKEY_SCORE_TO_WIN = 2;
const AIR_HOCKEY_TRIGGER_THROW_COUNT = 3;
const AIR_HOCKEY_PUCK_RADIUS = 34;
const AIR_HOCKEY_MALLET_RADIUS = 56;
const AIR_HOCKEY_MAX_PUCK_SPEED = 36;
const AIR_HOCKEY_PUCK_FRICTION = 0.994;
const AIR_HOCKEY_MALLET_FRICTION = 0.72;
const AIR_HOCKEY_PUCK_SOUND_THROTTLE_MS = 90;
const VISIBLE_APPS_KEY = 'taurus_visible_apps';
const EDGE_LIGHT_KEY = 'taurus_edge_light';
const DETAIL_VOICE_KEY = 'taurus_detail_voice_enabled';
const AIR_HOCKEY_ENABLED_KEY = 'taurus_air_hockey_enabled';
const HUB_MUSIC_ENABLED_KEY = 'taurus_hub_music_enabled';
const HUB_MUSIC_TRACK_KEY = 'taurus_hub_music_track';
const DEFAULT_HUB_MUSIC_TRACK_ID = 'track-1';
const ADMIN_PIN = '0000';

/* ── State ───────────────────────────────────────────────────────────────── */
let arenaW = 0;
let arenaH = 0;
let playerCount = 4;
let audioMuted = false;
let currentDetailAppId = null;
let settingsAdminOpen = false;
let adminPinInput = '';
let edgeLightEnabled = true;
let airHockeyEnabled = true;
let detailVoiceEnabled = false;
let hubMusicTrackId = 'none';
let hubMusicStarted = false;
let hubMusicAudio = null;
let currentHubMusicSrc = null;
let gameMusicEnabled = true;
let rafId = null;
let lastBubbleCollisionSound = 0;
let bubbleCollisionAudio = null;
let bubbleCollisionAudioSrc = null;
let bootIntroAudio = null;
let airHockeyActive = false;
let airHockeyTransitioning = false;
let airHockeyScores = { left: 0, right: 0 };
let airHockeyRoundLocked = false;
let airHockeyFieldEl = null;
let airHockeyScoreEl = null;
let airHockeyHomeBtn = null;
let airHockeyConfirmEl = null;
let airHockeyWinnerEl = null;
let airHockeyMusicAudio = null;
let airHockeyMusicSrc = null;
let airHockeyPuckAudio = null;
let airHockeyPuckAudioSrc = null;
let lastAirHockeyPuckSound = 0;
let airHockeyActors = { puck: null, left: null, right: null };
let recentBubbleThrows = [];
let recentBubbleImpacts = [];

/** @type {{ app: object, x: number, y: number, vx: number, vy: number,
 *            r: number, el: HTMLElement, captured: number|null,
 *            hoverPhase: number, hoverX: number, hoverY: number,
 *            history: Array, startX: number, startY: number, startT: number }[]} */
const bubbles = [];

/* ── DOM refs ────────────────────────────────────────────────────────────── */
const bootScreen     = document.getElementById('bootScreen');
const arena          = document.getElementById('bubbleArena');
const infoBtn        = document.getElementById('infoBtn');
const infoOverlay    = document.getElementById('infoOverlay');
const infoClose      = document.getElementById('infoClose');
const settingsBtn    = document.getElementById('settingsBtn');
const settingsOverlay = document.getElementById('settingsOverlay');
const settingsClose  = document.getElementById('settingsClose');
const settingsTitle  = document.getElementById('settingsTitle');
const detailOverlay  = document.getElementById('detailOverlay');
const detailClose    = document.getElementById('detailClose');
const detailIcon     = document.getElementById('detailIcon');
const detailName     = document.getElementById('detailName');
const detailDesc     = document.getElementById('detailDesc');
const detailTips     = document.getElementById('detailTips');
const detailLaunch   = document.getElementById('detailLaunch');
const detailSpeak    = document.getElementById('detailSpeak');
const audioToggle    = document.getElementById('audioToggle');
const audioToggleState = document.getElementById('audioToggleState');
const edgeLightToggle = document.getElementById('edgeLightToggle');
const edgeLightToggleState = document.getElementById('edgeLightToggleState');
const airHockeyToggle = document.getElementById('airHockeyToggle');
const airHockeyToggleState = document.getElementById('airHockeyToggleState');
const hubMusicTrackRow = document.getElementById('hubMusicTrackRow');
const hubMusicTrackLabel = document.getElementById('hubMusicTrackLabel');
const hubMusicPrev = document.getElementById('hubMusicPrev');
const hubMusicNext = document.getElementById('hubMusicNext');
const gameMusicToggle = document.getElementById('gameMusicToggle');
const gameMusicToggleState = document.getElementById('gameMusicToggleState');
const adminOpenBtn = document.getElementById('adminOpenBtn');
const settingsAdmin = document.getElementById('settingsAdmin');
const settingsMain = document.getElementById('settingsMain');
const pinDots = document.getElementById('pinDots');
const pinPad = document.getElementById('pinPad');
const adminPinScreen = document.getElementById('adminPinScreen');
const adminAppsScreen = document.getElementById('adminAppsScreen');
const adminSubtitle = document.getElementById('adminSubtitle');
const adminApps = document.getElementById('adminApps');
const adminBackBtn = document.getElementById('adminBackBtn');
const adminBackBtnApps = document.getElementById('adminBackBtnApps');
const settingsCloseX = document.getElementById('settingsCloseX');

/* ═══════════════════════════════════════════════════════════════════════════
   INIT
═══════════════════════════════════════════════════════════════════════════ */

document.addEventListener('DOMContentLoaded', () => {
  bindBootScreen();
  loadSettings();
  applyEdgeLight();
  loadTheme();
  measureArena();
  createBubbles();
  bindSettings();
  bindInfo();
  bindDetail();
  bindTheme();
  bindGlobalAudioStart();
  bindHubMusicResume();
  startLoop();

  window.addEventListener('resize', onResize);
});

function bindBootScreen() {
  if (!bootScreen) return;
  const isQuickBoot = sessionStorage.getItem(HOME_BOOT_MODE_KEY) === 'quick';
  sessionStorage.removeItem(HOME_BOOT_MODE_KEY);

  if (isQuickBoot) {
    bootScreen.classList.add('boot-screen--quick');
  } else {
    playBootIntroSound();
  }

  window.setTimeout(() => {
    bootScreen.classList.add('is-finished');
    window.setTimeout(() => {
      bootScreen.remove();
    }, 900);
  }, isQuickBoot ? QUICK_BOOT_DURATION_MS : FULL_BOOT_DURATION_MS);
}

function playBootIntroSound() {
  if (audioMuted) return;
  const src = window.TaurusAudio?.resolveAudioFile?.('hub', 'boot_intro');
  if (!src) return;

  if (!bootIntroAudio) {
    bootIntroAudio = new Audio(src);
    bootIntroAudio.volume = 1;
  }
  bootIntroAudio.pause();
  bootIntroAudio.currentTime = 0;

  const playPromise = bootIntroAudio.play();
  if (playPromise?.catch) {
    playPromise.catch(() => {
      const retry = () => {
        if (!bootScreen || bootScreen.classList.contains('is-finished')) return;
        bootIntroAudio?.play().catch(() => {});
      };
      window.addEventListener('pointerdown', retry, { once: true });
      window.addEventListener('keydown', retry, { once: true });
    });
  }
}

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
  const apps = getVisibleApps();
  const count = apps.length;
  if (count === 0) return;
  const r = BUBBLE_RADIUS;

  apps.forEach((app, i) => {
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
      hoverPhase: Math.random() * Math.PI * 2,
      hoverX: Math.cos(angle) * HOVER_AMPLITUDE,
      hoverY: Math.sin(angle) * HOVER_AMPLITUDE,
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

function rebuildBubbles() {
  bubbles.splice(0, bubbles.length);
  arena.innerHTML = '';
  createBubbles();
  if (airHockeyActive || airHockeyTransitioning) buildAirHockeyField();
}

function parseVisibleApps() {
  try {
    return JSON.parse(localStorage.getItem(VISIBLE_APPS_KEY) || '{}');
  } catch (_) {
    return {};
  }
}

function isAppVisible(app) {
  const map = parseVisibleApps();
  if (Object.prototype.hasOwnProperty.call(map, app.id)) return !!map[app.id];
  return app.defaultVisible !== false;
}

function setAppVisible(appId, visible) {
  const map = parseVisibleApps();
  map[appId] = !!visible;
  localStorage.setItem(VISIBLE_APPS_KEY, JSON.stringify(map));
}

function getVisibleApps() {
  return APPS.filter(isAppVisible);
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
    if (airHockeyActive && bubble.airHockeyRole === 'puck') return;
    if (airHockeyActive && !bubble.airHockeyRole) return;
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
    if (!airHockeyActive) window.TaurusAudio?.playKey('hub', 'bubble_tap');
  }, { passive: false });

  el.addEventListener('pointermove', (e) => {
    if (bubble.captured !== e.pointerId) return;
    e.preventDefault();

    const rect = arena.getBoundingClientRect();
    const now = performance.now();
    const prev = bubble.history[bubble.history.length - 1];
    bubble.x = clamp(e.clientX - rect.left, bubble.r + SAFE_PADDING, arenaW - bubble.r - SAFE_PADDING);
    bubble.y = clamp(e.clientY - rect.top,  bubble.r + SAFE_PADDING, arenaH - bubble.r - SAFE_PADDING);

    if (airHockeyActive && bubble.airHockeyRole) {
      clampAirHockeyMallet(bubble);
      if (prev && now > prev.t) {
        const frameScale = MS_PER_FRAME / (now - prev.t);
        bubble.vx = (e.clientX - prev.x) * frameScale;
        bubble.vy = (e.clientY - prev.y) * frameScale;
      }
    }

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
    if (!airHockeyActive) {
      bubble.vx = 0;
      bubble.vy = 0;
    }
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

  if (!airHockeyActive && dist < TAP_DIST_PX && dt < TAP_TIME_MS) {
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
      if (!airHockeyActive) recordBubbleThrow(bubble, spd);
    }
  }

  bubble.captured = null;
  el.releasePointerCapture(e.pointerId);
  if (airHockeyActive && bubble.airHockeyRole) {
    bubble.vx *= 0.35;
    bubble.vy *= 0.35;
  }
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
  if (airHockeyActive) {
    updateAirHockeyPhysics();
    return;
  }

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

    if (b.x < minX) { b.x = minX; b.vx =  Math.abs(b.vx) * RESTITUTION; handleBubbleImpact(b, Math.hypot(b.vx, b.vy)); }
    if (b.x > maxX) { b.x = maxX; b.vx = -Math.abs(b.vx) * RESTITUTION; handleBubbleImpact(b, Math.hypot(b.vx, b.vy)); }
    if (b.y < minY) { b.y = minY; b.vy =  Math.abs(b.vy) * RESTITUTION; handleBubbleImpact(b, Math.hypot(b.vx, b.vy)); }
    if (b.y > maxY) { b.y = maxY; b.vy = -Math.abs(b.vy) * RESTITUTION; handleBubbleImpact(b, Math.hypot(b.vx, b.vy)); }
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
  handleBubbleImpact(a, Math.abs(dot), b);
}

function renderBubbles() {
  const now = performance.now();

  bubbles.forEach((b) => {
    let hoverX = 0;
    let hoverY = 0;

    if (!airHockeyActive && b.captured === null) {
      const t = now * HOVER_SPEED + b.hoverPhase;
      hoverX = Math.cos(t) * b.hoverX;
      hoverY = Math.sin(t * 1.23) * b.hoverY;
    }

    b.el.style.transform = `translate(${b.x - b.r + hoverX}px, ${b.y - b.r + hoverY}px)`;
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   AIR HOCKEY EASTER EGG
═══════════════════════════════════════════════════════════════════════════ */

function recordBubbleThrow(bubble, speed) {
  if (!airHockeyEnabled) return;
  if (airHockeyActive || airHockeyTransitioning || speed < AIR_HOCKEY_THROW_MIN_SPEED) return;
  const now = performance.now();
  recentBubbleThrows = recentBubbleThrows
    .filter((item) => now - item.t <= AIR_HOCKEY_THROW_WINDOW_MS)
    .concat({ bubble, t: now, speed });
  maybeTriggerAirHockey();
}

function handleBubbleImpact(bubble, impactSpeed, otherBubble = null) {
  if (airHockeyActive) {
    maybePlayAirHockeyPuckSound(impactSpeed);
    return;
  }

  maybePlayBubbleCollisionSound(impactSpeed);
  if (!airHockeyEnabled) return;
  if (airHockeyTransitioning || impactSpeed < AIR_HOCKEY_IMPACT_MIN_SPEED) return;

  const now = performance.now();
  recentBubbleImpacts = recentBubbleImpacts
    .filter((item) => now - item.t <= AIR_HOCKEY_IMPACT_WINDOW_MS)
    .concat({ bubble, otherBubble, t: now, speed: impactSpeed });
  maybeTriggerAirHockey();
}

function maybeTriggerAirHockey() {
  if (!airHockeyEnabled) return;
  if (airHockeyActive || airHockeyTransitioning) return;
  if (bubbles.length < 3) return;

  const now = performance.now();
  recentBubbleThrows = recentBubbleThrows.filter((item) => now - item.t <= AIR_HOCKEY_THROW_WINDOW_MS);
  recentBubbleImpacts = recentBubbleImpacts.filter((item) => now - item.t <= AIR_HOCKEY_IMPACT_WINDOW_MS);

  if (recentBubbleThrows.length >= AIR_HOCKEY_TRIGGER_THROW_COUNT) {
    enterAirHockeyMode();
  }
}

function enterAirHockeyMode() {
  if (airHockeyActive || airHockeyTransitioning) return;
  if (bubbles.length < 3) return;

  airHockeyTransitioning = true;
  hideDetail();
  closeSettings();
  recentBubbleThrows = [];
  recentBubbleImpacts = [];
  airHockeyScores = { left: 0, right: 0 };
  airHockeyRoundLocked = false;

  document.body.classList.add('air-hockey-transition');
  measureArena();
  buildAirHockeyField();
  fadeHubMusicTo(0, 700);
  startAirHockeyMusic();
  setupAirHockeyActors();

  updateAirHockeyScore();
  window.setTimeout(() => {
    airHockeyActive = true;
    airHockeyTransitioning = false;
    document.body.classList.remove('air-hockey-transition');
    document.body.classList.add('air-hockey-mode');
    if (airHockeyFieldEl) airHockeyFieldEl.classList.add('air-hockey-field--active');
  }, 720);
}

function setupAirHockeyActors() {
  const [puck, left, right] = bubbles;
  if (!puck || !left || !right) return;

  airHockeyActors = { puck, left, right };

  bubbles.forEach((bubble) => {
    bubble.captured = null;
    bubble.vx = 0;
    bubble.vy = 0;
    bubble.hoverX = 0;
    bubble.hoverY = 0;
    bubble.airHockeyRole = null;
    bubble.el.classList.remove('bubble--air-puck', 'bubble--air-mallet', 'bubble--air-mallet-left', 'bubble--air-mallet-right');
    bubble.el.classList.add('bubble--air-hidden');
  });

  configureAirHockeyActor(puck, 'puck', AIR_HOCKEY_PUCK_RADIUS, arenaW / 2, arenaH / 2);
  configureAirHockeyActor(left, 'left', AIR_HOCKEY_MALLET_RADIUS, arenaW * 0.18, arenaH / 2);
  configureAirHockeyActor(right, 'right', AIR_HOCKEY_MALLET_RADIUS, arenaW * 0.82, arenaH / 2);
}

function configureAirHockeyActor(bubble, role, radius, x, y) {
  bubble.airHockeyRole = role;
  bubble.r = radius;
  bubble.x = x;
  bubble.y = y;
  bubble.vx = 0;
  bubble.vy = 0;
  bubble.el.classList.remove('bubble--air-hidden');
  bubble.el.classList.add(role === 'puck' ? 'bubble--air-puck' : 'bubble--air-mallet');
  if (role === 'left') bubble.el.classList.add('bubble--air-mallet-left');
  if (role === 'right') bubble.el.classList.add('bubble--air-mallet-right');
  bubble.el.style.width = `${radius * 2}px`;
  bubble.el.style.height = `${radius * 2}px`;
  clampAirHockeyMallet(bubble);
}

function buildAirHockeyField() {
  removeAirHockeyField();

  airHockeyFieldEl = document.createElement('div');
  airHockeyFieldEl.className = 'air-hockey-field';
  airHockeyFieldEl.setAttribute('aria-hidden', 'true');
  airHockeyFieldEl.innerHTML = `
    <div class="air-hockey-field__center-line"></div>
    <div class="air-hockey-field__center-circle"></div>
    <div class="air-hockey-field__goal air-hockey-field__goal--left"></div>
    <div class="air-hockey-field__goal air-hockey-field__goal--right"></div>
  `;
  arena.prepend(airHockeyFieldEl);

  airHockeyScoreEl = document.createElement('div');
  airHockeyScoreEl.className = 'air-hockey-score';
  airHockeyScoreEl.setAttribute('aria-live', 'polite');
  document.body.appendChild(airHockeyScoreEl);

  airHockeyHomeBtn = document.createElement('button');
  airHockeyHomeBtn.className = 'air-hockey-home';
  airHockeyHomeBtn.type = 'button';
  airHockeyHomeBtn.setAttribute('aria-label', 'Air Hockey beenden');
  airHockeyHomeBtn.innerHTML = `
    <svg viewBox="0 0 24 24" width="27" height="27" aria-hidden="true" focusable="false">
      <path d="M3 11.5 12 4l9 7.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M5.5 10.5V20h13v-9.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/>
      <path d="M9.5 20v-6h5v6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round"/>
    </svg>
  `;
  airHockeyHomeBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    playUiClick();
    showAirHockeyExitConfirm();
  });
  document.body.appendChild(airHockeyHomeBtn);
}

function removeAirHockeyField() {
  airHockeyFieldEl?.remove();
  airHockeyScoreEl?.remove();
  airHockeyHomeBtn?.remove();
  airHockeyConfirmEl?.remove();
  airHockeyWinnerEl?.remove();
  airHockeyFieldEl = null;
  airHockeyScoreEl = null;
  airHockeyHomeBtn = null;
  airHockeyConfirmEl = null;
  airHockeyWinnerEl = null;
}

function updateAirHockeyPhysics() {
  const puck = airHockeyActors.puck;
  const mallets = [airHockeyActors.left, airHockeyActors.right].filter(Boolean);
  if (!puck) return;

  mallets.forEach((mallet) => {
    clampAirHockeyMallet(mallet);
    if (mallet.captured === null) {
      mallet.vx *= AIR_HOCKEY_MALLET_FRICTION;
      mallet.vy *= AIR_HOCKEY_MALLET_FRICTION;
      if (Math.abs(mallet.vx) < MIN_SPEED) mallet.vx = 0;
      if (Math.abs(mallet.vy) < MIN_SPEED) mallet.vy = 0;
    }
  });

  const goal = getAirHockeyGoalBounds();

  if (!airHockeyRoundLocked) {
    puck.vx *= AIR_HOCKEY_PUCK_FRICTION;
    puck.vy *= AIR_HOCKEY_PUCK_FRICTION;

    if (Math.abs(puck.vx) < MIN_SPEED) puck.vx = 0;
    if (Math.abs(puck.vy) < MIN_SPEED) puck.vy = 0;

    puck.x += puck.vx;
    puck.y += puck.vy;

    const minX = puck.r + SAFE_PADDING;
    const maxX = arenaW - puck.r - SAFE_PADDING;
    const minY = puck.r + SAFE_PADDING;
    const maxY = arenaH - puck.r - SAFE_PADDING;
    const fullyInsideGoal = puck.y - puck.r >= goal.top && puck.y + puck.r <= goal.bottom;
    const crossedLeftGoal = puck.x - puck.r <= SAFE_PADDING;
    const crossedRightGoal = puck.x + puck.r >= arenaW - SAFE_PADDING;

    if (puck.x < minX) {
      if (fullyInsideGoal && crossedLeftGoal) {
        scoreAirHockeyPoint('right');
      } else {
        puck.x = minX;
        puck.vx = Math.abs(puck.vx) * 0.96;
        maybePlayAirHockeyPuckSound(Math.hypot(puck.vx, puck.vy));
      }
    }
    if (puck.x > maxX) {
      if (fullyInsideGoal && crossedRightGoal) {
        scoreAirHockeyPoint('left');
      } else {
        puck.x = maxX;
        puck.vx = -Math.abs(puck.vx) * 0.96;
        maybePlayAirHockeyPuckSound(Math.hypot(puck.vx, puck.vy));
      }
    }
    if (puck.y < minY) { puck.y = minY; puck.vy = Math.abs(puck.vy) * 0.96; maybePlayAirHockeyPuckSound(Math.hypot(puck.vx, puck.vy)); }
    if (puck.y > maxY) { puck.y = maxY; puck.vy = -Math.abs(puck.vy) * 0.96; maybePlayAirHockeyPuckSound(Math.hypot(puck.vx, puck.vy)); }

    mallets.forEach((mallet) => resolveAirHockeyMalletHit(mallet, puck));
    capAirHockeyPuckSpeed(puck);
  }
}

function resolveAirHockeyMalletHit(mallet, puck) {
  if (!mallet || !puck) return;

  const dx = puck.x - mallet.x;
  const dy = puck.y - mallet.y;
  const minDist = puck.r + mallet.r;
  const distSq = dx * dx + dy * dy;
  if (distSq >= minDist * minDist || distSq === 0) return;

  const dist = Math.sqrt(distSq);
  const nx = dx / dist;
  const ny = dy / dist;
  const overlap = minDist - dist;
  puck.x += nx * overlap;
  puck.y += ny * overlap;

  const malletSpeedTowardPuck = mallet.vx * nx + mallet.vy * ny;
  const puckSpeedTowardMallet = puck.vx * nx + puck.vy * ny;
  const impulse = Math.max(3.5, malletSpeedTowardPuck * 1.18 - puckSpeedTowardMallet * 0.42);

  puck.vx += nx * impulse + mallet.vx * 0.18;
  puck.vy += ny * impulse + mallet.vy * 0.18;
  capAirHockeyPuckSpeed(puck);
  maybePlayAirHockeyPuckSound(Math.max(Math.hypot(mallet.vx, mallet.vy), Math.hypot(puck.vx, puck.vy)));
}

function capAirHockeyPuckSpeed(bubble) {
  const spd = Math.hypot(bubble.vx, bubble.vy);
  if (spd > AIR_HOCKEY_MAX_PUCK_SPEED) {
    bubble.vx = (bubble.vx / spd) * AIR_HOCKEY_MAX_PUCK_SPEED;
    bubble.vy = (bubble.vy / spd) * AIR_HOCKEY_MAX_PUCK_SPEED;
  }
}

function clampAirHockeyMallet(bubble) {
  if (!bubble || (bubble.airHockeyRole !== 'left' && bubble.airHockeyRole !== 'right')) return;

  const centerGap = Math.max(20, bubble.r * 0.36);
  const minX = bubble.r + SAFE_PADDING;
  const maxX = arenaW - bubble.r - SAFE_PADDING;
  const minY = bubble.r + SAFE_PADDING;
  const maxY = arenaH - bubble.r - SAFE_PADDING;

  if (bubble.airHockeyRole === 'left') {
    bubble.x = clamp(bubble.x, minX, arenaW / 2 - centerGap - bubble.r);
  } else {
    bubble.x = clamp(bubble.x, arenaW / 2 + centerGap + bubble.r, maxX);
  }
  bubble.y = clamp(bubble.y, minY, maxY);
}

function getAirHockeyGoalBounds() {
  const goalH = arenaH * AIR_HOCKEY_GOAL_RATIO;
  const top = (arenaH - goalH) / 2;
  return { top, bottom: top + goalH };
}

function scoreAirHockeyPoint(side) {
  if (airHockeyRoundLocked) return;
  airHockeyRoundLocked = true;
  airHockeyScores[side] += 1;
  updateAirHockeyScore(side);
  flashAirHockeySide(side, 'Tor!');
  window.TaurusAudio?.playKey?.('hub', 'air_hockey_goal');

  const hasWinner = airHockeyScores[side] >= AIR_HOCKEY_SCORE_TO_WIN;
  window.setTimeout(() => {
    if (!airHockeyActive) return;
    if (hasWinner) {
      resetAirHockeyMatch(side);
      return;
    }
    resetAirHockeyPucks();
    airHockeyRoundLocked = false;
  }, hasWinner ? 1600 : 900);
}

function resetAirHockeyMatch(winnerSide) {
  updateAirHockeyScore(winnerSide, true);
  flashAirHockeySide(winnerSide, `${airHockeySideLabel(winnerSide)} gewinnt`);
  window.setTimeout(() => {
    airHockeyScores = { left: 0, right: 0 };
    updateAirHockeyScore();
    resetAirHockeyPucks();
    airHockeyRoundLocked = false;
  }, 1700);
}

function resetAirHockeyPucks() {
  const { puck, left, right } = airHockeyActors;
  if (puck) {
    puck.x = arenaW / 2;
    puck.y = arenaH / 2;
    puck.vx = 0;
    puck.vy = 0;
  }
  if (left) {
    left.x = arenaW * 0.18;
    left.y = arenaH / 2;
    left.vx = 0;
    left.vy = 0;
    clampAirHockeyMallet(left);
  }
  if (right) {
    right.x = arenaW * 0.82;
    right.y = arenaH / 2;
    right.vx = 0;
    right.vy = 0;
    clampAirHockeyMallet(right);
  }
}

function updateAirHockeyScore(lastScoredSide = null, showWinner = false) {
  if (!airHockeyScoreEl) return;
  const message = showWinner
    ? `${airHockeySideLabel(lastScoredSide)} gewinnt`
    : 'Best of 3';
  airHockeyScoreEl.innerHTML = `
    <span class="air-hockey-score__side ${lastScoredSide === 'left' ? 'air-hockey-score__side--flash' : ''}">${airHockeyScores.left}</span>
    <span class="air-hockey-score__meta">${message}</span>
    <span class="air-hockey-score__side ${lastScoredSide === 'right' ? 'air-hockey-score__side--flash' : ''}">${airHockeyScores.right}</span>
  `;
}

function airHockeySideLabel(side) {
  return side === 'left' ? 'Rot' : 'Blau';
}

function flashAirHockeySide(side, label) {
  if (!airHockeyFieldEl) return;
  airHockeyFieldEl.classList.remove('air-hockey-field--win-left', 'air-hockey-field--win-right');
  airHockeyFieldEl.classList.add(side === 'left' ? 'air-hockey-field--win-left' : 'air-hockey-field--win-right');

  if (!airHockeyWinnerEl) {
    airHockeyWinnerEl = document.createElement('div');
    airHockeyWinnerEl.className = 'air-hockey-winner';
    airHockeyWinnerEl.setAttribute('aria-live', 'polite');
    document.body.appendChild(airHockeyWinnerEl);
  }
  airHockeyWinnerEl.innerHTML = `
    <span class="air-hockey-winner__text air-hockey-winner__text--left">${label}</span>
    <span class="air-hockey-winner__text air-hockey-winner__text--right">${label}</span>
  `;
  airHockeyWinnerEl.className = `air-hockey-winner air-hockey-winner--${side} air-hockey-winner--show`;

  window.setTimeout(() => {
    airHockeyFieldEl?.classList.remove('air-hockey-field--win-left', 'air-hockey-field--win-right');
    airHockeyWinnerEl?.classList.remove('air-hockey-winner--show');
  }, 1050);
}

function showAirHockeyExitConfirm() {
  if (airHockeyConfirmEl) return;
  airHockeyConfirmEl = document.createElement('div');
  airHockeyConfirmEl.className = 'air-hockey-confirm';
  airHockeyConfirmEl.innerHTML = `
    <div class="air-hockey-confirm__panel" role="dialog" aria-modal="true" aria-label="Air Hockey beenden">
      <p>Air Hockey beenden?</p>
      <div class="air-hockey-confirm__actions">
        <button class="air-hockey-confirm__btn" type="button" data-action="cancel">Weiter</button>
        <button class="air-hockey-confirm__btn air-hockey-confirm__btn--primary" type="button" data-action="exit">Beenden</button>
      </div>
    </div>
  `;
  airHockeyConfirmEl.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    const btn = e.target.closest('button[data-action]');
    if (!btn) {
      if (e.target === airHockeyConfirmEl) closeAirHockeyExitConfirm();
      return;
    }
    playUiClick();
    if (btn.dataset.action === 'exit') exitAirHockeyMode();
    else closeAirHockeyExitConfirm();
  });
  document.body.appendChild(airHockeyConfirmEl);
}

function closeAirHockeyExitConfirm() {
  airHockeyConfirmEl?.remove();
  airHockeyConfirmEl = null;
}

function exitAirHockeyMode() {
  closeAirHockeyExitConfirm();
  airHockeyActive = false;
  airHockeyTransitioning = false;
  document.body.classList.remove('air-hockey-mode', 'air-hockey-transition');
  stopAirHockeyMusic();
  syncHubBackgroundMusic();
  removeAirHockeyField();
  airHockeyActors = { puck: null, left: null, right: null };

  bubbles.forEach((bubble) => {
    bubble.airHockeyRole = null;
    bubble.r = BUBBLE_RADIUS;
    bubble.hoverX = Math.cos(bubble.hoverPhase) * HOVER_AMPLITUDE;
    bubble.hoverY = Math.sin(bubble.hoverPhase) * HOVER_AMPLITUDE;
    bubble.el.classList.remove('bubble--air-hidden', 'bubble--air-puck', 'bubble--air-mallet', 'bubble--air-mallet-left', 'bubble--air-mallet-right');
    bubble.el.style.width = `${bubble.r * 2}px`;
    bubble.el.style.height = `${bubble.r * 2}px`;
    bubble.x = clamp(bubble.x, bubble.r + SAFE_PADDING, arenaW - bubble.r - SAFE_PADDING);
    bubble.y = clamp(bubble.y, bubble.r + SAFE_PADDING, arenaH - bubble.r - SAFE_PADDING);
    bubble.vx *= 0.45;
    bubble.vy *= 0.45;
  });
}

function startAirHockeyMusic() {
  if (audioMuted) return;
  const src = window.TaurusAudio?.resolveAudioFile?.('hub', 'air_hockey_music');
  if (!src) return;
  if (!airHockeyMusicAudio || airHockeyMusicSrc !== src) {
    if (airHockeyMusicAudio) airHockeyMusicAudio.pause();
    airHockeyMusicAudio = new Audio(src);
    airHockeyMusicAudio.loop = true;
    airHockeyMusicAudio.volume = 0.64;
    airHockeyMusicSrc = src;
  }
  airHockeyMusicAudio.play().catch(() => {});
}

function stopAirHockeyMusic() {
  if (!airHockeyMusicAudio) return;
  airHockeyMusicAudio.pause();
  airHockeyMusicAudio.currentTime = 0;
}

function maybePlayAirHockeyPuckSound(impactSpeed = 0) {
  if (audioMuted || impactSpeed < 2.8) return;
  const src = window.TaurusAudio?.resolveAudioFile?.('hub', 'air_hockey_puck');
  if (!src) return;
  const now = performance.now();
  if (now - lastAirHockeyPuckSound < AIR_HOCKEY_PUCK_SOUND_THROTTLE_MS) return;

  if (!airHockeyPuckAudio || airHockeyPuckAudioSrc !== src) {
    airHockeyPuckAudio = new Audio(src);
    airHockeyPuckAudio.loop = false;
    airHockeyPuckAudioSrc = src;
  }

  airHockeyPuckAudio.pause();
  airHockeyPuckAudio.currentTime = 0;
  airHockeyPuckAudio.volume = Math.min(0.9, 0.24 + impactSpeed / 38);
  lastAirHockeyPuckSound = now;
  airHockeyPuckAudio.play().catch(() => {});
}

/* ═══════════════════════════════════════════════════════════════════════════
   DETAIL POPUP
═══════════════════════════════════════════════════════════════════════════ */

function updateDetailPlayerUI() {
  const display  = document.getElementById('detailPlayersDisplay');
  const selector = document.getElementById('detailPlayersSelector');
  const app = APPS.find((item) => item.id === currentDetailAppId);
  const label = app?.playerLabel || 'Spieler';
  const allowed = Array.isArray(app?.allowedPlayers) ? app.allowedPlayers : [2, 3, 4];
  if (display) display.textContent = `${playerCount} ${label}`;
  if (selector) {
    selector.querySelectorAll('.player-btn').forEach((btn) => {
      const n = parseInt(btn.dataset.count, 10);
      btn.hidden = !allowed.includes(n);
      btn.classList.toggle('player-btn--active', n === playerCount);
    });
  }
}

function getAppInfo(app) {
  const info = window.TAURUS_APP_INFO_CONFIG?.apps?.[app.id] || {};
  return {
    desc: typeof info.desc === 'string' && info.desc.trim() ? info.desc : app.desc,
    tips: Array.isArray(info.tips) ? info.tips.filter((tip) => typeof tip === 'string' && tip.trim()) : [],
  };
}

function showInfo() {
  playUiClick();
  infoOverlay?.removeAttribute('hidden');
}

function hideInfo() {
  infoOverlay?.setAttribute('hidden', '');
}

function bindInfo() {
  if (!infoBtn || !infoOverlay) return;

  infoBtn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    showInfo();
  });

  infoClose?.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    playUiClick();
    hideInfo();
  });

  infoOverlay.addEventListener('pointerdown', (e) => {
    if (e.target === infoOverlay) hideInfo();
  });
}

function renderDetailTips(tips) {
  if (!detailTips) return;
  detailTips.innerHTML = '';
  if (!tips.length) {
    detailTips.hidden = true;
    return;
  }

  const title = document.createElement('div');
  title.className = 'detail-card__tips-title';
  title.textContent = 'Tipps';
  detailTips.appendChild(title);

  const list = document.createElement('ul');
  list.className = 'detail-card__tips-list';
  tips.forEach((tip) => {
    const item = document.createElement('li');
    item.textContent = tip;
    list.appendChild(item);
  });
  detailTips.appendChild(list);
  detailTips.hidden = false;
}

function showDetail(app) {
  playUiClick();
  const info = getAppInfo(app);
  const allowedPlayers = Array.isArray(app.allowedPlayers) ? app.allowedPlayers : [2, 3, 4];
  if (!allowedPlayers.includes(playerCount)) {
    playerCount = allowedPlayers.includes(4) ? 4 : allowedPlayers[0];
    saveSettings();
  }
  currentDetailAppId = app.id;
  detailIcon.textContent   = app.icon;
  detailName.textContent   = app.name;
  detailDesc.textContent   = info.desc;
  detailLaunch.href        = app.href;
  detailLaunch.textContent = app.launchLabel || '▶ Jetzt spielen';
  renderDetailTips(info.tips);
  if (detailSpeak) detailSpeak.hidden = !detailVoiceEnabled;
  updateDetailPlayerUI();

  // Collapse player selector on open
  const selector = document.getElementById('detailPlayersSelector');
  if (selector) selector.setAttribute('hidden', '');

  detailOverlay.removeAttribute('hidden');
}

function hideDetail() {
  currentDetailAppId = null;
  detailOverlay.setAttribute('hidden', '');
}

function bindDetail() {
  detailClose.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    playUiClick();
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
      playUiClick();
      const hidden = selector.hasAttribute('hidden');
      if (hidden) selector.removeAttribute('hidden');
      else        selector.setAttribute('hidden', '');
    });

    selector.querySelectorAll('.player-btn').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        playUiClick();
        playerCount = parseInt(btn.dataset.count, 10);
        saveSettings();
        updateDetailPlayerUI();
        selector.setAttribute('hidden', '');
      });
    });
  }

  if (detailSpeak) {
    detailSpeak.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      playUiClick();
      if (!currentDetailAppId) return;
      window.TaurusAudio?.playKey(currentDetailAppId, 'detail_voice', { requiresModerationEnabled: true });
    });
  }

  if (detailLaunch) {
    detailLaunch.addEventListener('click', (e) => {
      e.preventDefault();
      if (!currentDetailAppId) return;
      runLaunchTransition(detailLaunch.href);
    });
  }
}

function runLaunchTransition(targetHref) {
  const overlay = document.createElement('div');
  overlay.style.cssText = `
    position: fixed; inset: 0; z-index: 400; background: var(--bg); opacity: 0;
    transition: opacity ${LAUNCH_FADE_DURATION_MS}ms ease;
  `;
  document.body.appendChild(overlay);
  window.TaurusAudio?.playKey('hub', 'start_button');
  fadeHubMusicTo(0, LAUNCH_FADE_DURATION_MS);
  requestAnimationFrame(() => {
    overlay.style.opacity = '1';
  });
  const url = new URL(targetHref, window.location.href);
  url.searchParams.set('taurus_launch', '1');
  setTimeout(() => {
    window.location.href = url.toString();
  }, LAUNCH_FADE_DURATION_MS);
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

function syncHubBackgroundMusic() {
  const src = resolveHubMusicSrc();
  if (!src || audioMuted) {
    if (hubMusicAudio) {
      hubMusicAudio.pause();
      hubMusicAudio = null;
      currentHubMusicSrc = null;
    }
    return;
  }

  if (!hubMusicAudio || currentHubMusicSrc !== src) {
    if (hubMusicAudio) hubMusicAudio.pause();
    hubMusicAudio = new Audio(src);
    hubMusicAudio.loop = true;
    hubMusicAudio.volume = HUB_MUSIC_VOLUME;
    currentHubMusicSrc = src;
  }

  if (hubMusicStarted) {
    hubMusicAudio.play().catch(() => {});
  }
}

function getHubMusicOptions() {
  const cfg = window.TAURUS_AUDIO_CONFIG?.apps?.hub || {};
  const tracks = Array.isArray(cfg.background_music_tracks) ? cfg.background_music_tracks : [];
  return [
    { id: 'none', title: 'Keine Musik', src: null },
    ...tracks.map((track) => ({
      id: track.id,
      title: track.title || track.id,
      src: typeof track.file === 'string' ? window.TaurusAudio?.resolveAudioFile?.('hub', track.file) : null,
    })),
  ];
}

function getSelectedHubMusicOption() {
  const options = getHubMusicOptions();
  return options.find((option) => option.id === hubMusicTrackId) || options[0];
}

function resolveHubMusicSrc() {
  return getSelectedHubMusicOption()?.src || null;
}

function stepHubMusic(direction) {
  const options = getHubMusicOptions();
  const currentIndex = Math.max(0, options.findIndex((option) => option.id === hubMusicTrackId));
  const nextIndex = (currentIndex + direction + options.length) % options.length;
  hubMusicTrackId = options[nextIndex].id;
  saveSettings();
  updateHubMusicUI();
  hubMusicStarted = true;
  syncHubBackgroundMusic();
}

function bindGlobalAudioStart() {
  const start = () => {
    hubMusicStarted = true;
    syncHubBackgroundMusic();
    window.removeEventListener('pointerdown', start);
  };
  window.addEventListener('pointerdown', start, { once: true });
  hubMusicStarted = true;
  syncHubBackgroundMusic();
}

function resumeHubMusicIfVisible() {
  if (document.hidden) return;
  hubMusicStarted = true;
  syncHubBackgroundMusic();
}

function bindHubMusicResume() {
  window.addEventListener('pageshow', resumeHubMusicIfVisible);
  window.addEventListener('focus', resumeHubMusicIfVisible);
  document.addEventListener('visibilitychange', resumeHubMusicIfVisible);
}

function fadeHubMusicTo(targetVolume, durationMs = 3000) {
  if (!hubMusicAudio) return;
  const from = hubMusicAudio.volume;
  const to = Math.max(0, Math.min(1, targetVolume));
  const start = performance.now();

  const step = () => {
    const elapsed = performance.now() - start;
    const t = Math.min(1, elapsed / durationMs);
    hubMusicAudio.volume = from + (to - from) * t;
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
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

  const edgeStored = localStorage.getItem(EDGE_LIGHT_KEY);
  edgeLightEnabled = edgeStored === null ? true : edgeStored !== '0';
  const airHockeyStored = localStorage.getItem(AIR_HOCKEY_ENABLED_KEY);
  airHockeyEnabled = airHockeyStored === null ? true : airHockeyStored !== '0';
  detailVoiceEnabled = localStorage.getItem(DETAIL_VOICE_KEY) === '1';
  const legacyHubMusicEnabled = localStorage.getItem(HUB_MUSIC_ENABLED_KEY);
  const storedHubMusicTrack = localStorage.getItem(HUB_MUSIC_TRACK_KEY);
  hubMusicTrackId = legacyHubMusicEnabled === '0' ? 'none' : (storedHubMusicTrack || DEFAULT_HUB_MUSIC_TRACK_ID);

  gameMusicEnabled = window.TaurusRuntime?.isGameMusicEnabled?.() ?? (localStorage.getItem('taurus_game_music_enabled') !== '0');
}

function saveSettings() {
  if (window.TaurusRuntime?.setPlayerCount) window.TaurusRuntime.setPlayerCount(playerCount);
  else localStorage.setItem('taurus_players', String(playerCount));

  if (window.TaurusRuntime?.setMuted) window.TaurusRuntime.setMuted(audioMuted);
  else localStorage.setItem('taurus_audio_muted', audioMuted ? '1' : '0');

  localStorage.setItem(EDGE_LIGHT_KEY, edgeLightEnabled ? '1' : '0');
  localStorage.setItem(AIR_HOCKEY_ENABLED_KEY, airHockeyEnabled ? '1' : '0');
  localStorage.setItem(DETAIL_VOICE_KEY, detailVoiceEnabled ? '1' : '0');
  localStorage.removeItem(HUB_MUSIC_ENABLED_KEY);
  localStorage.setItem(HUB_MUSIC_TRACK_KEY, hubMusicTrackId);
  if (window.TaurusRuntime?.setGameMusicEnabled) window.TaurusRuntime.setGameMusicEnabled(gameMusicEnabled);
  else localStorage.setItem('taurus_game_music_enabled', gameMusicEnabled ? '1' : '0');
}

function updateAudioUI() {
  if (!audioToggle || !audioToggleState) return;
  const enabled = !audioMuted;
  audioToggle.setAttribute('aria-pressed', enabled ? 'true' : 'false');
  audioToggle.setAttribute('aria-label', enabled ? 'Systemklänge deaktivieren' : 'Systemklänge aktivieren');
  audioToggleState.textContent = enabled ? 'Ein' : 'Aus';
}

function updateEdgeLightUI() {
  if (!edgeLightToggle || !edgeLightToggleState) return;
  edgeLightToggle.setAttribute('aria-pressed', edgeLightEnabled ? 'true' : 'false');
  edgeLightToggle.setAttribute('aria-label', edgeLightEnabled ? 'Randlicht deaktivieren' : 'Randlicht aktivieren');
  edgeLightToggleState.textContent = edgeLightEnabled ? 'Ein' : 'Aus';
}

function updateAirHockeyUI() {
  if (!airHockeyToggle || !airHockeyToggleState) return;
  airHockeyToggle.setAttribute('aria-pressed', airHockeyEnabled ? 'true' : 'false');
  airHockeyToggle.setAttribute('aria-label', airHockeyEnabled ? 'Airhockey-Easter-Egg deaktivieren' : 'Airhockey-Easter-Egg aktivieren');
  airHockeyToggleState.textContent = airHockeyEnabled ? 'Ein' : 'Aus';
}

function updateHubMusicUI() {
  const option = getSelectedHubMusicOption();
  if (hubMusicTrackRow) hubMusicTrackRow.hidden = false;
  if (hubMusicTrackLabel) hubMusicTrackLabel.textContent = option.title;
}

function updateGameMusicUI() {
  if (!gameMusicToggle || !gameMusicToggleState) return;
  gameMusicToggle.setAttribute('aria-pressed', gameMusicEnabled ? 'true' : 'false');
  gameMusicToggle.setAttribute('aria-label', gameMusicEnabled ? 'Spiel-Hintergrundmusik deaktivieren' : 'Spiel-Hintergrundmusik aktivieren');
  gameMusicToggleState.textContent = gameMusicEnabled ? 'Ein' : 'Aus';
}

function applyEdgeLight() {
  document.body.classList.toggle('edge-light-disabled', !edgeLightEnabled);
}

function showAdminView() {
  settingsAdminOpen = false;
  toggleSettingsView('pin');
  resetAdminInput();
}

function showSettingsMain() {
  settingsAdminOpen = false;
  toggleSettingsView('main');
}

function toggleSettingsView(view) {
  const showMain = view === 'main';
  const showAdminSection = view === 'admin' || view === 'pin' || view === 'apps';
  const showPin = view === 'pin';
  const showApps = view === 'apps';

  // Haupt-Ebene (Main)
  if (settingsMain) settingsMain.toggleAttribute('hidden', !showMain);
  if (settingsTitle) settingsTitle.toggleAttribute('hidden', !showMain);
  if (settingsClose) settingsClose.toggleAttribute('hidden', !showMain);

  // Admin-Ebene
  if (settingsAdmin) settingsAdmin.toggleAttribute('hidden', !showAdminSection);

  // PIN-Ebene
  if (adminPinScreen) adminPinScreen.toggleAttribute('hidden', !showPin);
  if (adminAppsScreen) adminAppsScreen.toggleAttribute('hidden', !showApps);

  // Admin-spezifische Inhalte
  if (adminSubtitle) {
    adminSubtitle.textContent = showApps
      ? 'Spiele verwalten'
      : showPin
      ? 'PIN eingeben'
      : '';
  }
}

function closeSettings() {
  settingsOverlay.setAttribute('hidden', '');
  showSettingsMain();
}

function resetAdminInput() {
  adminPinInput = '';
  if (pinDots) {
    pinDots.querySelectorAll('.pin-dot').forEach((dot) => {
      dot.classList.remove('pin-dot--filled');
    });
  }
}

function renderAdminApps() {
  if (!adminApps) return;
  adminApps.innerHTML = APPS.map((app) => {
    const visible = isAppVisible(app);
    return `
      <div class="admin-app-row">
        <span class="admin-app-row__label">${app.icon} ${app.name}</span>
        <button class="settings-switch admin-app-toggle" type="button" data-app-id="${app.id}" aria-pressed="${visible ? 'true' : 'false'}" aria-label="${app.name} ${visible ? 'verstecken' : 'anzeigen'}">
          <span class="settings-switch__track" aria-hidden="true">
            <span class="settings-switch__thumb"></span>
          </span>
          <span class="settings-switch__state">${visible ? 'Ein' : 'Aus'}</span>
        </button>
      </div>
    `;
  }).join('');

  adminApps.querySelectorAll('.admin-app-toggle').forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      playUiClick();
      const appId = btn.dataset.appId;
      const app = APPS.find((a) => a.id === appId);
      if (!app) return;
      setAppVisible(appId, !isAppVisible(app));
      renderAdminApps();
      rebuildBubbles();
    });
  });
}

function handlePinKey(key) {
  if (settingsAdminOpen) return;
  if (key === 'clear') adminPinInput = '';
  else if (key === 'back') adminPinInput = adminPinInput.slice(0, -1);
  else if (/^\d$/.test(key) && adminPinInput.length < 4) adminPinInput += key;

  if (pinDots) {
    pinDots.querySelectorAll('.pin-dot').forEach((dot, idx) => {
      dot.classList.toggle('pin-dot--filled', idx < adminPinInput.length);
    });
  }

  if (adminPinInput.length === 4) {
    if (adminPinInput === ADMIN_PIN) {
      settingsAdminOpen = true;
      renderAdminApps();
      toggleSettingsView('apps');
    } else {
      adminPinInput = '';
      if (adminSubtitle) adminSubtitle.textContent = 'Falscher PIN – erneut eingeben';
      if (pinDots) {
        pinDots.querySelectorAll('.pin-dot').forEach((dot) => dot.classList.remove('pin-dot--filled'));
      }
    }
  }
}

function bindSettings() {
  settingsBtn.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    playUiClick();
    showSettingsMain();
    updateAudioUI();
    updateHubMusicUI();
    updateEdgeLightUI();
    updateAirHockeyUI();
    updateGameMusicUI();
    settingsOverlay.removeAttribute('hidden');
  });

  settingsClose.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    playUiClick();
    closeSettings();
  });

  if (settingsCloseX) {
    settingsCloseX.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      playUiClick();
      closeSettings();
    });
  }

  settingsOverlay.addEventListener('pointerdown', (e) => {
    if (e.target === settingsOverlay) closeSettings();
  });

  if (audioToggle) {
    updateAudioUI();
    audioToggle.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      audioMuted = !audioMuted;
      saveSettings();
      playUiClick();
      updateAudioUI();
      syncHubBackgroundMusic();
    });
  }

  if (edgeLightToggle) {
    updateEdgeLightUI();
    edgeLightToggle.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      edgeLightEnabled = !edgeLightEnabled;
      saveSettings();
      playUiClick();
      updateEdgeLightUI();
      applyEdgeLight();
    });
  }

  if (airHockeyToggle) {
    updateAirHockeyUI();
    airHockeyToggle.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      airHockeyEnabled = !airHockeyEnabled;
      if (!airHockeyEnabled) {
        recentBubbleThrows = [];
        recentBubbleImpacts = [];
      }
      saveSettings();
      playUiClick();
      updateAirHockeyUI();
    });
  }

  updateHubMusicUI();

  if (hubMusicPrev) {
    hubMusicPrev.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      playUiClick();
      stepHubMusic(-1);
    });
  }

  if (hubMusicNext) {
    hubMusicNext.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      playUiClick();
      stepHubMusic(1);
    });
  }

  if (gameMusicToggle) {
    updateGameMusicUI();
    gameMusicToggle.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      gameMusicEnabled = !gameMusicEnabled;
      saveSettings();
      playUiClick();
      updateGameMusicUI();
    });
  }

  if (adminOpenBtn && settingsAdmin) {
    adminOpenBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      playUiClick();
      showAdminView();
    });
  }

  if (adminBackBtn) {
    adminBackBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      playUiClick();
      if (settingsAdminOpen) {
        settingsAdminOpen = false;
        resetAdminInput();
        toggleSettingsView('pin');
      } else {
        showSettingsMain();
      }
    });
  }

  if (adminBackBtnApps) {
    adminBackBtnApps.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      playUiClick();
      settingsAdminOpen = false;
      resetAdminInput();
      toggleSettingsView('pin');
    });
  }

  if (pinPad) {
    pinPad.querySelectorAll('.pin-key').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        playUiClick();
        handlePinKey(btn.dataset.key);
      });
    });
  }
}

function playUiClick() {
  window.TaurusAudio?.playKey('hub', 'ui_click');
}

function maybePlayBubbleCollisionSound(impactSpeed = 0) {
  if (audioMuted || impactSpeed < BUBBLE_COLLISION_SOUND_MIN_SPEED) return;
  const src = window.TaurusAudio?.resolveAudioFile?.('hub', 'bubble_collision');
  if (!src) return;
  const now = performance.now();
  if (now - lastBubbleCollisionSound < BUBBLE_COLLISION_SOUND_THROTTLE_MS) return;

  if (!bubbleCollisionAudio || bubbleCollisionAudioSrc !== src) {
    bubbleCollisionAudio = new Audio(src);
    bubbleCollisionAudio.loop = false;
    bubbleCollisionAudioSrc = src;
  }

  bubbleCollisionAudio.pause();
  bubbleCollisionAudio.currentTime = 0;
  bubbleCollisionAudio.volume = Math.min(0.75, 0.28 + impactSpeed / 30);
  lastBubbleCollisionSound = now;
  bubbleCollisionAudio.play().catch(() => {});
}

/* ── Utility ─────────────────────────────────────────────────────────────── */
function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
