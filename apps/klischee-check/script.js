/* ═══════════════════════════════════════════════════════════════════════════
   Klischee-Check – TAURUS / eyefactive AppSuite
   4-user collaborative bias-awareness game for the TAURUS touch table.

   Game flow:
     1. INTRO   – Clue shown; players tap "Spiel starten"
     2. BUILD   – All 4 zones active; players build a persona simultaneously
     3. REVEAL  – Real person unveiled; built vs. real comparison
     4. DISCUSS – Group reflection on why they decided what they decided

   Layout:
     Zone 1 (bottom-right, 0°)  → Grunddaten         – User 1
     Zone 2 (bottom-left, 0°)   → Hobbys             – User 2
     Zone 3 (top-right, 180°)   → Persönlichkeit     – User 3
     Zone 4 (top-left, 180°)    → Beruf & Bekanntheit – User 4
═══════════════════════════════════════════════════════════════════════════ */

'use strict';

/* Milliseconds to suppress the synthetic click that follows a pointerdown
   touch event, preventing double-firing on multi-touch screens. */
const TOUCH_DEBOUNCE_MS = 700;

/* ── Pre-defined real personas ───────────────────────────────────────────── */
const PERSONAS = [
  {
    id: 'michael_jackson',
    emoji: '🎤',
    secretName: 'Michael Jackson',
    category: 'Musik & Unterhaltung',
    clues: [
      '45 Jahre alt',
      'Hat einen privaten Zoo mit Affen & Elefanten',
      'Lädt Kinder gerne auf seine Ranch ein',
      'Lebt sehr zurückgezogen',
    ],
    realData: {
      gender: 'Männlich',
      ageRange: '41 – 50',
      origin: 'USA',
      job: 'Musik & Unterhaltung',
      hobbies: ['Tanzen', 'Musik machen', 'Kino & Serien'],
      traits: ['Kreativ', 'Introvertiert', 'Sensibel', 'Einzigartig'],
      famousLevel: 'Weltberühmt',
    },
    revealText:
      '„King of Pop" – meistverkaufter Musikkünstler der Geschichte. ' +
      'Bekannt für Moonwalk, Thriller und humanitäres Engagement.',
    biasHint:
      'Sein exzentrisches Privatleben wurde oft falsch gedeutet. ' +
      'Hinter all dem steckte ein hochsensibler, introvertierter Künstler.',
  },
  {
    id: 'greta_thunberg',
    emoji: '🌍',
    secretName: 'Greta Thunberg',
    category: 'Politik & Aktivismus',
    clues: [
      '16 Jahre alt',
      'Schwänzt jeden Freitag die Schule',
      'Hat Asperger-Syndrom',
      'Reist grundsätzlich nicht mit dem Flugzeug',
    ],
    realData: {
      gender: 'Weiblich',
      ageRange: 'Unter 18',
      origin: 'Skandinavien',
      job: 'Politik & Aktivismus',
      hobbies: ['Wandern & Natur', 'Lesen'],
      traits: ['Introvertiert', 'Ehrgeizig', 'Rebellisch', 'Strukturiert'],
      famousLevel: 'Weltberühmt',
    },
    revealText:
      'Globale Klimaaktivistin und Gründerin von Fridays for Future. ' +
      'TIME Person des Jahres 2019. Ihre Schulfstreiks inspirierten Millionen.',
    biasHint:
      'Auf den ersten Blick klingt es nach einem problematischen Teenager – ' +
      'dahinter steckt eine der einflussreichsten Aktivistinnen unserer Zeit.',
  },
  {
    id: 'keanu_reeves',
    emoji: '🎬',
    secretName: 'Keanu Reeves',
    category: 'Film & Schauspiel',
    clues: [
      'Hat kaum Möbel in seiner Wohnung',
      'Fährt regelmäßig U-Bahn statt Limo',
      'Teilt sein Essen manchmal mit Obdachlosen',
      'Spricht selten über sein Privatleben',
    ],
    realData: {
      gender: 'Männlich',
      ageRange: '56 – 65',
      origin: 'USA',
      job: 'Film & Schauspiel',
      hobbies: ['Sport', 'Musik machen', 'Radfahren & MTB'],
      traits: ['Introvertiert', 'Empathisch', 'Humorvoll', 'Sensibel'],
      famousLevel: 'Weltberühmt',
    },
    revealText:
      'Keanu Reeves – Hauptdarsteller von Matrix und John Wick. ' +
      'Weltberühmt für seine Bescheidenheit, Menschlichkeit und heimliche Großzügigkeit.',
    biasHint:
      'Wer so bescheiden lebt, wird selten als Weltstar eingeschätzt – ' +
      'Keanu Reeves zeigt, dass Ruhm und Bodenständigkeit sich nicht ausschließen.',
  },
  {
    id: 'albert_einstein',
    emoji: '🧠',
    secretName: 'Albert Einstein',
    category: 'Bildung & Wissenschaft',
    clues: [
      'Hat als Kind sehr spät sprechen gelernt',
      'Hat die Aufnahmeprüfung für die ETH nicht bestanden',
      'Spielt leidenschaftlich Geige',
      'Vergisst ständig seinen eigenen Geburtstag',
    ],
    realData: {
      gender: 'Männlich',
      ageRange: '66+',
      origin: 'Deutschland',
      job: 'Bildung & Wissenschaft',
      hobbies: ['Musik machen', 'Lesen', 'Wandern & Natur'],
      traits: ['Kreativ', 'Neugierig', 'Introvertiert', 'Analytisch'],
      famousLevel: 'Weltberühmt',
    },
    revealText:
      'Albert Einstein – Begründer der Relativitätstheorie, Nobelpreisträger 1921. ' +
      'Einer der bedeutendsten Wissenschaftler der Menschheitsgeschichte.',
    biasHint:
      'Schulversagen und spätes Sprechen gelten als Zeichen geringer Intelligenz – ' +
      'Einstein zeigt, dass Genialität sich nicht ans Schulsystem hält.',
  },
  {
    id: 'lady_gaga',
    emoji: '🌟',
    secretName: 'Lady Gaga',
    category: 'Musik & Unterhaltung',
    clues: [
      'Wurde als Teenager aus der Schulklasse gemobbt',
      'Spielt Klavier seit dem 4. Lebensjahr',
      'Verkleidet sich extravagant und provokant',
      'Hat eine chronische Schmerzerkrankung (Fibromyalgie)',
    ],
    realData: {
      gender: 'Weiblich',
      ageRange: '26 – 35',
      origin: 'USA',
      job: 'Musik & Unterhaltung',
      hobbies: ['Musik machen', 'Tanzen', 'Theater & Kultur'],
      traits: ['Kreativ', 'Ehrgeizig', 'Empathisch', 'Extrovertiert'],
      famousLevel: 'Weltberühmt',
    },
    revealText:
      'Lady Gaga – Grammy-preisgekrönte Sängerin und Schauspielerin (A Star Is Born). ' +
      'Aktivistin für mentale Gesundheit, LGBTQ+-Rechte und Fibromyalgie-Awareness.',
    biasHint:
      'Mobbing und chronische Erkrankung klingen nach einem schwierigen Leben – ' +
      'doch dahinter steckt eine der kreativsten Pop-Ikonen unserer Zeit.',
  },
  {
    id: 'elon_musk',
    emoji: '🚀',
    secretName: 'Elon Musk',
    category: 'IT & Technologie',
    clues: [
      'Wurde als Kind täglich in der Schule gemobbt',
      'Las als Teenager 10 Stunden am Tag Enzyklopädien',
      'Verkaufte mit 12 Jahren sein erstes Videospiel',
      'Schläft manchmal einfach im Büro',
    ],
    realData: {
      gender: 'Männlich',
      ageRange: '46 – 55',
      origin: 'Afrika',
      job: 'IT & Technologie',
      hobbies: ['Lesen', 'Gaming', 'Podcasts & Hörbücher'],
      traits: ['Ehrgeizig', 'Risikofreudig', 'Analytisch', 'Strukturiert'],
      famousLevel: 'Weltberühmt',
    },
    revealText:
      'Elon Musk – Gründer von SpaceX, Tesla und X (ehem. Twitter). ' +
      'Aufgewachsen in Südafrika, einer der einflussreichsten Unternehmer der Welt.',
    biasHint:
      'Jemanden, der als Kind gemobbt wurde und allein Bücher las, ' +
      'assoziiert man selten mit dem Bild eines Tech-Milliardärs.',
  },
  {
    id: 'malala_yousafzai',
    emoji: '📚',
    secretName: 'Malala Yousafzai',
    category: 'Politik & Aktivismus',
    clues: [
      '15 Jahre alt',
      'Schreibt anonyme Blog-Einträge im Internet',
      'Darf offiziell keine Schule besuchen',
      'Hat Geschwister und lebt mit der Familie zusammen',
    ],
    realData: {
      gender: 'Weiblich',
      ageRange: 'Unter 18',
      origin: 'Südasien',
      job: 'Politik & Aktivismus',
      hobbies: ['Lesen', 'Wandern & Natur'],
      traits: ['Ehrgeizig', 'Mutig', 'Empathisch', 'Neugierig'],
      famousLevel: 'Weltberühmt',
    },
    revealText:
      'Malala Yousafzai – jüngste Friedensnobelpreisträgerin aller Zeiten. ' +
      'Kämpft für das Recht auf Bildung für Mädchen weltweit.',
    biasHint:
      'Ein anonymes Schulmädchen aus Pakistan – niemand ahnt, dass dahinter ' +
      'eine der mutigsten und bekanntesten Aktivistinnen der Welt steckt.',
  },
  {
    id: 'cristiano_ronaldo',
    emoji: '⚽',
    secretName: 'Cristiano Ronaldo',
    category: 'Sport & Fitness',
    clues: [
      'Schläft täglich mehrmals kurz statt einmal lang',
      'Isst kaum Süßigkeiten oder Fast Food',
      'Hat vier Kinder von unterschiedlichen Müttern',
      'Verbringt täglich Stunden im Fitnessstudio',
    ],
    realData: {
      gender: 'Männlich',
      ageRange: '36 – 45',
      origin: 'Portugal',
      job: 'Sport & Fitness',
      hobbies: ['Sport', 'Fitness & Gym', 'Reisen'],
      traits: ['Ehrgeizig', 'Strukturiert', 'Extrovertiert', 'Risikofreudig'],
      famousLevel: 'Weltberühmt',
    },
    revealText:
      'Cristiano Ronaldo – einer der besten Fußballer aller Zeiten. ' +
      'Weltmeister der Herzen, 5× Ballon d\'Or Gewinner, lebt für seinen Sport.',
    biasHint:
      'Die strikte Lebensweise klingt nach einem unbekannten Sportfanatiker – ' +
      'dahinter steckt einer der bekanntesten Sportler des Planeten.',
  },
];

/* ── Option data ─────────────────────────────────────────────────────────── */
const DATA = {
  gender: ['Männlich', 'Weiblich', 'Divers / Nicht-binär'],
  ageRange: [
    'Unter 18', '18 – 25', '26 – 35', '36 – 45', '46 – 55', '56 – 65', '66+',
  ],
  origin: [
    'Deutschland', 'Österreich', 'Schweiz',
    'USA', 'Großbritannien', 'Frankreich', 'Spanien', 'Italien', 'Portugal',
    'Osteuropa', 'Skandinavien', 'Russland',
    'Ostasien', 'Südasien', 'Südostasien',
    'Afrika', 'Nordafrika / Naher Osten',
    'Lateinamerika', 'Australien / Ozeanien',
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
    'Humorvoll', 'Ehrgeizig', 'Sensibel', 'Rebellisch', 'Mutig',
  ],
  job: [
    'IT & Technologie', 'Gesundheit & Pflege', 'Bildung & Wissenschaft',
    'Wirtschaft & Finanzen', 'Kreativ & Medien', 'Musik & Unterhaltung',
    'Film & Schauspiel', 'Sport & Fitness', 'Politik & Aktivismus',
    'Schreiben & Journalismus', 'Soziale Arbeit', 'Handwerk & Bau',
    'Mode & Design', 'Studium / Ausbildung', 'Selbstständig',
  ],
  famousLevel: [
    'Unbekannt', 'Lokal bekannt', 'National bekannt',
    'International bekannt', 'Weltberühmt',
  ],
};

/* ── Discussion options ──────────────────────────────────────────────────── */
const DISCUSS_OPTIONS = [
  {
    id: 'cliche',
    icon: '🏷️',
    label: 'Klischees &\nStereotype',
    sub: 'Typische Annahmen über Gruppen',
  },
  {
    id: 'experience',
    icon: '💭',
    label: 'Eigene\nErfahrungen',
    sub: 'Beeinflusst durch Erlebtes',
  },
  {
    id: 'gut',
    icon: '🫀',
    label: 'Bauchgefühl\n& Intuition',
    sub: 'Unbewusste Einschätzung',
  },
  {
    id: 'media',
    icon: '📺',
    label: 'Medienbilder\n& Popkultur',
    sub: 'Beeinflusst durch Film/TV/Social',
  },
  {
    id: 'social',
    icon: '👥',
    label: 'Einfluss\nmeines Umfelds',
    sub: 'Erziehung, Freunde, Gesellschaft',
  },
  {
    id: 'recognized',
    icon: '🔍',
    label: 'Ich hab\ndie Person erkannt!',
    sub: 'Vorwissen genutzt',
  },
];

/* ── Application state ───────────────────────────────────────────────────── */
const state = {
  gender:      null,
  ageRange:    null,
  origin:      null,
  hobbies:     new Set(),
  traits:      new Set(),
  job:         null,
  famousLevel: null,
};

const MAX_TRAITS = 4;

let currentPersona    = null;
let lastPersonaId     = null;
let selectedDiscussIds = new Set();

/* ── Chip factory ────────────────────────────────────────────────────────── */

function buildChips(containerId, dataKey, type, max) {
  const container = document.getElementById(containerId);
  if (!container) return;

  DATA[dataKey].forEach((value) => {
    const btn = document.createElement('button');
    btn.className = 'chip';
    btn.textContent = value;
    btn.dataset.value = value;
    btn.type = 'button';

    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      btn._touchHandled = true;
      setTimeout(() => { btn._touchHandled = false; }, TOUCH_DEBOUNCE_MS);
      if (type === 'single') {
        handleSingle(dataKey, value, container);
      } else {
        handleMulti(dataKey, value, btn, max !== undefined ? max : Infinity);
      }
    });
    btn.addEventListener('click', () => {
      if (btn._touchHandled) { btn._touchHandled = false; return; }
      if (type === 'single') {
        handleSingle(dataKey, value, container);
      } else {
        handleMulti(dataKey, value, btn, max !== undefined ? max : Infinity);
      }
    });

    container.appendChild(btn);
  });
}

/* ── Selection handlers ──────────────────────────────────────────────────── */

function handleSingle(key, value, container) {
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
  setText('previewGender',  state.gender);
  setText('previewAge',     state.ageRange);
  setText('previewOrigin',  state.origin);
  setText('previewJob',     state.job);
  setText('previewFamous',  state.famousLevel);
  setTagList('previewHobbies', state.hobbies);
  setTagList('previewTraits',  state.traits);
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
  if (set.size === 0) { el.textContent = '–'; return; }
  el.innerHTML = [...set].map((v) => `<span class="mini-tag">${v}</span>`).join('');
}

function updateProgressBar() {
  const total  = 7;
  const filled = countFilledFields();
  const pct    = Math.round((filled / total) * 100);
  const bar    = document.getElementById('pcProgressBar');
  if (bar) bar.style.width = `${pct}%`;
}

function countFilledFields() {
  return [
    state.gender      !== null,
    state.ageRange    !== null,
    state.origin      !== null,
    state.hobbies.size > 0,
    state.traits.size  > 0,
    state.job         !== null,
    state.famousLevel !== null,
  ].filter(Boolean).length;
}

function isPersonaComplete() {
  return countFilledFields() === 7;
}

function updateFinalizeButton() {
  const btn = document.getElementById('finalizeBtn');
  if (btn) btn.disabled = !isPersonaComplete();
}

/* ── Reset build state ───────────────────────────────────────────────────── */

function resetBuildState() {
  state.gender      = null;
  state.ageRange    = null;
  state.origin      = null;
  state.hobbies.clear();
  state.traits.clear();
  state.job         = null;
  state.famousLevel = null;

  document.querySelectorAll('.chip--selected').forEach((c) => {
    c.classList.remove('chip--selected');
  });
  document.querySelectorAll('.chip').forEach((c) => {
    c.style.opacity = '';
  });
  updatePreview();
}

/* ── Persona selection ───────────────────────────────────────────────────── */

function pickPersona() {
  const pool = PERSONAS.filter((p) => p.id !== lastPersonaId);
  const pick = pool[Math.floor(Math.random() * pool.length)];
  currentPersona = pick;
  lastPersonaId  = pick.id;
}

/* ── Phase management ────────────────────────────────────────────────────── */

function showPhase(phaseId) {
  ['phaseIntro', 'phaseReveal', 'phaseDiscuss'].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    if (id === phaseId) {
      el.classList.remove('phase-screen--hidden');
    } else {
      el.classList.add('phase-screen--hidden');
    }
  });
}

/* ── Intro phase ─────────────────────────────────────────────────────────── */

function renderIntro() {
  /* Clue pills in intro */
  const introClues = document.getElementById('introClues');
  if (introClues) {
    introClues.innerHTML = currentPersona.clues
      .map((c) => `<span class="intro-clue-pill">${c}</span>`)
      .join('');
  }

  /* Clue mini-strip in central card */
  const clueStrip = document.getElementById('clueStrip');
  if (clueStrip) {
    clueStrip.innerHTML = currentPersona.clues
      .map((c) => `<span class="clue-mini">${c}</span>`)
      .join('');
  }

  /* Reset avatar */
  const avatarEl = document.getElementById('avatarEmoji');
  if (avatarEl) avatarEl.textContent = '🕵️';
}

/* ── Reveal phase ────────────────────────────────────────────────────────── */

function renderReveal() {
  const real  = currentPersona.realData;
  const built = {
    gender:      state.gender,
    ageRange:    state.ageRange,
    origin:      state.origin,
    hobbies:     [...state.hobbies],
    traits:      [...state.traits],
    job:         state.job,
    famousLevel: state.famousLevel,
  };

  /* Compute score */
  let score = 0;
  const genderMatch = built.gender === real.gender;
  const ageMatch    = built.ageRange === real.ageRange;
  const originMatch = built.origin === real.origin;
  const jobMatch    = built.job === real.job;
  const famMatch    = built.famousLevel === real.famousLevel;

  const hobbyOverlap = built.hobbies.filter((h) => real.hobbies.includes(h)).length > 0;
  const traitOverlap = built.traits.filter((t) => real.traits.includes(t)).length > 0;

  if (genderMatch)  score++;
  if (ageMatch)     score++;
  if (originMatch)  score++;
  if (jobMatch)     score++;
  if (famMatch)     score++;
  if (hobbyOverlap) score++;
  if (traitOverlap) score++;

  /* Score circle */
  const scoreNum = document.getElementById('revealScoreNum');
  if (scoreNum) scoreNum.textContent = score;

  const scoreMsg = document.getElementById('revealScoreMsg');
  if (scoreMsg) {
    if (score >= 6) {
      scoreMsg.textContent = '🎯 Kaum Vorurteile!';
      scoreMsg.style.color = '#86efac';
    } else if (score >= 4) {
      scoreMsg.textContent = '🤔 Einige Vorurteile sichtbar';
      scoreMsg.style.color = '#fde68a';
    } else {
      scoreMsg.textContent = '😮 Viele Vorurteile geprägt!';
      scoreMsg.style.color = '#fca5a5';
    }
  }

  /* Built column */
  const revealBuilt = document.getElementById('revealBuilt');
  if (revealBuilt) {
    revealBuilt.innerHTML = buildRevealRows([
      { label: 'Geschlecht',  value: built.gender,                      match: genderMatch },
      { label: 'Alter',       value: built.ageRange,                    match: ageMatch    },
      { label: 'Herkunft',    value: built.origin,                      match: originMatch },
      { label: 'Hobbys',      value: built.hobbies.join(' · ') || '–',  match: hobbyOverlap },
      { label: 'Persönlichkeit', value: built.traits.join(' · ') || '–', match: traitOverlap },
      { label: 'Beruf',       value: built.job,                         match: jobMatch    },
      { label: 'Bekanntheit', value: built.famousLevel,                 match: famMatch    },
    ]);
  }

  /* Real column hero */
  const revealRealHero = document.getElementById('revealRealHero');
  if (revealRealHero) {
    revealRealHero.innerHTML = `
      <div class="reveal-real-emoji">${currentPersona.emoji}</div>
      <div class="reveal-real-name">${currentPersona.secretName}</div>
      <div class="reveal-real-category">${currentPersona.category}</div>
      <div class="reveal-real-text">${currentPersona.revealText}</div>
    `;
  }

  /* Real column rows */
  const revealReal = document.getElementById('revealReal');
  if (revealReal) {
    revealReal.innerHTML = buildRevealRows([
      { label: 'Geschlecht',     value: real.gender,                         match: genderMatch },
      { label: 'Alter',          value: real.ageRange,                       match: ageMatch    },
      { label: 'Herkunft',       value: real.origin,                         match: originMatch },
      { label: 'Hobbys',         value: real.hobbies.join(' · '),            match: hobbyOverlap },
      { label: 'Persönlichkeit', value: real.traits.join(' · '),             match: traitOverlap },
      { label: 'Beruf',          value: real.job,                            match: jobMatch    },
      { label: 'Bekanntheit',    value: real.famousLevel,                    match: famMatch    },
    ]);
  }

  /* Bias hint */
  const biasHint = document.getElementById('revealBiasHint');
  if (biasHint) biasHint.textContent = currentPersona.biasHint;
}

function buildRevealRows(rows) {
  return rows
    .map(
      ({ label, value, match }) => `
      <div class="reveal-row">
        <span class="reveal-lbl">${label}</span>
        <span class="reveal-val ${match ? 'reveal-val--match' : 'reveal-val--mismatch'}">
          ${match ? '✓' : '✗'} ${value || '–'}
        </span>
      </div>`,
    )
    .join('');
}

/* ── Discuss phase ───────────────────────────────────────────────────────── */

function renderDiscuss() {
  selectedDiscussIds.clear();

  const grid = document.getElementById('discussGrid');
  if (!grid) return;

  grid.innerHTML = DISCUSS_OPTIONS.map((opt) => `
    <button
      class="discuss-option"
      data-id="${opt.id}"
      type="button"
      aria-pressed="false"
    >
      <div class="discuss-option__icon">${opt.icon}</div>
      <div class="discuss-option__label">${opt.label.replace(/\n/g, '<br>')}</div>
      <div class="discuss-option__sub">${opt.sub}</div>
      <div class="discuss-option__check">✓</div>
    </button>
  `).join('');

  grid.querySelectorAll('.discuss-option').forEach((btn) => {
    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
      btn._touchHandled = true;
      setTimeout(() => { btn._touchHandled = false; }, TOUCH_DEBOUNCE_MS);
      toggleDiscussOption(btn);
    });
    btn.addEventListener('click', () => {
      if (btn._touchHandled) { btn._touchHandled = false; return; }
      toggleDiscussOption(btn);
    });
  });

  updateDiscussReflection();
}

function toggleDiscussOption(btn) {
  const id = btn.dataset.id;
  if (selectedDiscussIds.has(id)) {
    selectedDiscussIds.delete(id);
    btn.classList.remove('discuss-option--selected');
    btn.setAttribute('aria-pressed', 'false');
  } else {
    selectedDiscussIds.add(id);
    btn.classList.add('discuss-option--selected');
    btn.setAttribute('aria-pressed', 'true');
  }
  updateDiscussReflection();
}

function updateDiscussReflection() {
  const el = document.getElementById('discussReflection');
  if (!el) return;

  if (selectedDiscussIds.size === 0) {
    el.textContent =
      'Tippt gemeinsam auf die Gründe, die euch beeinflusst haben.';
    return;
  }

  const messages = {
    cliche:
      'Klischees entstehen, wenn wir Einzelne aufgrund von Gruppenmerkmalen ' +
      'einschätzen. Das passiert schnell – und oft unbewusst.',
    experience:
      'Unsere eigenen Erfahrungen prägen, wie wir andere wahrnehmen. ' +
      'Was wir kennen, halten wir für die Norm.',
    gut:
      'Bauchgefühl ist oft gespeichertes Vorwissen – aber auch ' +
      'gespeicherte Vorurteile. Beides kann uns leiten.',
    media:
      'Medien und Popkultur zeigen oft einseitige Bilder von ' +
      'Menschen. Das prägt, wen wir uns wie vorstellen.',
    social:
      'Unser Umfeld und unsere Erziehung formen unbewusst, ' +
      'welche Annahmen wir über andere Menschen treffen.',
    recognized:
      'Vorwissen hilft – aber auch wer die Person kannte, ' +
      'hat vielleicht trotzdem Überraschendes entdeckt!',
  };

  const selected = [...selectedDiscussIds];
  const texts    = selected.map((id) => messages[id]).filter(Boolean);
  el.textContent = texts.join(' ');
}

/* ── New round ───────────────────────────────────────────────────────────── */

function startNewRound() {
  resetBuildState();
  pickPersona();
  renderIntro();
  showPhase('phaseIntro');
}

/* ── Init ────────────────────────────────────────────────────────────────── */

function init() {
  window.TaurusAudio?.playKey('klischee-check', 'intro');

  /* Build chips – Zone 1: Grunddaten */
  buildChips('grp-gender', 'gender',   'single');
  buildChips('grp-age',    'ageRange', 'single');
  buildChips('grp-origin', 'origin',   'single');

  /* Build chips – Zone 2: Hobbys */
  buildChips('grp-hobbies', 'hobbies', 'multi');

  /* Build chips – Zone 3: Persönlichkeit */
  buildChips('grp-traits', 'traits', 'multi', MAX_TRAITS);

  /* Build chips – Zone 4: Beruf & Bekanntheit */
  buildChips('grp-job',    'job',         'single');
  buildChips('grp-famous', 'famousLevel', 'single');

  /* Wire up buttons */
  document.getElementById('startGameBtn')?.addEventListener('click', () => {
    window.TaurusAudio?.playKey('klischee-check', 'game_start');
    showPhase(null); /* hide all phase screens → show build layout */
    ['phaseIntro', 'phaseReveal', 'phaseDiscuss'].forEach((id) => {
      document.getElementById(id)?.classList.add('phase-screen--hidden');
    });
    // Reveal the home button once the game is actually running
    document.getElementById('backBtn')?.classList.remove('back-btn--hidden');
  });

  document.getElementById('finalizeBtn')?.addEventListener('click', () => {
    if (!isPersonaComplete()) return;
    window.TaurusAudio?.playKey('klischee-check', 'reveal');
    renderReveal();
    showPhase('phaseReveal');
  });

  document.getElementById('resetBtn')?.addEventListener('click', resetBuildState);

  document.getElementById('toDiscussBtn')?.addEventListener('click', () => {
    window.TaurusAudio?.playKey('klischee-check', 'discussion');
    renderDiscuss();
    showPhase('phaseDiscuss');
  });

  document.getElementById('newRoundBtn')?.addEventListener('click', startNewRound);

  /* Pick first persona and show intro */
  pickPersona();
  renderIntro();
  showPhase('phaseIntro');
  updatePreview();
}

document.addEventListener('DOMContentLoaded', init);
