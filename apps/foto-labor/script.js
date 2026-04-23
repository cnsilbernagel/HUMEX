/* ═══════════════════════════════════════════════════════════════════════════
   Foto-Labor – TAURUS / eyefactive AppSuite
   4-player simultaneous camera-simulation game for the TAURUS touch table.

   Each of the 4 players controls an independent virtual camera in the same
   shared scene.  They adjust aperture, shutter speed, ISO and focus, then
   trigger a "photo".  The captured image is rendered with CSS filters that
   reflect the exposure maths, depth of field and motion blur – together with
   a plain-language evaluation so players understand what each setting does.

   Layout:
     Zone 1 (bottom-right, 0°)  → Spieler 1
     Zone 2 (bottom-left,  0°)  → Spieler 2
     Zone 3 (top-right,  180°)  → Spieler 3
     Zone 4 (top-left,   180°)  → Spieler 4

   Multi-touch:
     All interactive elements use an onTap() helper that fires immediately on
     pointerdown (every simultaneous touch point) and suppresses the synthetic
     click event that follows, so four players can tap at the same instant
     without any one touch blocking another.
═══════════════════════════════════════════════════════════════════════════ */

'use strict';

/* Milliseconds to suppress the synthetic click that follows a pointerdown
   touch event, preventing double-firing on multi-touch screens. */
const TOUCH_DEBOUNCE_MS = 700;

/* ── Settings catalogue ──────────────────────────────────────────────────── */

const SETTINGS = {
  aperture: [
    { label: 'f/1.8', value: 1.8  },
    { label: 'f/2.8', value: 2.8  },
    { label: 'f/4',   value: 4    },
    { label: 'f/8',   value: 8    },
    { label: 'f/11',  value: 11   },
    { label: 'f/16',  value: 16   },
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
    { label: '🌸 Nah',   value: 'near' },
    { label: '🦌 Mitte', value: 'mid'  },
    { label: '⛰️ Fern',  value: 'far'  },
  ],
};

/* Default settings → f/8, 1/125 s, ISO 100, Mitte ≈ target EV → well-exposed */
const DEFAULTS = {
  aperture: 8,
  shutter:  1 / 125,
  iso:      100,
  focus:    'mid',
};

/*
  Exposure Value target for the scene.
  EV = log₂(N² / t)  where N = f-number, t = shutter time in seconds.
  With ISO correction: EV_eff = log₂(N²/t) − log₂(ISO/100)
  The scene requires EV_eff ≈ 13 (golden-hour outdoor light).

  Default settings: EV_eff = log₂(64/0.008) − log₂(1) = log₂(8000) ≈ 13 ✓
*/
const TARGET_EV = 13;

/* ── Per-zone application state ──────────────────────────────────────────── */

const zoneState = {};
[1, 2, 3, 4].forEach((n) => {
  zoneState[n] = { ...DEFAULTS };
});

/* ── Multi-touch helper ──────────────────────────────────────────────────── */

/**
 * Attach a tap handler to an element that fires immediately on touch
 * (pointerdown) for every simultaneous finger, and falls back to the
 * standard click event for mouse / keyboard use.
 *
 * A per-element flag prevents the synthetic click that follows a touch
 * from firing the callback a second time.
 *
 * @param {HTMLElement} el
 * @param {Function}    handler
 */
function onTap(el, handler) {
  let pending = false;

  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    pending = true;
    handler();
    /* Auto-clear in case the click event never fires (e.g. drag started) */
    setTimeout(() => { pending = false; }, TOUCH_DEBOUNCE_MS);
  });

  el.addEventListener('click', () => {
    if (pending) { pending = false; return; }
    handler();
  });
}

/* ── Zone DOM builder ────────────────────────────────────────────────────── */

function buildZone(n) {
  const zone = document.getElementById(`zone-${n}`);
  if (!zone) return;

  /* ── Settings view ── */
  const settingsView = document.createElement('div');
  settingsView.className = 'zone__view zone__view--settings';
  settingsView.id = `view-settings-${n}`;

  settingsView.innerHTML = `
    <div class="zone__header">
      <span class="zone__num">${n}</span>
      <div>
        <h2 class="zone__title">Spieler ${n}</h2>
        <p class="zone__hint">Kameraeinstellungen wählen</p>
      </div>
    </div>
    <div class="zone__content" id="content-${n}">
      <div class="setting-group">
        <h3 class="sg__label">🔆 Blende (Tiefenschärfe &amp; Helligkeit)</h3>
        <div class="chips" id="chips-aperture-${n}"></div>
      </div>
      <div class="setting-group">
        <h3 class="sg__label">⏱ Verschlusszeit (Bewegung &amp; Helligkeit)</h3>
        <div class="chips" id="chips-shutter-${n}"></div>
      </div>
      <div class="setting-group">
        <h3 class="sg__label">📡 ISO (Empfindlichkeit &amp; Rauschen)</h3>
        <div class="chips" id="chips-iso-${n}"></div>
      </div>
      <div class="setting-group">
        <h3 class="sg__label">🎯 Fokus</h3>
        <div class="chips" id="chips-focus-${n}"></div>
      </div>
    </div>
    <button class="capture-btn" id="capture-${n}" type="button">
      📷 Auslösen
    </button>
  `;

  /* ── Photo view ── */
  const photoView = document.createElement('div');
  photoView.className = 'zone__view zone__view--photo zone__view--hidden';
  photoView.id = `view-photo-${n}`;

  photoView.innerHTML = `
    <div class="photo-frame" id="photo-frame-${n}">
      <div class="mini-scene" id="mini-scene-${n}">
        <div class="ms-mountains" id="ms-mountains-${n}"></div>
        <div class="ms-trees-left"  id="ms-trees-l-${n}"></div>
        <div class="ms-trees-right" id="ms-trees-r-${n}"></div>
        <div class="ms-ground"></div>
        <div class="ms-deer" id="ms-deer-${n}">🦌</div>
        <div class="ms-bird" id="ms-bird-${n}">🦅</div>
        <div class="ms-flowers">🌸🌻</div>
      </div>
    </div>
    <div class="photo-eval" id="photo-eval-${n}"></div>
    <button class="retake-btn" id="retake-${n}" type="button">
      📷 Nochmal aufnehmen
    </button>
  `;

  zone.appendChild(settingsView);
  zone.appendChild(photoView);

  /* Build chip sets */
  buildChips(`chips-aperture-${n}`, 'aperture', n);
  buildChips(`chips-shutter-${n}`,  'shutter',  n);
  buildChips(`chips-iso-${n}`,      'iso',      n);
  buildChips(`chips-focus-${n}`,    'focus',    n);

  /* Wire buttons */
  onTap(document.getElementById(`capture-${n}`), () => capturePhoto(n));
  onTap(document.getElementById(`retake-${n}`),  () => retakePhoto(n));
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

    /* Pre-select default */
    if (String(opt.value) === String(DEFAULTS[settingKey])) {
      btn.classList.add('chip--selected');
    }

    onTap(btn, () => {
      /* Deselect all siblings, then select this chip */
      container.querySelectorAll('.chip').forEach((c) => c.classList.remove('chip--selected'));
      btn.classList.add('chip--selected');
      zoneState[zoneNum][settingKey] = opt.value;
      updateFocusRing(zoneNum);
    });

    container.appendChild(btn);
  });
}

/* ── Focus ring on the main scene ────────────────────────────────────────── */

/**
 * Show a translucent rectangle on the live scene indicating where
 * the selected player's focus point sits, and its depth-of-field reach.
 * (Cosmetic only – shows that the player interacted.)
 */
function updateFocusRing(zoneNum) {
  const ring = document.getElementById('focusRing');
  if (!ring) return;

  const focus = zoneState[zoneNum].focus;

  /* Focus positions relative to the scene (%) */
  const positions = {
    near: { top: '62%', left: '40%', width: '22%', height: '20%' },
    mid:  { top: '42%', left: '38%', width: '26%', height: '26%' },
    far:  { top: '20%', left: '30%', width: '42%', height: '28%' },
  };

  const pos = positions[focus] || positions.mid;
  ring.style.top    = pos.top;
  ring.style.left   = pos.left;
  ring.style.width  = pos.width;
  ring.style.height = pos.height;
  ring.classList.add('scene__focus-ring--active');

  /* Fade out the ring after 2 s */
  clearTimeout(ring._fadeTimer);
  ring._fadeTimer = setTimeout(() => ring.classList.remove('scene__focus-ring--active'), 2000);
}

/* ── Exposure maths ──────────────────────────────────────────────────────── */

/**
 * Calculate the exposure compensation (EC) for the given zone state.
 *
 * EC < 0 → overexposed (too much light)
 * EC > 0 → underexposed (too little light)
 * EC ≈ 0 → correct exposure
 *
 * Formula:  EV_eff = log₂(N²/t) − log₂(ISO/100)
 *           EC     = EV_eff − TARGET_EV
 */
function calcEC(state) {
  const ev = Math.log2((state.aperture ** 2) / state.shutter) - Math.log2(state.iso / 100);
  return ev - TARGET_EV;
}

/* ── Photo capture & retake ──────────────────────────────────────────────── */

function capturePhoto(n) {
  const state = zoneState[n];
  const ec    = calcEC(state);

  /* Switch to photo view */
  document.getElementById(`view-settings-${n}`).classList.add('zone__view--hidden');
  document.getElementById(`view-photo-${n}`).classList.remove('zone__view--hidden');

  applyPhotoEffects(n, state, ec);
  renderEvaluation(n, state, ec);
}

function retakePhoto(n) {
  /* Switch back to settings view */
  document.getElementById(`view-photo-${n}`).classList.add('zone__view--hidden');
  document.getElementById(`view-settings-${n}`).classList.remove('zone__view--hidden');

  /* Reset photo frame filters so next shot starts clean */
  const scene = document.getElementById(`mini-scene-${n}`);
  if (scene) {
    scene.style.filter = '';
    scene.classList.remove('mini-scene--noisy-1', 'mini-scene--noisy-2');
  }
  const frame = document.getElementById(`photo-frame-${n}`);
  if (frame) frame.classList.remove('photo-frame--motion');
}

/* ── Photo effects (CSS filters) ────────────────────────────────────────── */

function applyPhotoEffects(n, state, ec) {
  const miniScene  = document.getElementById(`mini-scene-${n}`);
  const photoFrame = document.getElementById(`photo-frame-${n}`);
  const miniBg     = document.getElementById(`ms-mountains-${n}`);
  const miniTreesL = document.getElementById(`ms-trees-l-${n}`);
  const miniTreesR = document.getElementById(`ms-trees-r-${n}`);
  const miniDeer   = document.getElementById(`ms-deer-${n}`);
  const miniBird   = document.getElementById(`ms-bird-${n}`);
  if (!miniScene) return;

  /* ── Overall exposure ── */
  /* ec < 0 = overexposed (bright), ec > 0 = underexposed (dark)         */
  /* brightness = 2^(-ec × 0.85)   → ec=0 gives 1.0, extremes clip      */
  const brightness = Math.min(Math.max(Math.pow(2, -ec * 0.85), 0.02), 8);
  /* Desaturate when heavily overexposed (blown highlights lose colour)   */
  const saturation = ec < -2 ? Math.max(0.1, 1 + (ec + 2) * 0.14) : 1;
  /* Reduce contrast in very dark shots (shadow crush)                    */
  const contrast   = ec > 3  ? Math.max(0.55, 1 - (ec - 3) * 0.1)  : 1;

  miniScene.style.filter =
    `brightness(${brightness.toFixed(2)}) ` +
    `saturate(${saturation.toFixed(2)}) ` +
    `contrast(${contrast.toFixed(2)})`;

  /* ── Noise / grain (high ISO) ── */
  const noiseLevel = state.iso >= 3200 ? 2 : state.iso >= 1600 ? 1 : 0;
  miniScene.classList.toggle('mini-scene--noisy-1', noiseLevel === 1);
  miniScene.classList.toggle('mini-scene--noisy-2', noiseLevel === 2);

  /* ── Motion blur on birds (slow shutter) ── */
  const birdBlur =
    state.shutter >= 1      ? 14 :
    state.shutter >= 1 / 8  ? 8  :
    state.shutter >= 1 / 30 ? 3  : 0;
  if (miniBird) miniBird.style.filter = birdBlur > 0 ? `blur(${birdBlur}px)` : '';

  /* Motion streak overlay on whole frame when shutter is very slow */
  if (photoFrame) {
    photoFrame.classList.toggle('photo-frame--motion', state.shutter >= 1 / 30);
  }

  /* ── Depth of field (wide aperture = shallow DOF) ── */
  const isWide = state.aperture <= 2.8;
  const isMid  = state.aperture <= 4;

  /* Reset individual element blurs first */
  if (miniBg)     miniBg.style.filter     = '';
  if (miniTreesL) miniTreesL.style.filter = '';
  if (miniTreesR) miniTreesR.style.filter = '';
  if (miniDeer)   miniDeer.style.filter   = '';

  if (isWide || isMid) {
    const blurAmount = isWide ? 5 : 2.5;

    if (state.focus === 'mid') {
      /* Deer in focus, background soft */
      if (miniBg)     miniBg.style.filter     = `blur(${blurAmount}px)`;
      if (miniTreesL) miniTreesL.style.filter = `blur(${blurAmount * 0.6}px)`;
      if (miniTreesR) miniTreesR.style.filter = `blur(${blurAmount * 0.6}px)`;
    } else if (state.focus === 'near') {
      /* Foreground in focus, deer and background blurred */
      if (miniDeer)   miniDeer.style.filter   = `blur(${blurAmount * 1.4}px)`;
      if (miniBg)     miniBg.style.filter     = `blur(${blurAmount * 2}px)`;
    } else {
      /* Far / mountains in focus, deer blurred */
      if (miniDeer)   miniDeer.style.filter   = `blur(${blurAmount}px)`;
    }
  }
}

/* ── Evaluation text ─────────────────────────────────────────────────────── */

function renderEvaluation(n, state, ec) {
  const evalEl = document.getElementById(`photo-eval-${n}`);
  if (!evalEl) return;

  const expItem   = evalExposure(ec);
  const motItem   = evalMotion(state.shutter);
  const dofItem   = evalDOF(state.aperture, state.focus);
  const noiseItem = evalNoise(state.iso);

  const items = [expItem, motItem, dofItem, noiseItem];
  const goodCount = items.filter((i) => i.ok === 'good').length;

  const [ratingText, ratingClass] =
    goodCount >= 4 ? ['⭐⭐⭐ Perfektes Foto!',          'rating--great'] :
    goodCount >= 3 ? ['⭐⭐ Sehr gutes Foto!',            'rating--great'] :
    goodCount >= 2 ? ['⭐ Gutes Foto',                    'rating--ok']   :
    goodCount >= 1 ? ['📸 Verbesserungspotenzial',        'rating--poor'] :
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

/* Individual evaluation helpers */

function evalExposure(ec) {
  /* ec < 0 = overexposed, ec > 0 = underexposed */
  if (ec < -5)    return { ok: 'bad',  icon: '💡', text: 'Massiv überbelichtet – Bild ausgebrannt' };
  if (ec < -3)    return { ok: 'bad',  icon: '💡', text: 'Stark überbelichtet – viel zu hell' };
  if (ec < -1.5)  return { ok: 'warn', icon: '💡', text: 'Leicht überbelichtet – etwas zu hell' };
  if (ec <=  1.5) return { ok: 'good', icon: '💡', text: 'Perfekte Belichtung ✓' };
  if (ec <=  3)   return { ok: 'warn', icon: '💡', text: 'Leicht unterbelichtet – zu dunkel' };
  if (ec <=  5)   return { ok: 'bad',  icon: '💡', text: 'Stark unterbelichtet – viel zu dunkel' };
  return            { ok: 'bad',  icon: '💡', text: 'Massiv unterbelichtet – fast schwarz' };
}

function evalMotion(shutterSeconds) {
  if (shutterSeconds <= 1 / 500)  return { ok: 'good', icon: '⏱', text: 'Bewegung perfekt eingefroren ✓' };
  if (shutterSeconds <= 1 / 125)  return { ok: 'good', icon: '⏱', text: 'Scharf – Bewegung gut eingefroren ✓' };
  if (shutterSeconds <= 1 / 60)   return { ok: 'good', icon: '⏱', text: 'Scharf bei normaler Bewegung ✓' };
  if (shutterSeconds <= 1 / 30)   return { ok: 'warn', icon: '⏱', text: 'Leichte Bewegungsunschärfe sichtbar' };
  return                            { ok: 'bad',  icon: '⏱', text: 'Starke Verwacklung – Objekte erscheinen als Streifen' };
}

function evalDOF(aperture, focus) {
  const isWide = aperture <= 2.8;
  const isMid  = aperture <= 4;

  if (!isMid) {
    return { ok: 'good', icon: '🎯', text: 'Hohe Tiefenschärfe – alles scharf ✓' };
  }
  if (focus === 'mid') {
    const note = isWide ? 'Hauptmotiv scharf, Hintergrund sanft unscharf ✓'
                        : 'Selektive Schärfe – Motiv scharf ✓';
    return { ok: 'good', icon: '🎯', text: note };
  }
  if (focus === 'near') {
    return { ok: 'warn', icon: '🎯', text: 'Vordergrund scharf, aber Hirsch unscharf – Fokus auf Mitte?' };
  }
  return { ok: 'warn', icon: '🎯', text: 'Hintergrund scharf, aber Hirsch unscharf – Fokus auf Mitte?' };
}

function evalNoise(iso) {
  if (iso <= 400)  return { ok: 'good', icon: '📡', text: 'Kein Rauschen – sauberes Bild ✓' };
  if (iso <= 1600) return { ok: 'warn', icon: '📡', text: 'Leichtes Rauschen (erhöhtes ISO)' };
  return                  { ok: 'bad',  icon: '📡', text: 'Starkes Bildrauschen – ISO senken!' };
}

/* ── Init ────────────────────────────────────────────────────────────────── */

function init() {
  [1, 2, 3, 4].forEach(buildZone);
}

document.addEventListener('DOMContentLoaded', init);
