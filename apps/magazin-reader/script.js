/* ═══════════════════════════════════════════════════════════════════════════
   Magazin Reader – TAURUS / eyefactive AppSuite
   Magazine archive for 4 simultaneous players on the TAURUS touch table.

   Each of the 4 zones holds an independent magazine reader:
     Zone 1 (bottom-right, 0°)  → Spieler 1
     Zone 2 (bottom-left,  0°)  → Spieler 2
     Zone 3 (top-right,  180°)  → Spieler 3
     Zone 4 (top-left,   180°)  → Spieler 4

   Flow per zone:
     1. Library view  – scrollable list of magazines from catalog.json
     2. Reader view   – PDF rendered via PDF.js, page-flip animation on swipe/tap

   Magazines are stored in magazines/ and listed in magazines/catalog.json.
   See magazines/README.md for instructions on adding new issues.
═══════════════════════════════════════════════════════════════════════════ */

'use strict';

/* ── PDF.js worker ───────────────────────────────────────────────────────── */
if (typeof pdfjsLib !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
}

/* ── Constants ───────────────────────────────────────────────────────────── */
const CATALOG_URL   = 'magazines/catalog.json';
const FLIP_HALF_MS  = 280; /* must match CSS animation duration */
const TOUCH_BLOCK   = 600; /* ms to suppress synthetic click after pointerdown */

/* Book-spine colours for the centre shelf (cycles if >8 issues) */
const SPINE_COLORS = [
  'linear-gradient(to bottom, #3b82f6, #1d4ed8)',
  'linear-gradient(to bottom, #8b5cf6, #6d28d9)',
  'linear-gradient(to bottom, #14b8a6, #0f766e)',
  'linear-gradient(to bottom, #f59e0b, #b45309)',
  'linear-gradient(to bottom, #ec4899, #9d174d)',
  'linear-gradient(to bottom, #10b981, #065f46)',
  'linear-gradient(to bottom, #f97316, #9a3412)',
  'linear-gradient(to bottom, #6366f1, #3730a3)',
];

/* ── Per-zone state ──────────────────────────────────────────────────────── */
const zones = {};
[1, 2, 3, 4].forEach((n) => {
  zones[n] = {
    pdfDoc:      null,
    currentPage: 1,
    totalPages:  0,
    isFlipping:  false,
    mode:        'library', /* 'library' | 'reading' */
  };
});

/* Shared catalog loaded once */
let catalog = [];

/* ── Utility ─────────────────────────────────────────────────────────────── */

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Attach a tap handler that fires immediately on pointerdown (touch/pen)
 * and falls back to click for mouse/keyboard, suppressing double-fire.
 */
function onTap(el, handler) {
  let pending = false;
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    pending = true;
    handler(e);
    setTimeout(() => { pending = false; }, TOUCH_BLOCK);
  });
  el.addEventListener('click', (e) => {
    if (pending) { pending = false; return; }
    handler(e);
  });
}

/* ── Catalog loading ─────────────────────────────────────────────────────── */

async function loadCatalog() {
  try {
    const res = await fetch(CATALOG_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    /* Sort descending by year */
    catalog = data.slice().sort((a, b) => b.year - a.year);
  } catch (err) {
    console.error('Katalog konnte nicht geladen werden:', err);
    catalog = [];
  }
}

/* ── Centre bookshelf ────────────────────────────────────────────────────── */

function buildBookshelf() {
  const shelf    = document.getElementById('bookshelf');
  const hintEl   = document.getElementById('archiveHint');
  if (!shelf) return;

  shelf.innerHTML = '';

  if (catalog.length === 0) {
    hintEl.textContent = 'Keine Magazine im Katalog. Siehe magazines/README.md.';
    return;
  }

  catalog.forEach((mag, i) => {
    const spine = document.createElement('div');
    spine.className = 'book-spine';
    spine.style.background = SPINE_COLORS[i % SPINE_COLORS.length];
    spine.title = mag.title;

    const yearEl = document.createElement('span');
    yearEl.className = 'book-spine__year';
    yearEl.textContent = String(mag.year);
    spine.appendChild(yearEl);
    shelf.appendChild(spine);
  });

  hintEl.textContent =
    catalog.length === 1
      ? '1 Ausgabe verfügbar – wähle in deiner Zone aus'
      : `${catalog.length} Ausgaben verfügbar – wähle in deiner Zone aus`;
}

/* ── Zone DOM builder ────────────────────────────────────────────────────── */

function buildZone(n) {
  const zone = document.getElementById(`zone-${n}`);
  if (!zone) return;

  /* ── Library view ── */
  const libView = document.createElement('div');
  libView.className = 'zone__view zone__view--library';
  libView.id = `view-library-${n}`;

  libView.innerHTML = `
    <div class="zone__header">
      <span class="zone__num">${n}</span>
      <div class="zone__title-wrap">
        <h2 class="zone__title">Spieler ${n}</h2>
        <p class="zone__hint">Magazin auswählen</p>
      </div>
    </div>
    <div class="zone__library-body" id="lib-body-${n}"></div>
  `;

  /* ── Reader view ── */
  const readerView = document.createElement('div');
  readerView.className = 'zone__view zone__view--reader zone__view--hidden';
  readerView.id = `view-reader-${n}`;

  readerView.innerHTML = `
    <div class="zone__reader-header">
      <button class="reader-back-btn" id="reader-back-${n}" type="button"
              aria-label="Zurück zur Bibliothek">◀ Bibliothek</button>
      <span class="reader-mag-title" id="reader-title-${n}"></span>
      <span class="reader-page-counter" id="reader-pages-${n}"></span>
    </div>
    <div class="flip-area" id="flip-area-${n}">
      <div class="flip-wrapper" id="flip-wrapper-${n}">
        <canvas class="flip-canvas" id="flip-canvas-${n}"></canvas>
      </div>
      <!-- Loading / error overlay -->
      <div class="flip-overlay" id="flip-overlay-${n}">
        <div class="flip-overlay__spinner"></div>
        <p class="flip-overlay__text">Magazin wird geladen …</p>
      </div>
      <!-- Tap-hint arrows -->
      <span class="flip-tap-prev" aria-hidden="true">‹</span>
      <span class="flip-tap-next" aria-hidden="true">›</span>
    </div>
  `;

  zone.appendChild(libView);
  zone.appendChild(readerView);

  /* Fill library with magazine cards */
  fillLibrary(n);

  /* Wire reader-back button */
  onTap(document.getElementById(`reader-back-${n}`), () => closeReader(n));

  /* Wire flip-area for swipe and tap navigation */
  wireFlipArea(n);
}

/* ── Library fill ────────────────────────────────────────────────────────── */

function fillLibrary(n) {
  const body = document.getElementById(`lib-body-${n}`);
  if (!body) return;

  body.innerHTML = '';

  if (catalog.length === 0) {
    body.innerHTML = `
      <div class="library-empty">
        <div class="library-empty__icon">📭</div>
        <p class="library-empty__text">
          Keine Magazine gefunden.<br>
          Bitte füge PDFs zu<br><em>magazines/catalog.json</em> hinzu.
        </p>
      </div>`;
    return;
  }

  catalog.forEach((mag) => {
    const card = document.createElement('div');
    card.className = 'mag-card';
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.innerHTML = `
      <div class="mag-card__spine" aria-hidden="true"></div>
      <div class="mag-card__info">
        <div class="mag-card__year">${mag.year}</div>
        <div class="mag-card__title">${mag.title}</div>
      </div>
      <span class="mag-card__arrow" aria-hidden="true">›</span>
    `;
    onTap(card, () => openMagazine(n, mag));
    body.appendChild(card);
  });
}

/* ── Open / close magazine ───────────────────────────────────────────────── */

async function openMagazine(zoneNum, mag) {
  const z = zones[zoneNum];
  if (z.mode === 'reading') return;

  /* Switch to reader view */
  document.getElementById(`view-library-${zoneNum}`).classList.add('zone__view--hidden');
  document.getElementById(`view-reader-${zoneNum}`).classList.remove('zone__view--hidden');
  z.mode = 'reading';

  /* Update header */
  document.getElementById(`reader-title-${zoneNum}`).textContent = mag.title;
  document.getElementById(`reader-pages-${zoneNum}`).textContent = '';

  /* Show loading overlay */
  showOverlay(zoneNum, false, 'Magazin wird geladen …');

  /* Reset state */
  z.pdfDoc      = null;
  z.currentPage = 1;
  z.totalPages  = 0;
  z.isFlipping  = false;

  try {
    const url    = `magazines/${mag.file}`;
    const pdfDoc = await pdfjsLib.getDocument(url).promise;
    z.pdfDoc     = pdfDoc;
    z.totalPages = pdfDoc.numPages;

    hideOverlay(zoneNum);
    updatePageCounter(zoneNum);
    await renderPage(zoneNum, 1);
  } catch (err) {
    console.error(`Fehler beim Laden von ${mag.file}:`, err);
    showOverlay(zoneNum, true, `Magazin konnte nicht geladen werden.\n(${mag.file})`);
  }
}

function closeReader(zoneNum) {
  const z = zones[zoneNum];
  z.mode      = 'library';
  z.pdfDoc    = null;
  z.isFlipping = false;

  document.getElementById(`view-reader-${zoneNum}`).classList.add('zone__view--hidden');
  document.getElementById(`view-library-${zoneNum}`).classList.remove('zone__view--hidden');
}

/* ── Page rendering ──────────────────────────────────────────────────────── */

async function renderPage(zoneNum, pageNum) {
  const z = zones[zoneNum];
  if (!z.pdfDoc) return;

  const area   = document.getElementById(`flip-area-${zoneNum}`);
  const canvas = document.getElementById(`flip-canvas-${zoneNum}`);
  if (!area || !canvas) return;

  const page      = await z.pdfDoc.getPage(pageNum);
  const areaW     = area.clientWidth  || 300;
  const areaH     = area.clientHeight || 400;

  /* Scale to fit the flip-area, preserving PDF aspect ratio */
  const unscaled  = page.getViewport({ scale: 1 });
  const scale     = Math.min(areaW / unscaled.width, areaH / unscaled.height) * 0.96;
  const viewport  = page.getViewport({ scale });

  canvas.width  = viewport.width;
  canvas.height = viewport.height;

  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
}

function updatePageCounter(zoneNum) {
  const z    = zones[zoneNum];
  const el   = document.getElementById(`reader-pages-${zoneNum}`);
  if (el) el.textContent = `${z.currentPage} / ${z.totalPages}`;
}

/* ── Page-flip navigation ────────────────────────────────────────────────── */

async function flipPage(zoneNum, direction) {
  const z = zones[zoneNum];
  if (z.isFlipping || !z.pdfDoc) return;

  const newPage = z.currentPage + (direction === 'next' ? 1 : -1);
  if (newPage < 1 || newPage > z.totalPages) return;

  z.isFlipping = true;

  const wrapper = document.getElementById(`flip-wrapper-${zoneNum}`);
  const outClass = `flip-wrapper--out-${direction}`;
  const inClass  = `flip-wrapper--in-${direction}`;

  /* First half: current page folds away */
  wrapper.classList.add(outClass);
  await delay(FLIP_HALF_MS);
  wrapper.classList.remove(outClass);

  /* Swap content at the invisible midpoint */
  z.currentPage = newPage;
  updatePageCounter(zoneNum);
  await renderPage(zoneNum, newPage);

  /* Second half: new page unfolds in */
  wrapper.classList.add(inClass);
  await delay(FLIP_HALF_MS);
  wrapper.classList.remove(inClass);

  z.isFlipping = false;
}

/* ── Swipe / tap detection ───────────────────────────────────────────────── */

function wireFlipArea(zoneNum) {
  const area = document.getElementById(`flip-area-${zoneNum}`);
  if (!area) return;

  /* Track per-pointer start positions to distinguish swipe from tap */
  const starts = new Map();

  area.addEventListener('pointerdown', (e) => {
    starts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });

  area.addEventListener('pointerup', (e) => {
    const start = starts.get(e.pointerId);
    starts.delete(e.pointerId);
    if (!start) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 30) {
      /* Horizontal swipe */
      if (dx < 0) flipPage(zoneNum, 'next');
      else        flipPage(zoneNum, 'prev');
    } else if (Math.abs(dx) < 20 && Math.abs(dy) < 20) {
      /* Short tap: left half = prev, right half = next */
      const rect   = area.getBoundingClientRect();
      const tapX   = e.clientX - rect.left;
      if (tapX < rect.width / 2) flipPage(zoneNum, 'prev');
      else                       flipPage(zoneNum, 'next');
    }
  });

  /* Clean up if pointer leaves the element */
  area.addEventListener('pointercancel', (e) => starts.delete(e.pointerId));
  area.addEventListener('pointerleave',  (e) => starts.delete(e.pointerId));
}

/* ── Overlay helpers ─────────────────────────────────────────────────────── */

function showOverlay(zoneNum, isError, message) {
  const el = document.getElementById(`flip-overlay-${zoneNum}`);
  if (!el) return;
  el.classList.remove('flip-overlay--hidden');

  const spinner = el.querySelector('.flip-overlay__spinner');
  const text    = el.querySelector('.flip-overlay__text');

  if (spinner) spinner.style.display = isError ? 'none' : '';
  if (text)    text.textContent = message;
}

function hideOverlay(zoneNum) {
  const el = document.getElementById(`flip-overlay-${zoneNum}`);
  if (el) el.classList.add('flip-overlay--hidden');
}

/* ── Init ────────────────────────────────────────────────────────────────── */

async function init() {
  if (typeof pdfjsLib === 'undefined') {
    console.error(
      'PDF.js wurde nicht geladen. Internetzugang prüfen oder ' +
      'PDF.js lokal einbinden (siehe magazines/README.md).'
    );
  }

  await loadCatalog();
  buildBookshelf();
  [1, 2, 3, 4].forEach(buildZone);
}

document.addEventListener('DOMContentLoaded', init);
