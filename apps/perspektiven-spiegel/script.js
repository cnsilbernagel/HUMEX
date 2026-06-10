/* ═══════════════════════════════════════════════════════════════════════════
   Perspektiven-Spiegel – TAURUS / eyefactive AppSuite
   Kooperatives Empathie-Spiel für den TAURUS 70″ Touch-Tisch.

   Spielidee:
     Vier Spieler sehen jede Karte durch eine andere Accessibility-Brille.
     Gemeinsam müssen sie herausfinden, welche UX-Konzept-Karte in welchen
     Slot auf dem zentralen Puzzle-Board gehört.

   Visueller Filter pro Zone:
     Zone 1 (Spieler 1)  – Protanopie (SVG-Filter, Rot-Grün-Schwäche)
     Zone 2 (Spieler 2)  – Unschärfe  (CSS blur, niedriger Visus)
     Zone 3 (Spieler 3)  – Nur-Text   (Graustufen, Icons ausgeblendet)
     Zone 4 (Spieler 4)  – Tunnelblick (CSS-Vignette-Overlay)

   Spielablauf:
     1. INTRO-Screen mit Spielerklärung → "Spiel starten"
     2. Spielphase: Karte antippen → auswählen → Slot antippen → platzieren
        oder „Weitergeben" → andere Spielerzone
     3. Slot 5 (Mitte) ist als Starthilfe vorbelegt (Info-Karte)
     4. Alle 8 Slots gefüllt → WIN-Screen
═══════════════════════════════════════════════════════════════════════════ */

'use strict';

/* ── Card catalogue ──────────────────────────────────────────────────────── */
const CARD_DATA = [
  { id: 1, emoji: '🧭', label: 'Navigation',   color: '#ef4444', bg: 'rgba(239,68,68,0.18)' },
  { id: 2, emoji: '⚠️', label: 'Warnung',       color: '#f97316', bg: 'rgba(249,115,22,0.18)' },
  { id: 3, emoji: '📋', label: 'Formular',      color: '#eab308', bg: 'rgba(234,179,8,0.18)'  },
  { id: 4, emoji: '✅', label: 'Erfolg',        color: '#22c55e', bg: 'rgba(34,197,94,0.18)'  },
  { id: 5, emoji: 'ℹ️', label: 'Info',           color: '#3b82f6', bg: 'rgba(59,130,246,0.18)' }, // pre-placed
  { id: 6, emoji: '🖼️', label: 'Inhalt',        color: '#a855f7', bg: 'rgba(168,85,247,0.18)' },
  { id: 7, emoji: '▦',  label: 'Layout',        color: '#6b7280', bg: 'rgba(107,114,128,0.18)'},
  { id: 8, emoji: '👆', label: 'Aktion',        color: '#ec4899', bg: 'rgba(236,72,153,0.18)' },
  { id: 9, emoji: '⚙️', label: 'Einstellung',   color: '#14b8a6', bg: 'rgba(20,184,166,0.18)' },
];

/* Card → slot mapping: card id equals the slot it must be placed in */
/* Zone assignment: which cards each player zone holds at game start   */
const ZONE_INITIAL_CARDS = {
  1: [1, 4],   // Protanopie: red Navigation + green Erfolg  (hard to distinguish!)
  2: [2, 7],   // Blur:       orange Warnung  + gray Layout
  3: [3, 8],   // Text-only:  yellow Formular + pink Aktion
  4: [6, 9],   // Tunnel:     purple Inhalt   + teal Einstellung
  // card 5 = pre-placed in center slot 5
};

/* ── Slot layout (3×3 grid, index 1–9 top-left to bottom-right) ─────────── */
const SLOT_DEF = [
  { slotId: 1, cardId: 1 },
  { slotId: 2, cardId: 2 },
  { slotId: 3, cardId: 3 },
  { slotId: 4, cardId: 4 },
  { slotId: 5, cardId: 5 }, // pre-placed
  { slotId: 6, cardId: 6 },
  { slotId: 7, cardId: 7 },
  { slotId: 8, cardId: 8 },
  { slotId: 9, cardId: 9 },
];

/* ── Game state ──────────────────────────────────────────────────────────── */
let gamePhase   = 'intro';   // 'intro' | 'playing' | 'win'
let selectedCard = null;     // { cardId, fromZone }

/** slot state: slotId → { cardId|null, filled:bool } */
const slotState = {};
SLOT_DEF.forEach(({ slotId, cardId }) => {
  slotState[slotId] = { cardId: null, filled: false };
});

/** zone card state: zoneId → Set<cardId> */
const zoneCards = {};
[1,2,3,4].forEach((z) => { zoneCards[z] = new Set(); });

/* ── DOM helpers ─────────────────────────────────────────────────────────── */
const $   = (id) => document.getElementById(id);
const $el = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };

/* ── Entry point ─────────────────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
    initGame();
  bindIntro();
  bindPassModal();
  $('playAgainBtn')?.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if (window.TaurusRuntime?.reloadWithTransition) window.TaurusRuntime.reloadWithTransition();
    else location.reload();
  });
});

/* ═══════════════════════════════════════════════════════════════════════════
   INIT
═══════════════════════════════════════════════════════════════════════════ */

function initGame() {
  buildSlots();
  distributeCards();
}

function buildSlots() {
  const grid = $('slotGrid');
  if (!grid) return;

  SLOT_DEF.forEach(({ slotId, cardId }) => {
    const slot = $el('div', 'slot');
    slot.dataset.slotId = slotId;
    slot.dataset.empty  = 'true';

    if (slotId === 5) {
      // Pre-placed info card
      const card = CARD_DATA.find((c) => c.id === 5);
      fillSlot(slot, card, true);
      slotState[5].cardId  = 5;
      slotState[5].filled  = true;
    } else {
      const card = CARD_DATA.find((c) => c.id === cardId);
      slot.innerHTML = `
        <span class="slot__icon" aria-hidden="true">❓</span>
        <span class="slot__label">${card ? card.label : '?'}</span>`;
      slot.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        onSlotTap(slotId);
      });
    }

    grid.appendChild(slot);
  });
}

function fillSlot(slotEl, card, prePlaced) {
  slotEl.dataset.empty = 'false';
  slotEl.innerHTML = `
    <span class="slot__filled-icon" aria-hidden="true">${card.emoji}</span>
    <span class="slot__filled-label">${card.label}</span>`;

  if (prePlaced) {
    slotEl.classList.add('slot--pre-placed');
  } else {
    slotEl.classList.add('slot--filled');
  }
}

function distributeCards() {
  [1,2,3,4].forEach((zone) => {
    ZONE_INITIAL_CARDS[zone].forEach((cardId) => {
      zoneCards[zone].add(cardId);
    });
    renderZoneCards(zone);
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   RENDER CARDS IN ZONE
═══════════════════════════════════════════════════════════════════════════ */

function renderZoneCards(zone) {
  const container = $(`cards${zone}`);
  if (!container) return;
  container.innerHTML = '';

  zoneCards[zone].forEach((cardId) => {
    const card = CARD_DATA.find((c) => c.id === cardId);
    if (!card) return;

    const wrap = $el('div', 'card');
    wrap.dataset.cardId = cardId;
    wrap.dataset.zone   = zone;
    wrap.style.background  = `radial-gradient(circle at 35% 35%, ${card.bg.replace('0.18', '0.30')}, ${card.bg})`;
    wrap.style.borderColor = card.color + '55';

    const iconEl  = $el('div', 'card__icon');
    iconEl.textContent = card.emoji;

    const labelEl = $el('div', 'card__label');
    labelEl.textContent = card.label;

    // Action bar (hidden until selected)
    const actions = $el('div', 'card-actions');
    actions.setAttribute('hidden', '');
    actions.innerHTML = `
      <button class="card-action-btn" data-action="place">📌 Platzieren</button>
      <button class="card-action-btn" data-action="pass">→ Weitergeben</button>`;

    wrap.appendChild(iconEl);
    wrap.appendChild(labelEl);
    wrap.appendChild(actions);

    // Pointer interactions
    wrap.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (gamePhase !== 'playing') return;
      onCardTap(cardId, zone, wrap);
    });

    actions.querySelector('[data-action="place"]').addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (gamePhase !== 'playing') return;
      showSlotHighlights();
    });

    actions.querySelector('[data-action="pass"]').addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (gamePhase !== 'playing') return;
      openPassModal(cardId, zone);
    });

    container.appendChild(wrap);
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   CARD SELECTION
═══════════════════════════════════════════════════════════════════════════ */

function onCardTap(cardId, zone, cardEl) {
  // Deselect if same card tapped again
  if (selectedCard && selectedCard.cardId === cardId) {
    deselectCard();
    return;
  }

  // Deselect previous selection
  deselectCard();

  selectedCard = { cardId, fromZone: zone };
  cardEl.classList.add('card--selected');
  cardEl.querySelector('.card-actions')?.removeAttribute('hidden');
}

function deselectCard() {
  if (!selectedCard) return;

  // Remove selected state from all cards globally
  document.querySelectorAll('.card--selected').forEach((el) => {
    el.classList.remove('card--selected');
    el.querySelector('.card-actions')?.setAttribute('hidden', '');
  });

  selectedCard = null;
}

function showSlotHighlights() {
  // Pulse empty slots to hint the player can tap them
  document.querySelectorAll('.slot[data-empty="true"]').forEach((sl) => {
    sl.style.borderColor = 'rgba(255,255,255,0.45)';
    sl.style.background  = 'rgba(255,255,255,0.06)';
    setTimeout(() => {
      sl.style.borderColor = '';
      sl.style.background  = '';
    }, 1200);
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   SLOT PLACEMENT
═══════════════════════════════════════════════════════════════════════════ */

function onSlotTap(slotId) {
  if (gamePhase !== 'playing') return;
  if (!selectedCard) {
    // Pulse hint: select a card first
    flashMessage('Wähle zuerst eine Karte aus!');
    return;
  }

  const state  = slotState[slotId];
  if (state.filled) return; // slot already occupied

  const slotDef = SLOT_DEF.find((s) => s.slotId === slotId);
  if (!slotDef) return;

  const { cardId, fromZone } = selectedCard;
  const correct = (slotDef.cardId === cardId);

  const slotEl = document.querySelector(`.slot[data-slot-id="${slotId}"]`);

  if (correct) {
    // Place card permanently
    const card = CARD_DATA.find((c) => c.id === cardId);
    slotState[slotId].cardId  = cardId;
    slotState[slotId].filled  = true;

    fillSlot(slotEl, card, false);

    // Remove card from its zone
    zoneCards[fromZone].delete(cardId);
    renderZoneCards(fromZone);

    deselectCard();
    checkWin();
  } else {
    // Wrong – shake the slot
    slotEl?.classList.add('slot--wrong');
    setTimeout(() => slotEl?.classList.remove('slot--wrong'), 450);
    flashMessage('Das passt hier nicht – kommuniziert weiter! 🤔');
  }
}

/* ── Win check ──────────────────────────────────────────────────────────── */
function checkWin() {
  const allFilled = SLOT_DEF.every(({ slotId }) => slotState[slotId].filled);
  if (!allFilled) return;

  gamePhase = 'win';
  window.TaurusAudio?.playKey('perspektiven-spiegel', 'game_win');
  setTimeout(() => {
    const winScreen = $('phaseWin');
    winScreen?.classList.remove('phase-screen--hidden');
  }, 600);
}

/* ═══════════════════════════════════════════════════════════════════════════
   PASS-CARD MODAL
═══════════════════════════════════════════════════════════════════════════ */

function openPassModal(cardId, fromZone) {
  const modal    = $('passModal');
  const btnsWrap = $('passModalBtns');
  if (!modal || !btnsWrap) return;

  btnsWrap.innerHTML = '';

  const ZONE_LABELS = { 1: 'Spieler 1', 2: 'Spieler 2', 3: 'Spieler 3', 4: 'Spieler 4' };
  const ZONE_COLORS = { 1: '#3b82f6',   2: '#8b5cf6',   3: '#14b8a6',   4: '#f59e0b'   };

  [1,2,3,4].forEach((targetZone) => {
    if (targetZone === fromZone) return; // can't pass to yourself

    const btn = $el('button', 'pass-modal__btn');
    btn.textContent = ZONE_LABELS[targetZone];
    btn.style.borderColor = ZONE_COLORS[targetZone] + '88';
    btn.style.color       = ZONE_COLORS[targetZone];

    btn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      passCard(cardId, fromZone, targetZone);
      closePassModal();
    });

    btnsWrap.appendChild(btn);
  });

  modal.removeAttribute('hidden');
}

function passCard(cardId, fromZone, toZone) {
  zoneCards[fromZone].delete(cardId);
  zoneCards[toZone].add(cardId);
  renderZoneCards(fromZone);
  renderZoneCards(toZone);
  deselectCard();
  flashMessage(`Karte an Spieler ${toZone} weitergegeben ✓`);
}

function closePassModal() {
  $('passModal')?.setAttribute('hidden', '');
}

function bindPassModal() {
  $('passModalCancel')?.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    closePassModal();
  });

  $('passModal')?.addEventListener('pointerdown', (e) => {
    if (e.target === $('passModal')) closePassModal();
  });
}

/* ═══════════════════════════════════════════════════════════════════════════
   INTRO / PHASE TRANSITIONS
═══════════════════════════════════════════════════════════════════════════ */

function bindIntro() {
  $('startGameBtn')?.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    window.TaurusAudio?.playKey('perspektiven-spiegel', 'game_start');
    startGame();
  });
}

function startGame() {
  $('phaseIntro')?.classList.add('phase-screen--hidden');
  gamePhase = 'playing';
  // Show home button now that the game is active
  $('backBtn')?.classList.remove('back-btn--hidden');
}

/* ═══════════════════════════════════════════════════════════════════════════
   FLASH MESSAGE
═══════════════════════════════════════════════════════════════════════════ */

let flashTimeout = null;

function flashMessage(text) {
  let msg = document.getElementById('flashMsg');
  if (!msg) {
    msg = document.createElement('div');
    msg.id = 'flashMsg';
    msg.style.cssText = `
      position: fixed;
      bottom: 72px;
      left: 50%;
      transform: translateX(-50%);
      z-index: 150;
      background: rgba(20,20,50,0.92);
      border: 1px solid rgba(255,255,255,0.14);
      border-radius: 999px;
      padding: 10px 22px;
      color: #fff;
      font-family: 'Segoe UI', system-ui, sans-serif;
      font-size: clamp(0.78rem, 1.3vw, 0.92rem);
      font-weight: 600;
      pointer-events: none;
      backdrop-filter: blur(8px);
      white-space: nowrap;
      transition: opacity 0.3s;
    `;
    document.body.appendChild(msg);
  }

  msg.textContent = text;
  msg.style.opacity = '1';

  clearTimeout(flashTimeout);
  flashTimeout = setTimeout(() => { msg.style.opacity = '0'; }, 2200);
}
