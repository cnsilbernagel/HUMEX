/* ═══════════════════════════════════════════════════════════════════════════
   Persona Creator – TAURUS / eyefactive AppSuite
   4-user collaborative persona builder for the TAURUS touch table.

   Layout:
     Zone 1 (bottom-right, 0°)  → Grunddaten      – User 1
     Zone 2 (bottom-left, 0°)   → Hobbys           – User 2
     Zone 3 (top-right, 180°)   → Persönlichkeit   – User 3
     Zone 4 (top-left, 180°)    → Lebenssituation  – User 4

   NOTE: Zones 3 & 4 are CSS-rotated 180°. On a touch table the physical
   touch coordinates are in screen-space, so users sitting on the opposite
   side of the table interact naturally with their rotated zones.
═══════════════════════════════════════════════════════════════════════════ */

'use strict';

/* Milliseconds to suppress the synthetic click that follows a pointerdown
   touch event, preventing double-firing on multi-touch screens. */
const TOUCH_DEBOUNCE_MS = 700;

/* ── Option data ─────────────────────────────────────────────────────────── */
const DATA = {
  name: [
    'Alex', 'Anna', 'Ben', 'Clara', 'David', 'Elena',
    'Felix', 'Greta', 'Hannah', 'Jonas', 'Julia', 'Kai',
    'Kira', 'Lars', 'Lena', 'Max', 'Mia', 'Nina',
    'Oliver', 'Paula', 'Rene', 'Sara', 'Tim', 'Yasmin',
  ],
  ageRange: [
    '18 – 25', '26 – 35', '36 – 45', '46 – 55', '56 – 65', '66+',
  ],
  location: [
    'Großstadt', 'Mittelstadt', 'Kleinstadt', 'Ländlich', 'Im Ausland',
  ],
  job: [
    'IT & Technologie', 'Gesundheit & Pflege', 'Bildung & Lehre',
    'Wirtschaft & Finanzen', 'Kreativ & Medien', 'Handel & Vertrieb',
    'Handwerk & Bau', 'Öffentlicher Dienst', 'Soziale Arbeit',
    'Studium / Ausbildung', 'Selbstständig', 'Im Ruhestand',
  ],
  hobbies: [
    'Sport', 'Lesen', 'Musik machen', 'Gaming', 'Kochen & Backen',
    'Reisen', 'Kunst & Malen', 'Fotografie', 'Tanzen', 'Fitness & Gym',
    'Wandern & Natur', 'Yoga & Meditation', 'Kino & Serien', 'Konzerte',
    'Theater & Kultur', 'DIY & Basteln', 'Gartenarbeit', 'Social Media',
    'Podcasts & Hörbücher', 'Radfahren & MTB',
  ],
  traits: [
    'Introvertiert', 'Extrovertiert', 'Kreativ', 'Analytisch',
    'Empathisch', 'Pragmatisch', 'Optimistisch', 'Realistisch',
    'Spontan', 'Strukturiert', 'Teamplayer', 'Einzelkämpfer',
    'Neugierig', 'Traditionsbewusst', 'Risikofreudig', 'Sicherheitsorientiert',
    'Humorvoll', 'Ehrgeizig',
  ],
  familyStatus: [
    'Single', 'In Beziehung', 'Verheiratet', 'Getrennt / Geschieden',
  ],
  children: [
    'Keine Kinder', '1 Kind', '2 Kinder', '3+ Kinder',
  ],
  living: [
    'Alleine', 'In einer WG', 'Mit Partner*in', 'Bei der Familie',
  ],
};

/* Names considered feminine for avatar emoji selection */
const FEMALE_NAMES = new Set([
  'Anna', 'Clara', 'Elena', 'Greta', 'Hannah', 'Julia', 'Kira',
  'Lena', 'Mia', 'Nina', 'Paula', 'Sara', 'Yasmin',
]);

/* ── Application state ───────────────────────────────────────────────────── */
const state = {
  name:         null,
  ageRange:     null,
  location:     null,
  job:          null,
  hobbies:      new Set(),
  traits:       new Set(),
  familyStatus: null,
  children:     null,
  living:       null,
};

/* Maximum number of selectable personality traits */
const MAX_TRAITS = 4;

/* ── Chip factory ────────────────────────────────────────────────────────── */

/**
 * Build chip buttons for a given option group and append them to the
 * element identified by containerId.
 *
 * @param {string} containerId - The id of the element that holds `.chips`
 * @param {string} dataKey     - Key in DATA to read options from
 * @param {'single'|'multi'}   type    - Selection mode
 * @param {number} [max]       - Maximum simultaneous selections (multi only)
 */
function buildChips(containerId, dataKey, type, max = Infinity) {
  const container = document.getElementById(containerId);
  if (!container) {
    console.warn(`buildChips: container #${containerId} not found`);
    return;
  }

  DATA[dataKey].forEach((value) => {
    const btn = document.createElement('button');
    btn.className = 'chip';
    btn.textContent = value;
    btn.dataset.value = value;
    btn.type = 'button';

    /* Multi-touch: pointerdown fires for every simultaneous touch point.
       The subsequent synthetic click is suppressed via the _touchHandled flag
       so the action never fires twice on touch screens. */
    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      btn._touchHandled = true;
      setTimeout(() => { btn._touchHandled = false; }, TOUCH_DEBOUNCE_MS);
      if (type === 'single') {
        handleSingle(dataKey, value, container);
      } else {
        handleMulti(dataKey, value, btn, max);
      }
    });
    btn.addEventListener('click', () => {
      if (btn._touchHandled) { btn._touchHandled = false; return; }
      if (type === 'single') {
        handleSingle(dataKey, value, container);
      } else {
        handleMulti(dataKey, value, btn, max);
      }
    });

    container.appendChild(btn);
  });
}

/* ── Selection handlers ──────────────────────────────────────────────────── */

function handleSingle(key, value, container) {
  /* Toggle: clicking the already-selected option deselects it */
  state[key] = state[key] === value ? null : value;
  container.querySelectorAll('.chip').forEach((chip) => {
    chip.classList.toggle('chip--selected', chip.dataset.value === state[key]);
  });
  updatePreview();
}

function handleMulti(key, value, chip, max) {
  const set = state[key];
  if (set.has(value)) {
    set.delete(value);
    chip.classList.remove('chip--selected');
  } else if (set.size < max) {
    set.add(value);
    chip.classList.add('chip--selected');
  }
  /* If max reached, visually dim unselected chips to hint at limit */
  const chips = chip.closest('.chips');
  if (chips) {
    chips.querySelectorAll('.chip:not(.chip--selected)').forEach((c) => {
      c.style.opacity = set.size >= max ? '0.45' : '';
    });
  }
  updatePreview();
}

/* ── Preview renderer ────────────────────────────────────────────────────── */

function updatePreview() {
  setText('previewName',     state.name);
  setText('previewAge',      state.ageRange);
  setText('previewLocation', state.location);
  setText('previewJob',      state.job);
  setText('previewFamily',   state.familyStatus);
  setText('previewChildren', state.children);
  setText('previewLiving',   state.living);

  setTagList('previewHobbies', state.hobbies);
  setTagList('previewTraits',  state.traits);

  updateAvatar();
  updateProgressBar();
  updateFinalizeButton();
}

function setText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value || '–';
}

function setTagList(id, set) {
  const el = document.getElementById(id);
  if (!el) return;
  if (set.size === 0) {
    el.textContent = '–';
    return;
  }
  el.innerHTML = [...set]
    .map((v) => `<span class="mini-tag">${v}</span>`)
    .join('');
}

function updateAvatar() {
  const el = document.getElementById('avatarEmoji');
  if (!el) return;
  if (!state.name) {
    el.textContent = '👤';
  } else if (FEMALE_NAMES.has(state.name)) {
    el.textContent = '👩';
  } else {
    el.textContent = '👨';
  }
}

function updateProgressBar() {
  const total = countTotalFields();
  const filled = countFilledFields();
  const pct = total > 0 ? Math.round((filled / total) * 100) : 0;
  const bar = document.getElementById('pcProgressBar');
  if (bar) bar.style.width = `${pct}%`;
}

/** Count total required "field slots" (multi-select counts as 1 once ≥1 chosen) */
function countTotalFields() {
  return 9; /* name, age, location, job, hobbies≥1, traits≥1, familyStatus, children, living */
}

function countFilledFields() {
  return [
    state.name        !== null,
    state.ageRange    !== null,
    state.location    !== null,
    state.job         !== null,
    state.hobbies.size > 0,
    state.traits.size  > 0,
    state.familyStatus !== null,
    state.children    !== null,
    state.living      !== null,
  ].filter(Boolean).length;
}

function isPersonaComplete() {
  return countFilledFields() === countTotalFields();
}

function updateFinalizeButton() {
  const btn = document.getElementById('finalizeBtn');
  if (!btn) return;
  const complete = isPersonaComplete();
  btn.disabled = !complete;
}

/* ── Reset ───────────────────────────────────────────────────────────────── */

function resetState() {
  state.name         = null;
  state.ageRange     = null;
  state.location     = null;
  state.job          = null;
  state.hobbies.clear();
  state.traits.clear();
  state.familyStatus = null;
  state.children     = null;
  state.living       = null;

  /* Remove selected styling from all chips */
  document.querySelectorAll('.chip--selected').forEach((c) => {
    c.classList.remove('chip--selected');
  });

  /* Restore opacity for dimmed chips */
  document.querySelectorAll('.chip').forEach((c) => {
    c.style.opacity = '';
  });

  updatePreview();
}

/* ── Completion modal ────────────────────────────────────────────────────── */

function showCompletionModal() {
  const overlay = document.getElementById('modalOverlay');
  const content = document.getElementById('modalPersona');
  if (!overlay || !content) return;

  const items = [
    { label: 'Name',              value: state.name,          wide: false },
    { label: 'Alter',             value: state.ageRange,      wide: false },
    { label: 'Wohnort',           value: state.location,      wide: false },
    { label: 'Beruf / Branche',   value: state.job,           wide: false },
    { label: 'Hobbys',            value: [...state.hobbies].join(' · '), wide: true  },
    { label: 'Persönlichkeit',    value: [...state.traits].join(' · '),  wide: true  },
    { label: 'Beziehungsstatus',  value: state.familyStatus,  wide: false },
    { label: 'Kinder',            value: state.children,      wide: false },
    { label: 'Wohnsituation',     value: state.living,        wide: false },
  ];

  content.innerHTML = items
    .map(
      ({ label, value, wide }) => `
      <div class="mp-item${wide ? ' mp-item--wide' : ''}">
        <div class="mp-label">${label}</div>
        <div class="mp-value">${value}</div>
      </div>`,
    )
    .join('');

  overlay.hidden = false;
}

/* ── Init ────────────────────────────────────────────────────────────────── */

function init() {
  window.TaurusAudio?.playKey('persona-creator', 'intro');

  /* Zone 1 – Grunddaten */
  buildChips('grp-name',     'name',     'single');
  buildChips('grp-age',      'ageRange', 'single');
  buildChips('grp-location', 'location', 'single');
  buildChips('grp-job',      'job',      'single');

  /* Zone 2 – Hobbys */
  buildChips('grp-hobbies', 'hobbies', 'multi');

  /* Zone 3 – Persönlichkeit */
  buildChips('grp-traits', 'traits', 'multi', MAX_TRAITS);

  /* Zone 4 – Lebenssituation */
  buildChips('grp-family',   'familyStatus', 'single');
  buildChips('grp-children', 'children',     'single');
  buildChips('grp-living',   'living',       'single');

  /* Button bindings */
  document.getElementById('finalizeBtn')?.addEventListener('click', () => {
    if (isPersonaComplete()) {
      window.TaurusAudio?.playKey('persona-creator', 'finalize');
      showCompletionModal();
    }
  });

  document.getElementById('resetBtn')?.addEventListener('click', () => {
    window.TaurusAudio?.playKey('persona-creator', 'reset');
    resetState();
  });

  document.getElementById('newPersonaBtn')?.addEventListener('click', () => {
    const overlay = document.getElementById('modalOverlay');
    if (overlay) overlay.hidden = true;
    resetState();
  });

  /* Initial render */
  updatePreview();
}

document.addEventListener('DOMContentLoaded', init);
