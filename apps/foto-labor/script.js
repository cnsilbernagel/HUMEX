/* ═══════════════════════════════════════════════════════════════════════════
   Foto-Labor – TAURUS / eyefactive AppSuite
   4-player camera-simulation game.

   Each zone has its own live camera viewfinder showing a selectable scene.
   Camera settings (aperture, shutter, ISO, focus) update the viewfinder in
   real-time: exposure, depth-of-field blur, ISO noise and camera-shake
   all react immediately, mimicking a camera's live display.
   Players can choose from 3 different scenes and capture a photo to receive
   an educational evaluation of their settings.
═══════════════════════════════════════════════════════════════════════════ */

'use strict';

const TOUCH_DEBOUNCE_MS = 700;

/* ── Scene catalogue ─────────────────────────────────────────────────────── */

const SCENES = [
  {
    id:         'nature',
    label:      '🌲 Natur',
    subject:    '🦌',
    motion:     '🦅',
    butterfly:  '🦋',
    foreground: ['🌸', '🌻', '🌸'],
    neon:       null,
  },
  {
    id:         'city',
    label:      '🏙️ Stadt',
    subject:    '🚕',
    motion:     '✈️',
    butterfly:  null,
    foreground: [],
    neon:       '📺 LIVE',
  },
  {
    id:         'beach',
    label:      '🏖️ Strand',
    subject:    '⛵',
    motion:     '🕊️',
    butterfly:  null,
    foreground: ['🐚', '🌊', '🐚'],
    neon:       null,
  },
];

/* ── Camera settings ─────────────────────────────────────────────────────── */

const SETTINGS = {
  aperture: [
    { label: 'f/1.8', value: 1.8   },
    { label: 'f/2.8', value: 2.8   },
    { label: 'f/4',   value: 4     },
    { label: 'f/8',   value: 8     },
    { label: 'f/11',  value: 11    },
    { label: 'f/16',  value: 16    },
  ],
  shutter: [
    { label: '1/2000', value: 1 / 2000 },
    { label: '1/500',  value: 1 / 500  },
    { label: '1/125',  value: 1 / 125  },
    { label: '1/60',   value: 1 / 60   },
    { label: '1/30',   value: 1 / 30   },
    { label: '1/8',    value: 1 / 8    },
    { label: '1s',     value: 1        },
  ],
  iso: [
    { label: 'ISO 100',  value: 100  },
    { label: 'ISO 400',  value: 400  },
    { label: 'ISO 1600', value: 1600 },
    { label: 'ISO 3200', value: 3200 },
  ],
  focus: [
    { label: 'Nah',   value: 'near' },
    { label: 'Mitte', value: 'mid'  },
    { label: 'Fern',  value: 'far'  },
  ],
};

const DEFAULTS = {
  aperture: 8,
  shutter:  1 / 125,
  iso:      100,
  focus:    'mid',
  scene:    'nature',
};

/*
  Target EV for the scene (golden-hour outdoor / twilight-city / sunset).
  EV_eff = log₂(N²/t) − log₂(ISO/100)   → EC = EV_eff − TARGET_EV
  Defaults: EV_eff = log₂(64/0.008) − 0 ≈ 13  → EC ≈ 0 ✓
*/
const TARGET_EV = 13;

/* ── Per-zone state ──────────────────────────────────────────────────────── */

const zoneState = {};
[1, 2, 3, 4].forEach((n) => { zoneState[n] = { ...DEFAULTS }; });
const ACTIVE_ZONES = (() => {
  const count = window.TaurusRuntime?.getPlayerCount?.();
  if (count === 2) return [1, 2];
  if (count === 3) return [1, 2, 3];
  return [1, 2, 3, 4];
})();

/* ── Multi-touch helper ──────────────────────────────────────────────────── */

function onTap(el, handler) {
  let pending = false;
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    pending = true;
    handler();
    setTimeout(() => { pending = false; }, TOUCH_DEBOUNCE_MS);
  });
  el.addEventListener('click', () => {
    if (pending) { pending = false; return; }
    handler();
  });
}

/* ── Scene HTML factory ──────────────────────────────────────────────────── */

/**
 * Build the inner HTML for a viewfinder scene.
 * @param {string} sceneId  – 'nature' | 'city' | 'beach'
 * @param {string} idSuffix – appended to each element id ('' for live, '-p' for photo snapshot)
 */
function buildSceneHTML(sceneId, idSuffix) {
  const s = SCENES.find((x) => x.id === sceneId) || SCENES[0];
  const fgHtml = s.foreground.map((e) => `<span>${e}</span>`).join('');
  return `
    <div class="vfs__sun"></div>
    <div class="vfs__clouds">
      <div class="vfs__cloud vfs__cloud--1"></div>
      <div class="vfs__cloud vfs__cloud--2"></div>
    </div>
    <div class="vfs__back"         id="vfs-back${idSuffix}"></div>
    <div class="vfs__city-lights"  id="vfs-lights${idSuffix}"></div>
    <div class="vfs__trees-left"   id="vfs-tl${idSuffix}"></div>
    <div class="vfs__trees-right"  id="vfs-tr${idSuffix}"></div>
    <div class="vfs__road"         id="vfs-road${idSuffix}"></div>
    <div class="vfs__sand"         id="vfs-sand${idSuffix}"></div>
    <div class="vfs__ground"       id="vfs-gnd${idSuffix}"></div>
    <div class="vfs__subject"      id="vfs-subj${idSuffix}">${s.subject}</div>
    <div class="vfs__motion"       id="vfs-mot${idSuffix}">${s.motion}</div>
    ${s.butterfly ? `<div class="vfs__butterfly" id="vfs-bfly${idSuffix}">${s.butterfly}</div>` : ''}
    <div class="vfs__foreground"   id="vfs-fg${idSuffix}">${fgHtml}</div>
    ${s.neon ? `<div class="vfs__neon">${s.neon}</div>` : ''}
  `;
}

/* ── Zone DOM builder ────────────────────────────────────────────────────── */

function buildZone(n) {
  const zone = document.getElementById(`zone-${n}`);
  if (!zone) return;

  /* ── SETTINGS VIEW ── */
  const settingsView = document.createElement('div');
  settingsView.className = 'zone__view zone__view--settings';
  settingsView.id = `view-settings-${n}`;

  settingsView.innerHTML = `
    <!-- Live viewfinder -->
    <div class="vf-wrap" id="vf-wrap-${n}">
      <div class="vf-scene vf-scene--nature" id="vf-scene-${n}">
        ${buildSceneHTML('nature', `-${n}`)}
      </div>
      <!-- Camera UI overlay -->
      <div class="vf-ui">
        <div class="vf-ui__live">● LIVE</div>
        <div class="vf-ui__grid"></div>
        <div class="vf-ui__brackets">
          <div class="vf-ui__bracket vf-ui__bracket--tl"></div>
          <div class="vf-ui__bracket vf-ui__bracket--tr"></div>
          <div class="vf-ui__bracket vf-ui__bracket--bl"></div>
          <div class="vf-ui__bracket vf-ui__bracket--br"></div>
        </div>
        <div class="vf-ui__exp-track">
          <div class="vf-ui__exp-zero"></div>
          <div class="vf-ui__exp-line" id="exp-line-${n}"></div>
        </div>
        <div class="vf-ui__focus-rect" id="focus-rect-${n}"></div>
        <div class="vf-ui__hud">
          <span id="hud-ap-${n}">f/8</span>
          <span id="hud-sh-${n}">1/125</span>
          <span id="hud-iso-${n}">ISO 100</span>
          <span class="vf-ui__hud-exp" id="hud-exp-${n}">±0 EV</span>
        </div>
      </div>
    </div>

    <!-- Controls -->
    <div class="zone__controls">
      <div class="zone__header">
        <span class="zone__num">${n}</span>
        <span class="zone__title">Spieler ${n}</span>
      </div>

      <!-- Scene selector -->
      <div class="scene-selector" id="scene-sel-${n}">
        ${SCENES.map((s) => `
          <button class="scene-btn${s.id === 'nature' ? ' scene-btn--active' : ''}"
                  data-scene="${s.id}" type="button">${s.label}</button>
        `).join('')}
      </div>

      <!-- Settings rows -->
      <div class="settings-rows">
        <div class="setting-row">
          <span class="sr__label">AP</span>
          <div class="chips" id="chips-ap-${n}"></div>
        </div>
        <div class="setting-row">
          <span class="sr__label">SZ</span>
          <div class="chips" id="chips-sh-${n}"></div>
        </div>
        <div class="setting-row">
          <span class="sr__label">ISO</span>
          <div class="chips" id="chips-iso-${n}"></div>
        </div>
        <div class="setting-row">
          <span class="sr__label">FOK</span>
          <div class="chips" id="chips-fok-${n}"></div>
        </div>
      </div>

      <button class="capture-btn" id="capture-${n}" type="button">
        📷 Auslösen
      </button>
    </div>
  `;

  /* ── PHOTO VIEW ── */
  const photoView = document.createElement('div');
  photoView.className = 'zone__view zone__view--photo zone__view--hidden';
  photoView.id = `view-photo-${n}`;

  photoView.innerHTML = `
    <div class="photo-frame" id="photo-frame-${n}"></div>
    <div class="photo-controls">
      <div class="photo-eval" id="photo-eval-${n}"></div>
      <button class="retake-btn" id="retake-${n}" type="button">
        🔄 Nochmal aufnehmen
      </button>
    </div>
  `;

  zone.appendChild(settingsView);
  zone.appendChild(photoView);

  /* Wire chip sets */
  buildChips(`chips-ap-${n}`,  'aperture', n);
  buildChips(`chips-sh-${n}`,  'shutter',  n);
  buildChips(`chips-iso-${n}`, 'iso',      n);
  buildChips(`chips-fok-${n}`, 'focus',    n);

  /* Wire scene selector */
  const sel = document.getElementById(`scene-sel-${n}`);
  sel.querySelectorAll('.scene-btn').forEach((btn) => {
    onTap(btn, () => {
      sel.querySelectorAll('.scene-btn').forEach((b) => b.classList.remove('scene-btn--active'));
      btn.classList.add('scene-btn--active');
      switchScene(n, btn.dataset.scene);
    });
  });

  /* Wire capture / retake */
  onTap(document.getElementById(`capture-${n}`), () => capturePhoto(n));
  onTap(document.getElementById(`retake-${n}`),  () => retakePhoto(n));

  /* Initial live preview */
  updateLivePreview(n);
}

/* ── Chip builder ────────────────────────────────────────────────────────── */

function buildChips(containerId, settingKey, zoneNum) {
  const container = document.getElementById(containerId);
  if (!container) return;

  SETTINGS[settingKey].forEach((opt) => {
    const btn = document.createElement('button');
    btn.className = 'chip';
    btn.textContent = opt.label;
    btn.dataset.value = String(opt.value);
    btn.type = 'button';

    if (String(opt.value) === String(DEFAULTS[settingKey])) {
      btn.classList.add('chip--selected');
    }

    onTap(btn, () => {
      container.querySelectorAll('.chip').forEach((c) => c.classList.remove('chip--selected'));
      btn.classList.add('chip--selected');
      zoneState[zoneNum][settingKey] = opt.value;
      updateLivePreview(zoneNum);
    });

    container.appendChild(btn);
  });
}

/* ── Scene switcher ──────────────────────────────────────────────────────── */

function switchScene(n, sceneId) {
  zoneState[n].scene = sceneId;
  const wrap = document.getElementById(`vf-wrap-${n}`);
  if (!wrap) return;

  /* Replace the scene div, keep the .vf-ui overlay intact */
  const oldScene = document.getElementById(`vf-scene-${n}`);
  if (oldScene) oldScene.remove();

  const newScene = document.createElement('div');
  newScene.className = `vf-scene vf-scene--${sceneId}`;
  newScene.id = `vf-scene-${n}`;
  newScene.innerHTML = buildSceneHTML(sceneId, `-${n}`);

  wrap.insertBefore(newScene, wrap.querySelector('.vf-ui'));
  updateLivePreview(n);
}

/* ── Exposure maths ──────────────────────────────────────────────────────── */

function calcEC(state) {
  const ev = Math.log2((state.aperture ** 2) / state.shutter) - Math.log2(state.iso / 100);
  return ev - TARGET_EV;
}

/* ── Live preview updater ────────────────────────────────────────────────── */

function updateLivePreview(n) {
  const state = zoneState[n];
  const ec    = calcEC(state);
  const wrap  = document.getElementById(`vf-wrap-${n}`);
  const scene = document.getElementById(`vf-scene-${n}`);
  if (!wrap || !scene) return;

  /* ── Exposure on whole scene ── */
  const brightness = Math.min(Math.max(2 ** (-ec * 0.85), 0.02), 8);
  const saturation = ec < -2 ? Math.max(0.1, 1 + (ec + 2) * 0.14) : 1;
  const contrast   = ec > 3  ? Math.max(0.55, 1 - (ec - 3) * 0.1)  : 1;
  scene.style.filter =
    `brightness(${brightness.toFixed(2)}) ` +
    `saturate(${saturation.toFixed(2)}) ` +
    `contrast(${contrast.toFixed(2)})`;

  /* ── ISO noise ── */
  const noiseLevel = state.iso >= 3200 ? 2 : state.iso >= 1600 ? 1 : 0;
  wrap.classList.toggle('vf-wrap--noisy-1', noiseLevel === 1);
  wrap.classList.toggle('vf-wrap--noisy-2', noiseLevel === 2);

  /* ── Slow-shutter effects ── */
  const isSlow  = state.shutter >= 1 / 30;
  const isShaky = state.shutter >= 1 / 8;
  wrap.classList.toggle('vf-wrap--motion', isSlow);
  wrap.classList.toggle('vf-wrap--shake',  isShaky);

  /* ── Depth of field ── */
  applyDOF(scene, state, `-${n}`);

  /* ── HUD update ── */
  const apLabel = SETTINGS.aperture.find((a) => a.value === state.aperture)?.label ?? `f/${state.aperture}`;
  const shLabel = SETTINGS.shutter.find((s) => s.value === state.shutter)?.label   ?? '—';
  const ecSign  = ec > 0.15 ? '+' : '';
  const ecColor = Math.abs(ec) <= 1.5 ? '#4ade80' : Math.abs(ec) <= 3 ? '#fbbf24' : '#f87171';

  setHUD(n, apLabel, shLabel, state.iso, `${ecSign}${ec.toFixed(1)} EV`, ecColor);

  /* ── Exposure meter position ── */
  const expLine = document.getElementById(`exp-line-${n}`);
  if (expLine) {
    const pos = 50 - Math.max(-5, Math.min(5, ec)) * 10;
    expLine.style.left       = `${pos}%`;
    expLine.style.background = ecColor;
  }

  /* ── Focus rectangle ── */
  const focusRect = document.getElementById(`focus-rect-${n}`);
  if (focusRect) {
    const fp = {
      near: { top: '58%', left: '32%', width: '36%', height: '26%' },
      mid:  { top: '36%', left: '30%', width: '40%', height: '34%' },
      far:  { top: '16%', left: '22%', width: '56%', height: '32%' },
    }[state.focus] || { top: '36%', left: '30%', width: '40%', height: '34%' };
    focusRect.style.top    = fp.top;
    focusRect.style.left   = fp.left;
    focusRect.style.width  = fp.width;
    focusRect.style.height = fp.height;
  }
}

/* Apply depth-of-field blur to individual scene elements */
function applyDOF(sceneEl, state, idSuffix) {
  const back    = sceneEl.querySelector(`#vfs-back${idSuffix}`);
  const treeL   = sceneEl.querySelector(`#vfs-tl${idSuffix}`);
  const treeR   = sceneEl.querySelector(`#vfs-tr${idSuffix}`);
  const subj    = sceneEl.querySelector(`#vfs-subj${idSuffix}`);
  const motion  = sceneEl.querySelector(`#vfs-mot${idSuffix}`);
  const fg      = sceneEl.querySelector(`#vfs-fg${idSuffix}`);

  /* Reset */
  [back, treeL, treeR, subj, motion, fg].forEach((el) => { if (el) el.style.filter = ''; });

  const isWide = state.aperture <= 2.8;
  const isMid  = state.aperture <= 5.6;

  if (isWide || isMid) {
    const blur = isWide ? 6 : 3;
    if (state.focus === 'mid') {
      if (back)  back.style.filter  = `blur(${blur}px)`;
      if (treeL) treeL.style.filter = `blur(${(blur * 0.6).toFixed(1)}px)`;
      if (treeR) treeR.style.filter = `blur(${(blur * 0.6).toFixed(1)}px)`;
      if (fg)    fg.style.filter    = `blur(${(blur * 1.5).toFixed(1)}px)`;
    } else if (state.focus === 'near') {
      if (subj)   subj.style.filter  = `blur(${(blur * 1.4).toFixed(1)}px)`;
      if (back)   back.style.filter  = `blur(${blur * 2}px)`;
      if (motion) motion.style.filter = `blur(${blur * 2}px)`;
    } else {
      /* far */
      if (subj) subj.style.filter = `blur(${blur}px)`;
      if (fg)   fg.style.filter   = `blur(${blur}px)`;
    }
  }

  /* Additional motion-subject blur for slow shutter */
  if (motion) {
    const motBlur =
      state.shutter >= 1      ? 14 :
      state.shutter >= 1 / 8  ? 8  :
      state.shutter >= 1 / 30 ? 3  : 0;
    if (motBlur > 0) {
      const existing = motion.style.filter;
      motion.style.filter = existing ? `${existing} blur(${motBlur}px)` : `blur(${motBlur}px)`;
    }
  }
}

function setHUD(n, ap, sh, iso, expStr, expColor) {
  const ap$  = document.getElementById(`hud-ap-${n}`);
  const sh$  = document.getElementById(`hud-sh-${n}`);
  const iso$ = document.getElementById(`hud-iso-${n}`);
  const exp$ = document.getElementById(`hud-exp-${n}`);
  if (ap$)  ap$.textContent  = ap;
  if (sh$)  sh$.textContent  = sh;
  if (iso$) iso$.textContent = `ISO ${iso}`;
  if (exp$) { exp$.textContent = expStr; exp$.style.color = expColor; }
}

/* ── Photo capture ───────────────────────────────────────────────────────── */

function capturePhoto(n) {
  window.TaurusAudio?.playKey('foto-labor', 'capture');
  const state = zoneState[n];
  const ec    = calcEC(state);
  const wrap  = document.getElementById(`vf-wrap-${n}`);

  /* 1. Shutter flash */
  if (wrap) {
    wrap.classList.remove('vf-wrap--flash');
    void wrap.offsetWidth; /* force reflow to restart animation */
    wrap.classList.add('vf-wrap--flash');
    setTimeout(() => wrap.classList.remove('vf-wrap--flash'), 500);
  }

  /* 2. Switch views after flash */
  setTimeout(() => {
    document.getElementById(`view-settings-${n}`).classList.add('zone__view--hidden');
    const photoView = document.getElementById(`view-photo-${n}`);
    photoView.classList.remove('zone__view--hidden');

    buildPhotoFrame(n, state, ec);
    renderEvaluation(n, state, ec);
  }, 220);
}

function buildPhotoFrame(n, state, ec) {
  const frame = document.getElementById(`photo-frame-${n}`);
  if (!frame) return;

  /* Build static snapshot with same scene */
  const snap = document.createElement('div');
  snap.className = `photo-scene vf-scene--${state.scene}`;
  snap.id = `photo-scene-${n}`;
  snap.innerHTML = buildSceneHTML(state.scene, `-${n}-p`);

  /* Apply frozen exposure filter */
  const brightness = Math.min(Math.max(2 ** (-ec * 0.85), 0.02), 8);
  const saturation = ec < -2 ? Math.max(0.1, 1 + (ec + 2) * 0.14) : 1;
  const contrast   = ec > 3  ? Math.max(0.55, 1 - (ec - 3) * 0.1)  : 1;
  snap.style.filter =
    `brightness(${brightness.toFixed(2)}) ` +
    `saturate(${saturation.toFixed(2)}) ` +
    `contrast(${contrast.toFixed(2)})`;

  /* Apply depth of field to frozen snapshot */
  /* (need to wait for DOM to be appended before querying children) */
  frame.innerHTML = '';
  frame.appendChild(snap);
  applyDOF(snap, state, `-${n}-p`);

  /* ISO noise */
  const noiseLevel = state.iso >= 3200 ? 2 : state.iso >= 1600 ? 1 : 0;
  if (noiseLevel === 1) snap.classList.add('photo-scene--noisy-1');
  if (noiseLevel === 2) snap.classList.add('photo-scene--noisy-2');

  /* Motion streak */
  if (state.shutter >= 1 / 30) {
    frame.classList.add('photo-frame--motion');
  } else {
    frame.classList.remove('photo-frame--motion');
  }

  /* Watermark with exposure data */
  const apLabel = SETTINGS.aperture.find((a) => a.value === state.aperture)?.label ?? `f/${state.aperture}`;
  const shLabel = SETTINGS.shutter.find((s) => s.value === state.shutter)?.label   ?? '—';
  const wm = document.createElement('div');
  wm.className = 'photo-watermark';
  wm.textContent = `${apLabel} · ${shLabel} · ISO ${state.iso}`;
  frame.appendChild(wm);
}

function retakePhoto(n) {
  window.TaurusAudio?.playKey('foto-labor', 'retake');
  document.getElementById(`view-photo-${n}`).classList.add('zone__view--hidden');
  document.getElementById(`view-settings-${n}`).classList.remove('zone__view--hidden');
  /* Clean up photo frame */
  const frame = document.getElementById(`photo-frame-${n}`);
  if (frame) { frame.innerHTML = ''; frame.classList.remove('photo-frame--motion'); }
}

/* ── Evaluation ──────────────────────────────────────────────────────────── */

function renderEvaluation(n, state, ec) {
  const evalEl = document.getElementById(`photo-eval-${n}`);
  if (!evalEl) return;

  const items = [
    evalExposure(ec),
    evalMotion(state.shutter),
    evalDOF(state.aperture, state.focus),
    evalNoise(state.iso),
  ];
  const goodCount = items.filter((i) => i.ok === 'good').length;
  const [ratingText, ratingClass] =
    goodCount >= 4 ? ['⭐⭐⭐ Perfektes Foto!',           'rating--great'] :
    goodCount >= 3 ? ['⭐⭐ Sehr gutes Foto!',             'rating--great'] :
    goodCount >= 2 ? ['⭐ Gutes Foto',                     'rating--ok']   :
    goodCount >= 1 ? ['📸 Verbesserungspotenzial',         'rating--poor'] :
                     ['📸 Probiere andere Einstellungen!', 'rating--poor'];

  evalEl.innerHTML = `
    <div class="photo-rating ${ratingClass}">${ratingText}</div>
    <div class="eval-items">
      ${items.map((item) => `
        <div class="eval-item eval-item--${item.ok}">
          <span class="eval-icon">${item.icon}</span>
          <span class="eval-text">${item.text}</span>
        </div>`).join('')}
    </div>
  `;
}

function evalExposure(ec) {
  if (ec < -5)    return { ok: 'bad',  icon: '💡', text: 'Massiv überbelichtet – Bild ausgebrannt' };
  if (ec < -3)    return { ok: 'bad',  icon: '💡', text: 'Stark überbelichtet – viel zu hell' };
  if (ec < -1.5)  return { ok: 'warn', icon: '💡', text: 'Leicht überbelichtet – etwas zu hell' };
  if (ec <=  1.5) return { ok: 'good', icon: '💡', text: 'Perfekte Belichtung ✓' };
  if (ec <=  3)   return { ok: 'warn', icon: '💡', text: 'Leicht unterbelichtet – zu dunkel' };
  if (ec <=  5)   return { ok: 'bad',  icon: '💡', text: 'Stark unterbelichtet – viel zu dunkel' };
  return            { ok: 'bad',  icon: '💡', text: 'Massiv unterbelichtet – fast schwarz' };
}

function evalMotion(s) {
  if (s <= 1 / 500) return { ok: 'good', icon: '⏱', text: 'Bewegung perfekt eingefroren ✓' };
  if (s <= 1 / 125) return { ok: 'good', icon: '⏱', text: 'Scharf – Bewegung gut eingefroren ✓' };
  if (s <= 1 / 60)  return { ok: 'good', icon: '⏱', text: 'Scharf bei normaler Bewegung ✓' };
  if (s <= 1 / 30)  return { ok: 'warn', icon: '⏱', text: 'Leichte Bewegungsunschärfe sichtbar' };
  return              { ok: 'bad',  icon: '⏱', text: 'Starke Verwacklung – Objekte erscheinen als Streifen' };
}

function evalDOF(aperture, focus) {
  const isWide = aperture <= 2.8;
  const isMid  = aperture <= 5.6;
  if (!isMid) return { ok: 'good', icon: '🎯', text: 'Hohe Tiefenschärfe – alles scharf ✓' };
  if (focus === 'mid') {
    const note = isWide ? 'Hauptmotiv scharf, Hintergrund sanft unscharf ✓'
                       : 'Selektive Schärfe – Motiv scharf ✓';
    return { ok: 'good', icon: '🎯', text: note };
  }
  if (focus === 'near') return { ok: 'warn', icon: '🎯', text: 'Vordergrund scharf, Motiv unscharf – Fokus auf Mitte?' };
  return { ok: 'warn', icon: '🎯', text: 'Hintergrund scharf, Motiv unscharf – Fokus auf Mitte?' };
}

function evalNoise(iso) {
  if (iso <= 400)  return { ok: 'good', icon: '📡', text: 'Kein Rauschen – sauberes Bild ✓' };
  if (iso <= 1600) return { ok: 'warn', icon: '📡', text: 'Leichtes Rauschen (erhöhtes ISO)' };
  return                  { ok: 'bad',  icon: '📡', text: 'Starkes Bildrauschen – ISO senken!' };
}

/* ── Init ────────────────────────────────────────────────────────────────── */

function init() {
  window.TaurusAudio?.playKey('foto-labor', 'intro');
  ACTIVE_ZONES.forEach(buildZone);
}

document.addEventListener('DOMContentLoaded', init);
