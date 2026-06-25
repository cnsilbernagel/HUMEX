'use strict';

const PLAYER_COUNT = (() => {
  const fromRuntime = window.TaurusRuntime?.getPlayerCount?.();
  const parsed = Number.isInteger(fromRuntime)
    ? fromRuntime
    : parseInt(localStorage.getItem('taurus_players'), 10);
  return parsed === 2 || parsed === 3 || parsed === 4 ? parsed : 4;
})();

const PLAYERS = [
  { id: 1, rotated: false, color: '#3b82f6' },
  { id: 2, rotated: false, color: '#8b5cf6' },
  { id: 3, rotated: true, color: '#14b8a6' },
  { id: 4, rotated: true, color: '#f59e0b' },
].filter((p) => p.id <= PLAYER_COUNT);

const LEVELS = [
  {
    word: 'Maluma',
    text: 'Zeichnet das Wort so, wie es sich für euch anhört.',
    discuss: 'Wie weich oder rund klingt „Maluma“ für euch – und warum?',
  },
  {
    word: 'Takete',
    text: 'Zeichnet das Wort so, wie es sich für euch anhört.',
    discuss: 'Wie kantig, schnell oder rhythmisch klingt „Takete“ für euch?',
  },
];
const MIN_DRAWING_POINTS = 10;

let currentLevel = 0;
let phase = 'drawing';

const state = {};
PLAYERS.forEach(({ id }) => {
  state[id] = {
    activePointer: null,
    submitted: false,
    points: [],
  };
});

const $id = (id) => document.getElementById(id);

document.addEventListener('DOMContentLoaded', () => {
  initCanvases();
  bindButtons();
  renderLevelUI();
});

function initCanvases() {
  PLAYERS.forEach((player) => {
    const canvas = $id(`canvas${player.id}`);
    if (!canvas) return;
    fitCanvas(canvas);

    canvas.addEventListener('pointerdown', (e) => onDown(e, canvas, player));
    canvas.addEventListener('pointermove', (e) => onMove(e, canvas, player));
    canvas.addEventListener('pointerup', (e) => onUp(e, player));
    canvas.addEventListener('pointercancel', (e) => onUp(e, player));
  });

  window.addEventListener('resize', () => {
    PLAYERS.forEach(({ id }) => {
      const canvas = $id(`canvas${id}`);
      if (!canvas) return;
      fitCanvas(canvas);
      redraw(id);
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

function eventToPoint(e, canvas, rotated) {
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
  if (phase !== 'drawing') return;
  const ps = state[player.id];
  if (ps.submitted || ps.activePointer !== null) return;

  e.preventDefault();
  ps.activePointer = e.pointerId;
  canvas.setPointerCapture(e.pointerId);

  if (ps.points.length && ps.points[ps.points.length - 1] !== null) ps.points.push(null);
  ps.points.push(eventToPoint(e, canvas, player.rotated));
}

function onMove(e, canvas, player) {
  if (phase !== 'drawing') return;
  const ps = state[player.id];
  if (ps.submitted || ps.activePointer !== e.pointerId) return;

  e.preventDefault();
  const pt = eventToPoint(e, canvas, player.rotated);
  const prev = ps.points[ps.points.length - 1];
  ps.points.push(pt);

  if (!prev || prev === null) return;

  const ctx = canvas.getContext('2d');
  ctx.beginPath();
  ctx.strokeStyle = player.color;
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.moveTo(prev.x, prev.y);
  ctx.lineTo(pt.x, pt.y);
  ctx.stroke();
}

function onUp(e, player) {
  const ps = state[player.id];
  if (ps.activePointer !== e.pointerId) return;
  ps.activePointer = null;
}

function bindButtons() {
  PLAYERS.forEach(({ id }) => {
    $id(`clear${id}`)?.addEventListener('click', () => clearDrawing(id));
    $id(`submit${id}`)?.addEventListener('click', () => submitDrawing(id));
  });

  $id('nextBtn')?.addEventListener('click', nextStep);
  $id('restartBtn')?.addEventListener('click', () => {
    const restart = () => {
      currentLevel = 0;
      $id('discussionOverlay').hidden = true;
      renderLevelUI();
    };
    if (window.TaurusRuntime?.runScreenTransition) window.TaurusRuntime.runScreenTransition(restart);
    else restart();
  });
}

function clearDrawing(id) {
  if (phase !== 'drawing') return;
  const ps = state[id];
  if (ps.submitted) return;
  ps.points = [];
  redraw(id);
  setStatus(id, 'Zeichne frei und reiche dann ein.');
}

function redraw(id) {
  const canvas = $id(`canvas${id}`);
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.restore();

  const ps = state[id];
  let prev = null;
  ctx.beginPath();
  ctx.strokeStyle = PLAYERS.find((p) => p.id === id)?.color || '#fff';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ps.points.forEach((p) => {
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

function submitDrawing(id) {
  if (phase !== 'drawing') return;
  const ps = state[id];
  const pointCount = ps.points.filter(Boolean).length;
  if (pointCount < MIN_DRAWING_POINTS) {
    setStatus(id, 'Bitte erst etwas zeichnen, dann einreichen.');
    return;
  }

  ps.submitted = true;
  const submitBtn = $id(`submit${id}`);
  const clearBtn = $id(`clear${id}`);
  if (submitBtn) submitBtn.disabled = true;
  if (clearBtn) clearBtn.disabled = true;
  setStatus(id, 'Eingereicht ✓');

  if (PLAYERS.every((p) => state[p.id].submitted)) {
    showDiscussion();
  }
}

function setStatus(id, text) {
  const el = $id(`status${id}`);
  if (el) el.textContent = text;
}

function renderLevelUI() {
  const level = LEVELS[currentLevel];
  $id('ksLevel').textContent = `Runde ${currentLevel + 1} / ${LEVELS.length}`;
  $id('ksWord').textContent = level.word;
  $id('ksText').textContent = level.text;

  PLAYERS.forEach(({ id }) => {
    state[id].submitted = false;
    state[id].activePointer = null;
    state[id].points = [];
    setStatus(id, 'Zeichne frei und reiche dann ein.');

    const submitBtn = $id(`submit${id}`);
    const clearBtn = $id(`clear${id}`);
    if (submitBtn) submitBtn.disabled = false;
    if (clearBtn) clearBtn.disabled = false;

    redraw(id);
  });

  phase = 'drawing';
}

function showDiscussion() {
  phase = 'discussion';
  const level = LEVELS[currentLevel];
  $id('discussionTitle').textContent = `Diskussion · ${level.word}`;
  $id('discussionText').textContent = `${level.discuss} Sprecht kurz miteinander und tippt dann auf „Weiter“.`;

  const nextBtn = $id('nextBtn');
  const restartBtn = $id('restartBtn');
  const menuBtn = $id('menuBtn');
  if (!nextBtn) return;
  if (restartBtn) restartBtn.hidden = true;
  if (menuBtn) menuBtn.hidden = true;
  nextBtn.textContent = currentLevel < LEVELS.length - 1 ? 'Weiter zur nächsten Runde' : 'Spiel abschließen';
  nextBtn.hidden = false;

  $id('discussionOverlay').hidden = false;
}

function nextStep() {
  $id('discussionOverlay').hidden = true;

  if (phase === 'finished') {
    currentLevel = 0;
    renderLevelUI();
    return;
  }

  if (currentLevel < LEVELS.length - 1) {
    currentLevel += 1;
    renderLevelUI();
    return;
  }

  phase = 'finished';
  $id('discussionTitle').textContent = 'Danke fürs Mitspielen!';
  $id('discussionText').textContent = 'Es gibt hier kein richtig oder falsch – wichtig ist euer Austausch über eure Zeichnungen.';
  $id('nextBtn').hidden = true;
  $id('restartBtn').hidden = false;
  $id('menuBtn').hidden = false;
  $id('discussionOverlay').hidden = false;
}
