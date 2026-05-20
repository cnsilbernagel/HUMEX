'use strict';

const PLAYER_COUNT = (() => {
  const fromRuntime = window.TaurusRuntime?.getPlayerCount?.();
  const parsed = Number.isInteger(fromRuntime) ? fromRuntime : parseInt(localStorage.getItem('taurus_players'), 10);
  return parsed === 2 || parsed === 3 || parsed === 4 ? parsed : 4;
})();

const PLAYERS = [
  { id: 1, rotated: false },
  { id: 2, rotated: false },
  { id: 3, rotated: true },
  { id: 4, rotated: true },
].filter((p) => p.id <= PLAYER_COUNT);

const COLORS = [
  { name: 'ROT', value: '#ef4444' },
  { name: 'BLAU', value: '#3b82f6' },
  { name: 'GRÜN', value: '#22c55e' },
  { name: 'GELB', value: '#eab308' },
];

const TOTAL_ROUNDS = 12;
const ROUND_MS = 5000;

let round = 0;
let roundState = null;
let roundStart = 0;
let timer = null;

const stats = {};
PLAYERS.forEach(({ id }) => {
  stats[id] = { correct: 0, total: 0, reactionSum: 0, answered: false };
});

const $id = (id) => document.getElementById(id);

function randomPrompt() {
  const word = COLORS[Math.floor(Math.random() * COLORS.length)];
  const isMatch = Math.random() < 0.5;
  const ink = isMatch ? word : COLORS.filter((c) => c.name !== word.name)[Math.floor(Math.random() * (COLORS.length - 1))];
  return { word: word.name, color: ink.value, isMatch };
}

function buildZone(player) {
  const zone = $id(`zone${player.id}`);
  if (!zone) return;
  zone.innerHTML = `
    <div class="player">Spieler ${player.id}</div>
    <div class="word" id="word${player.id}">--</div>
    <div class="zone-actions">
      <button class="zone-btn" id="match${player.id}" type="button">Passt</button>
      <button class="zone-btn zone-btn--ghost" id="mismatch${player.id}" type="button">Passt nicht</button>
    </div>
    <div class="zone-status" id="status${player.id}">Warte auf Runde…</div>
  `;

  $id(`match${player.id}`)?.addEventListener('click', () => submit(player.id, true));
  $id(`mismatch${player.id}`)?.addEventListener('click', () => submit(player.id, false));
}

function setZonePrompt(playerId, prompt) {
  const wordEl = $id(`word${playerId}`);
  const statusEl = $id(`status${playerId}`);
  if (wordEl) {
    wordEl.textContent = prompt.word;
    wordEl.style.color = prompt.color;
  }
  if (statusEl) statusEl.textContent = 'Tippe so schnell wie möglich.';
  stats[playerId].answered = false;
}

function setZoneLocked(playerId, text) {
  const statusEl = $id(`status${playerId}`);
  if (statusEl) statusEl.textContent = text;
}

function startRound() {
  if (round >= TOTAL_ROUNDS) return finishGame();
  round += 1;
  roundState = {};
  PLAYERS.forEach(({ id }) => {
    const prompt = randomPrompt();
    roundState[id] = { ...prompt, answered: false };
    setZonePrompt(id, prompt);
  });

  $id('roundInfo').textContent = `Runde ${round} / ${TOTAL_ROUNDS}`;
  roundStart = performance.now();
  clearInterval(timer);
  timer = setInterval(updateTimer, 50);
}

function updateTimer() {
  const left = Math.max(0, ROUND_MS - (performance.now() - roundStart));
  $id('roundTimer').textContent = `${(left / 1000).toFixed(1)}s`;
  if (left <= 0) {
    clearInterval(timer);
    evaluateRound();
  }
}

function submit(playerId, answerMatch) {
  if (!roundState || roundState[playerId].answered) return;
  const item = roundState[playerId];
  item.answered = true;

  const rt = performance.now() - roundStart;
  const correct = answerMatch === item.isMatch;
  stats[playerId].total += 1;
  if (correct) {
    stats[playerId].correct += 1;
    stats[playerId].reactionSum += rt;
  }

  setZoneLocked(playerId, correct ? 'Richtig ✓' : 'Falsch ✗');
  if (PLAYERS.every((p) => roundState[p.id].answered)) {
    clearInterval(timer);
    evaluateRound();
  }
}

function evaluateRound() {
  PLAYERS.forEach(({ id }) => {
    if (!roundState[id].answered) {
      stats[id].total += 1;
      setZoneLocked(id, 'Zeit abgelaufen');
    }
  });

  setTimeout(startRound, 900);
}

function finishGame() {
  $id('roundTimer').textContent = 'Fertig';
  const ranked = PLAYERS.map(({ id }) => {
    const s = stats[id];
    const accuracy = s.total ? Math.round((s.correct / s.total) * 100) : 0;
    const avgRt = s.correct ? Math.round(s.reactionSum / s.correct) : null;
    return { id, accuracy, avgRt };
  }).sort((a, b) => (b.accuracy - a.accuracy) || ((a.avgRt ?? 999999) - (b.avgRt ?? 999999)));

  $id('resultGrid').innerHTML = ranked.map((r, i) => `
    <div class="result-item">
      <span>${i + 1}. Spieler ${r.id}</span>
      <span>${r.accuracy}% · ${r.avgRt === null ? '–' : `${r.avgRt}ms`}</span>
    </div>
  `).join('');

  $id('resultOverlay').hidden = false;
}

function init() {
  PLAYERS.forEach(buildZone);
  $id('restartBtn')?.addEventListener('click', () => location.reload());
  startRound();
}

document.addEventListener('DOMContentLoaded', init);
