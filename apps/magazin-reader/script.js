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

   Page layout:
     • Page 1            → single A4 portrait (front cover)
     • Pages 2 .. N-1   → double-page spreads (two A4 side by side)
     • Page N            → single A4 portrait (back cover)

   Magazines are stored in magazines/ and listed in magazines/catalog.json.
   See magazines/README.md for instructions on adding new issues.
═══════════════════════════════════════════════════════════════════════════ */

'use strict';

/* ── PDF.js worker ───────────────────────────────────────────────────────── */
if (typeof pdfjsLib !== 'undefined') {
  pdfjsLib.GlobalWorkerOptions.workerSrc = 'lib/pdf.worker.min.js';
}

/* ── Constants ───────────────────────────────────────────────────────────── */
const CATALOG_URL   = 'magazines/catalog.json';
const FLIP_HALF_MS  = 280; /* must match CSS animation duration */
const TOUCH_BLOCK   = 600; /* ms to suppress synthetic click after pointerdown */

/*
 * PDF.js renders into bitmap canvases. On the eyefactive TAURUS the browser
 * often reports devicePixelRatio = 1 even though the physical 70"+ display
 * needs much more bitmap detail. Therefore we do NOT rely on DPR alone.
 *
 * Render target:
 *   At least 4x CSS resolution per PDF page for sharp 70" display output.
 *   HiDPI browser DPR is also respected when it is higher.
 *
 * Safety cap:
 *   Each canvas is limited to 24 megapixels to avoid GPU upload stalls and
 *   browser canvas limits when four players render pages at the same time.
 */
const PDF_RENDER_QUALITY = 4;
const PDF_MAX_CANVAS_PIXELS = 24_000_000;
const RESIZE_RERENDER_DELAY = 180;

/* ── Per-zone state ──────────────────────────────────────────────────────── */
const zones = {};
[1, 2, 3, 4].forEach((n) => {
  zones[n] = {
    pdfDoc:        null,
    currentSpread: 0,
    spreads:       [],   /* array of spread descriptors built by buildSpreads() */
    totalPages:    0,
    isFlipping:    false,
    mode:          'library', /* 'library' | 'reading' */
    renderSerial:  0,         /* invalidates stale async renders per zone */
    lastAreaW:      0,
    lastAreaH:      0,
  };
});
const ACTIVE_ZONES = (() => {
  const count = window.TaurusRuntime?.getPlayerCount?.();
  if (count === 2) return [1, 2];
  if (count === 3) return [1, 2, 3];
  return [1, 2, 3, 4];
})();

/* Shared catalog loaded once */
let catalog = [];
let resizeTimer = null;

/* ── Utility ─────────────────────────────────────────────────────────────── */

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Render one PDF page sharply into a canvas.
 *
 * The canvas is displayed at CSS size (`cssViewport`) but rendered internally
 * at high resolution for sharpness on large displays.
 */
async function renderPdfPageToCanvas(page, canvas, cssViewport) {
  const cssW = Math.max(1, Math.floor(cssViewport.width));
  const cssH = Math.max(1, Math.floor(cssViewport.height));

  let quality = Math.max(PDF_RENDER_QUALITY, window.devicePixelRatio || 1);
  if (window.visualViewport?.scale) {
    quality = Math.max(quality, (window.devicePixelRatio || 1) * window.visualViewport.scale);
  }

  let renderW = Math.floor(cssW * quality);
  let renderH = Math.floor(cssH * quality);

  const pixelCount = renderW * renderH;
  if (pixelCount > PDF_MAX_CANVAS_PIXELS) {
    const safeScale = Math.sqrt(PDF_MAX_CANVAS_PIXELS / pixelCount);
    quality *= safeScale;
    renderW = Math.floor(cssW * quality);
    renderH = Math.floor(cssH * quality);
  }

  const renderViewport = page.getViewport({ scale: cssViewport.scale * quality });
  const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });

  canvas.width  = Math.max(1, Math.floor(renderViewport.width));
  canvas.height = Math.max(1, Math.floor(renderViewport.height));

  canvas.style.width  = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  canvas.style.imageRendering = 'auto';
  canvas.style.transform = 'translateZ(0)';
  canvas.style.backfaceVisibility = 'hidden';

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  await page.render({
    canvasContext: ctx,
    viewport: renderViewport,
    intent: 'display',
    background: 'rgb(255,255,255)',
  }).promise;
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

/* ── Spread calculation ──────────────────────────────────────────────────── */

/**
 * Build an ordered list of "spreads" for a magazine with `totalPages` pages.
 *
 * Each spread is an object with:
 *   { type: 'single', pages: [n] }          – one A4 page (cover / back cover)
 *   { type: 'spread', pages: [left, right] } – two A4 pages side by side
 *
 * Rules:
 *   • Page 1  is always a single (front cover).
 *   • Page N  is always a single (back cover), when N > 1.
 *   • All inner pages (2 … N-1) are paired as consecutive double-page spreads.
 *   • If there is an odd number of inner pages, the last inner page is shown
 *     as a single (no blank right side is added).
 */
function buildSpreads(totalPages) {
  const spreads = [];
  if (totalPages <= 0) return spreads;

  /* Front cover */
  spreads.push({ type: 'single', pages: [1] });

  if (totalPages === 1) return spreads;

  /* Inner pages as double spreads */
  let p = 2;
  const lastInner = totalPages - 1;
  while (p <= lastInner) {
    if (p + 1 <= lastInner) {
      spreads.push({ type: 'spread', pages: [p, p + 1] });
      p += 2;
    } else {
      /* Lone inner page (odd count of inner pages) */
      spreads.push({ type: 'single', pages: [p] });
      p += 1;
    }
  }

  /* Back cover */
  spreads.push({ type: 'single', pages: [totalPages] });

  return spreads;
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
        <div class="flip-pages" id="flip-pages-${n}">
          <canvas class="flip-canvas"           id="flip-canvas-left-${n}"></canvas>
          <canvas class="flip-canvas flip-canvas--right" id="flip-canvas-right-${n}"></canvas>
        </div>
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
  window.TaurusAudio?.playKey('magazin-reader', 'open_magazine');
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
  z.pdfDoc        = null;
  z.currentSpread = 0;
  z.spreads       = [];
  z.totalPages    = 0;
  z.isFlipping    = false;
  z.renderSerial += 1;

  try {
    const url    = `magazines/${mag.file}`;
    const pdfDoc = await pdfjsLib.getDocument(url).promise;
    z.pdfDoc     = pdfDoc;
    z.totalPages = pdfDoc.numPages;
    z.spreads    = buildSpreads(z.totalPages);

    hideOverlay(zoneNum);
    updatePageCounter(zoneNum);
    await renderSpread(zoneNum, 0);
  } catch (err) {
    console.error(`Fehler beim Laden von ${mag.file}:`, err);
    showOverlay(zoneNum, true, `Magazin konnte nicht geladen werden.\n(${mag.file})`);
  }
}

function closeReader(zoneNum) {
  window.TaurusAudio?.playKey('magazin-reader', 'close_magazine');
  const z = zones[zoneNum];
  z.mode       = 'library';
  z.pdfDoc     = null;
  z.isFlipping = false;
  z.renderSerial += 1;

  document.getElementById(`view-reader-${zoneNum}`).classList.add('zone__view--hidden');
  document.getElementById(`view-library-${zoneNum}`).classList.remove('zone__view--hidden');
}

/* ── Spread rendering ────────────────────────────────────────────────────── */

/**
 * Render the spread at `spreadIdx` into the two canvas elements of `zoneNum`.
 * For single-page spreads only the left canvas is shown.
 * For double-page spreads both canvases are shown side by side.
 */
async function renderSpread(zoneNum, spreadIdx) {
  const z = zones[zoneNum];
  if (!z.pdfDoc) return;

  const renderId = ++z.renderSerial;
  const spread = z.spreads[spreadIdx];
  if (!spread) return;

  const area        = document.getElementById(`flip-area-${zoneNum}`);
  const canvasLeft  = document.getElementById(`flip-canvas-left-${zoneNum}`);
  const canvasRight = document.getElementById(`flip-canvas-right-${zoneNum}`);
  if (!area || !canvasLeft || !canvasRight) return;

  const areaRect = area.getBoundingClientRect();
  const areaW = Math.max(1, Math.floor(areaRect.width  || area.clientWidth  || 400));
  const areaH = Math.max(1, Math.floor(areaRect.height || area.clientHeight || 300));
  z.lastAreaW = areaW;
  z.lastAreaH = areaH;

  if (spread.type === 'single') {
    /* Hide right canvas */
    canvasRight.style.display = 'none';

    const page     = await z.pdfDoc.getPage(spread.pages[0]);
    if (renderId !== z.renderSerial || !z.pdfDoc) return;

    const unscaled = page.getViewport({ scale: 1 });
    const scale    = Math.min(areaW / unscaled.width, areaH / unscaled.height) * 0.985;
    const viewport = page.getViewport({ scale });

    await renderPdfPageToCanvas(page, canvasLeft, viewport);

  } else {
    /* Show right canvas – each page gets roughly half the available width */
    canvasRight.style.display = 'block';

    const gap   = 3; /* px – matches CSS gap on .flip-pages */
    const halfW = Math.floor((areaW - gap) / 2);

    /* Use the left page's aspect ratio to compute a shared scale */
    const pageLeft = await z.pdfDoc.getPage(spread.pages[0]);
    if (renderId !== z.renderSerial || !z.pdfDoc) return;

    const unscaled = pageLeft.getViewport({ scale: 1 });
    const scale    = Math.min(halfW / unscaled.width, areaH / unscaled.height) * 0.985;
    const vpLeft   = pageLeft.getViewport({ scale });

    await renderPdfPageToCanvas(pageLeft, canvasLeft, vpLeft);
    if (renderId !== z.renderSerial || !z.pdfDoc) return;

    const pageRight = await z.pdfDoc.getPage(spread.pages[1]);
    if (renderId !== z.renderSerial || !z.pdfDoc) return;

    const vpRight = pageRight.getViewport({ scale });
    await renderPdfPageToCanvas(pageRight, canvasRight, vpRight);
  }
}

function scheduleReaderRerender() {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => {
    [1, 2, 3, 4].forEach((zoneNum) => {
      const z = zones[zoneNum];
      if (z.mode !== 'reading' || !z.pdfDoc || z.isFlipping) return;

      const area = document.getElementById(`flip-area-${zoneNum}`);
      if (!area) return;

      const rect = area.getBoundingClientRect();
      const areaW = Math.max(1, Math.floor(rect.width  || area.clientWidth  || 0));
      const areaH = Math.max(1, Math.floor(rect.height || area.clientHeight || 0));
      if (areaW === z.lastAreaW && areaH === z.lastAreaH) return;

      renderSpread(zoneNum, z.currentSpread);
    });
  }, RESIZE_RERENDER_DELAY);
}

function updatePageCounter(zoneNum) {
  const z  = zones[zoneNum];
  const el = document.getElementById(`reader-pages-${zoneNum}`);
  if (!el) return;

  const spread = z.spreads[z.currentSpread];
  if (!spread) { el.textContent = ''; return; }

  const total = z.totalPages;
  if (spread.type === 'single') {
    el.textContent = `${spread.pages[0]} / ${total}`;
  } else {
    el.textContent = `${spread.pages[0]}–${spread.pages[1]} / ${total}`;
  }
}

/* ── Page-flip navigation ────────────────────────────────────────────────── */

async function flipPage(zoneNum, direction) {
  const z = zones[zoneNum];
  if (z.isFlipping || !z.pdfDoc) return;

  const newSpread = z.currentSpread + (direction === 'next' ? 1 : -1);
  if (newSpread < 0 || newSpread >= z.spreads.length) return;

  z.isFlipping = true;

  const wrapper  = document.getElementById(`flip-wrapper-${zoneNum}`);
  const outClass = `flip-wrapper--out-${direction}`;
  const inClass  = `flip-wrapper--in-${direction}`;

  /* First half: current spread folds away */
  wrapper.classList.add(outClass);
  await delay(FLIP_HALF_MS);
  wrapper.classList.remove(outClass);

  /* Swap content at the invisible midpoint */
  z.currentSpread = newSpread;
  updatePageCounter(zoneNum);
  await renderSpread(zoneNum, newSpread);

  if (z.mode !== 'reading' || z.currentSpread !== newSpread) {
    z.isFlipping = false;
    return;
  }

  /* Second half: new spread unfolds in */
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
      const rect = area.getBoundingClientRect();
      const tapX = e.clientX - rect.left;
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
  window.TaurusAudio?.playKey('magazin-reader', 'intro');
  if (typeof pdfjsLib === 'undefined') {
    console.error(
      'PDF.js wurde nicht geladen. Bitte lib/pdf.min.js und ' +
      'lib/pdf.worker.min.js herunterladen (siehe lib/README.md).'
    );
  }

  await loadCatalog();
  ACTIVE_ZONES.forEach(buildZone);

  window.addEventListener('resize', scheduleReaderRerender);
  window.visualViewport?.addEventListener('resize', scheduleReaderRerender);
}

document.addEventListener('DOMContentLoaded', init);
