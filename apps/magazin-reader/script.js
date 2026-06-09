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
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const READER_LABEL = 'Leser';

/* ── Per-zone state ──────────────────────────────────────────────────────── */
const zones = {};
[1, 2, 3, 4].forEach((n) => {
  zones[n] = {
    pdfDoc:        null,
    currentSpread: 0,
    spreads:       [],   /* array of spread descriptors built by buildSpreads() */
    totalPages:    0,
    isFlipping:    false,
    zoomScale:     1,
    panX:          0,
    panY:          0,
    activePointers: new Map(),
    gesture:       null,
    lastTapAt:     0,
    mode:          'library', /* 'library' | 'reading' */
    renderSerial:  0,         /* invalidates stale async renders per zone */
    flipSerial:    0,
    lastAreaW:      0,
    lastAreaH:      0,
  };
});
function getMagazineReaderCount() {
  const count = window.TaurusRuntime?.getPlayerCount?.();
  if (count === 2) return 2;
  if (count !== 4) window.TaurusRuntime?.setPlayerCount?.(4);
  return 4;
}

const ACTIVE_ZONES = (() => {
  return getMagazineReaderCount() === 2 ? [1, 2] : [1, 2, 3, 4];
})();

/* Shared catalog loaded once */
let catalog = [];
let resizeTimer = null;

/* ── Utility ─────────────────────────────────────────────────────────────── */

function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function getFlipAreaRect(zoneNum) {
  const area = document.getElementById(`flip-area-${zoneNum}`);
  if (!area) return null;
  const rect = area.getBoundingClientRect();
  return { area, rect };
}

function getAreaLocalPoint(zoneNum, clientX, clientY) {
  const info = getFlipAreaRect(zoneNum);
  if (!info) return { x: clientX, y: clientY };
  const { rect } = info;
  return {
    x: clientX - rect.left - rect.width / 2,
    y: clientY - rect.top - rect.height / 2,
  };
}

function readerDirection(zoneNum, direction) {
  if (zoneNum < 3) return direction;
  return direction === 'next' ? 'prev' : 'next';
}

function clampPan(zoneNum, panX, panY, zoomScale = zones[zoneNum].zoomScale) {
  const info = getFlipAreaRect(zoneNum);
  if (!info) return { x: panX, y: panY };
  const { rect } = info;
  const overflowX = Math.max(0, (rect.width * zoomScale - rect.width) / 2);
  const overflowY = Math.max(0, (rect.height * zoomScale - rect.height) / 2);
  return {
    x: clamp(panX, -overflowX, overflowX),
    y: clamp(panY, -overflowY, overflowY),
  };
}

function applyZoomTransform(zoneNum) {
  const z = zones[zoneNum];
  const pages = document.getElementById(`flip-pages-${zoneNum}`);
  if (!pages) return;
  const clampedPan = clampPan(zoneNum, z.panX, z.panY, z.zoomScale);
  z.panX = clampedPan.x;
  z.panY = clampedPan.y;
  pages.style.transform = `translate(${z.panX}px, ${z.panY}px) scale(${z.zoomScale})`;
}

function resetZoom(zoneNum) {
  const z = zones[zoneNum];
  z.zoomScale = 1;
  z.panX = 0;
  z.panY = 0;
  z.gesture = null;
  z.activePointers.clear();
  applyZoomTransform(zoneNum);
}

/**
 * Render one PDF page sharply into a canvas.
 *
 * The canvas is displayed at CSS size (`cssViewport`) but rendered internally
 * at high resolution for sharpness on large displays.
 */
async function renderPdfPageToCanvas(page, canvas, cssViewport, shouldApply = () => true) {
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
  const bufferCanvas = document.createElement('canvas');
  const bufferCtx = bufferCanvas.getContext('2d', { alpha: false, desynchronized: true });

  bufferCanvas.width  = Math.max(1, Math.floor(renderViewport.width));
  bufferCanvas.height = Math.max(1, Math.floor(renderViewport.height));
  bufferCtx.setTransform(1, 0, 0, 1, 0, 0);
  bufferCtx.imageSmoothingEnabled = true;
  bufferCtx.imageSmoothingQuality = 'high';
  bufferCtx.clearRect(0, 0, bufferCanvas.width, bufferCanvas.height);
  if (!shouldApply()) return false;

  await page.render({
    canvasContext: bufferCtx,
    viewport: renderViewport,
    intent: 'display',
    background: 'rgb(255,255,255)',
  }).promise;

  if (!shouldApply()) return false;

  const targetCtx = canvas.getContext('2d', { alpha: false, desynchronized: true });
  canvas.width  = bufferCanvas.width;
  canvas.height = bufferCanvas.height;
  canvas.style.width  = `${cssW}px`;
  canvas.style.height = `${cssH}px`;
  canvas.style.imageRendering = 'auto';
  canvas.style.transform = 'translateZ(0)';
  canvas.style.backfaceVisibility = 'hidden';

  targetCtx.setTransform(1, 0, 0, 1, 0, 0);
  targetCtx.imageSmoothingEnabled = true;
  targetCtx.imageSmoothingQuality = 'high';
  targetCtx.clearRect(0, 0, canvas.width, canvas.height);
  targetCtx.drawImage(bufferCanvas, 0, 0);
  return true;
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
        <h2 class="zone__title">${READER_LABEL} ${n}</h2>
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
  applyZoomTransform(n);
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
  z.flipSerial += 1;
  resetZoom(zoneNum);

  try {
    const url    = `magazines/${mag.file}`;
    const pdfDoc = await pdfjsLib.getDocument(url).promise;
    z.pdfDoc     = pdfDoc;
    z.totalPages = pdfDoc.numPages;
    z.spreads    = buildSpreads(z.totalPages);

    const didRender = await renderSpread(zoneNum, 0);
    if (!didRender) throw new Error('Erste Magazinseite konnte nicht gerendert werden.');
    updatePageCounter(zoneNum);
    hideOverlay(zoneNum);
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
  z.flipSerial += 1;
  resetZoom(zoneNum);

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
  if (!z.pdfDoc) return false;

  const renderId = ++z.renderSerial;
  const spread = z.spreads[spreadIdx];
  if (!spread) return false;

  const area        = document.getElementById(`flip-area-${zoneNum}`);
  const canvasLeft  = document.getElementById(`flip-canvas-left-${zoneNum}`);
  const canvasRight = document.getElementById(`flip-canvas-right-${zoneNum}`);
  if (!area || !canvasLeft || !canvasRight) return false;

  const areaRect = area.getBoundingClientRect();
  const areaW = Math.max(1, Math.floor(areaRect.width  || area.clientWidth  || 400));
  const areaH = Math.max(1, Math.floor(areaRect.height || area.clientHeight || 300));
  z.lastAreaW = areaW;
  z.lastAreaH = areaH;

  if (spread.type === 'single') {
    /* Hide right canvas */
    canvasRight.style.display = 'none';

    const page     = await z.pdfDoc.getPage(spread.pages[0]);
    if (renderId !== z.renderSerial || !z.pdfDoc) return false;

    const unscaled = page.getViewport({ scale: 1 });
    const scale    = Math.min(areaW / unscaled.width, areaH / unscaled.height) * 0.985;
    const viewport = page.getViewport({ scale });

    const didRender = await renderPdfPageToCanvas(
      page,
      canvasLeft,
      viewport,
      () => renderId === z.renderSerial && !!z.pdfDoc
    );
    if (!didRender || renderId !== z.renderSerial || !z.pdfDoc) return false;

  } else {
    /* Show right canvas – each page gets roughly half the available width */
    canvasRight.style.display = 'block';

    const gap   = 3; /* px – matches CSS gap on .flip-pages */
    const halfW = Math.floor((areaW - gap) / 2);

    /* Use the left page's aspect ratio to compute a shared scale */
    const pageLeft = await z.pdfDoc.getPage(spread.pages[0]);
    if (renderId !== z.renderSerial || !z.pdfDoc) return false;

    const unscaled = pageLeft.getViewport({ scale: 1 });
    const scale    = Math.min(halfW / unscaled.width, areaH / unscaled.height) * 0.985;
    const vpLeft   = pageLeft.getViewport({ scale });

    const leftRendered = await renderPdfPageToCanvas(
      pageLeft,
      canvasLeft,
      vpLeft,
      () => renderId === z.renderSerial && !!z.pdfDoc
    );
    if (!leftRendered || renderId !== z.renderSerial || !z.pdfDoc) return false;

    const pageRight = await z.pdfDoc.getPage(spread.pages[1]);
    if (renderId !== z.renderSerial || !z.pdfDoc) return false;

    const vpRight = pageRight.getViewport({ scale });
    const rightRendered = await renderPdfPageToCanvas(
      pageRight,
      canvasRight,
      vpRight,
      () => renderId === z.renderSerial && !!z.pdfDoc
    );
    if (!rightRendered || renderId !== z.renderSerial || !z.pdfDoc) return false;
  }

  applyZoomTransform(zoneNum);
  return true;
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
  if (z.zoomScale > 1.01) return;

  const newSpread = z.currentSpread + (direction === 'next' ? 1 : -1);
  if (newSpread < 0 || newSpread >= z.spreads.length) return;

  z.isFlipping = true;
  const currentFlipSerial = ++z.flipSerial;

  const wrapper  = document.getElementById(`flip-wrapper-${zoneNum}`);
  const inClass  = `flip-wrapper--in-${direction}`;

  let didRender = false;
  try {
    didRender = await renderSpread(zoneNum, newSpread);
  } catch (err) {
    console.error(`Fehler beim Rendern von Spread ${newSpread} in Zone ${zoneNum}:`, err);
  }
  if (!didRender || currentFlipSerial !== z.flipSerial) {
    z.isFlipping = false;
    return;
  }

  z.currentSpread = newSpread;
  updatePageCounter(zoneNum);

  if (z.mode !== 'reading' || z.currentSpread !== newSpread) {
    z.isFlipping = false;
    return;
  }

  wrapper.classList.add(inClass);
  await delay(FLIP_HALF_MS);
  wrapper.classList.remove(inClass);

  z.isFlipping = false;
}

/* ── Swipe / tap detection ───────────────────────────────────────────────── */

function wireFlipArea(zoneNum) {
  const area = document.getElementById(`flip-area-${zoneNum}`);
  if (!area) return;

  const starts = new Map();

  const updatePinch = () => {
    const z = zones[zoneNum];
    if (!z.gesture || z.activePointers.size < 2) return;
    const pointers = Array.from(z.activePointers.values());
    if (pointers.length < 2) return;
    const p1 = pointers[0];
    const p2 = pointers[1];

    const currentDistance = Math.hypot(p1.x - p2.x, p1.y - p2.y);
    if (currentDistance <= 0) return;

    const currentMidClientX = (p1.x + p2.x) / 2;
    const currentMidClientY = (p1.y + p2.y) / 2;
    const currentMid = getAreaLocalPoint(zoneNum, currentMidClientX, currentMidClientY);

    const newScale = clamp(
      z.gesture.startScale * (currentDistance / Math.max(1, z.gesture.startDistance)),
      MIN_ZOOM,
      MAX_ZOOM
    );

    const contentX = (z.gesture.startMidX - z.gesture.startPanX) / z.gesture.startScale;
    const contentY = (z.gesture.startMidY - z.gesture.startPanY) / z.gesture.startScale;

    z.zoomScale = newScale;
    z.panX = currentMid.x - contentX * newScale;
    z.panY = currentMid.y - contentY * newScale;
    applyZoomTransform(zoneNum);
  };

  area.addEventListener('pointerdown', (e) => {
    const z = zones[zoneNum];
    area.setPointerCapture(e.pointerId);
    z.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    starts.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });

    if (z.activePointers.size === 2) {
      const pointers = Array.from(z.activePointers.values());
      const p1 = pointers[0];
      const p2 = pointers[1];
      const startMidClientX = (p1.x + p2.x) / 2;
      const startMidClientY = (p1.y + p2.y) / 2;
      const startMid = getAreaLocalPoint(zoneNum, startMidClientX, startMidClientY);
      z.gesture = {
        type: 'pinch',
        startDistance: Math.hypot(p1.x - p2.x, p1.y - p2.y),
        startScale: z.zoomScale,
        startPanX: z.panX,
        startPanY: z.panY,
        startMidX: startMid.x,
        startMidY: startMid.y,
      };
    } else if (z.zoomScale > 1 && z.activePointers.size === 1) {
      z.gesture = {
        type: 'pan',
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        startPanX: z.panX,
        startPanY: z.panY,
      };
    }
  }, { passive: false });

  area.addEventListener('pointermove', (e) => {
    const z = zones[zoneNum];
    if (!z.activePointers.has(e.pointerId)) return;
    z.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (z.gesture?.type === 'pinch' && z.activePointers.size >= 2) {
      e.preventDefault();
      updatePinch();
      return;
    }

    if (z.gesture?.type === 'pan' && z.gesture.pointerId === e.pointerId && z.zoomScale > 1) {
      e.preventDefault();
      z.panX = z.gesture.startPanX + (e.clientX - z.gesture.startX);
      z.panY = z.gesture.startPanY + (e.clientY - z.gesture.startY);
      applyZoomTransform(zoneNum);
    }
  }, { passive: false });

  area.addEventListener('pointerup', (e) => {
    const z = zones[zoneNum];
    const start = starts.get(e.pointerId);
    const hadGesture = !!z.gesture;
    starts.delete(e.pointerId);
    z.activePointers.delete(e.pointerId);

    if (z.activePointers.size >= 2) {
      const pointers = Array.from(z.activePointers.values());
      const p1 = pointers[0];
      const p2 = pointers[1];
      const startMidClientX = (p1.x + p2.x) / 2;
      const startMidClientY = (p1.y + p2.y) / 2;
      const startMid = getAreaLocalPoint(zoneNum, startMidClientX, startMidClientY);
      z.gesture = {
        type: 'pinch',
        startDistance: Math.hypot(p1.x - p2.x, p1.y - p2.y),
        startScale: z.zoomScale,
        startPanX: z.panX,
        startPanY: z.panY,
        startMidX: startMid.x,
        startMidY: startMid.y,
      };
      return;
    }

    if (z.activePointers.size === 1 && z.zoomScale > 1) {
      const [pointerId, p] = Array.from(z.activePointers.entries())[0];
      z.gesture = {
        type: 'pan',
        pointerId,
        startX: p.x,
        startY: p.y,
        startPanX: z.panX,
        startPanY: z.panY,
      };
      return;
    }

    z.gesture = null;
    if (!start || hadGesture) return;

    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const dt = performance.now() - start.t;

    if (z.zoomScale > 1.01) return;
    if (z.isFlipping) return;

    if (Math.abs(dx) > Math.abs(dy) && (Math.abs(dx) > 26 || (Math.abs(dx) > 16 && dt < 180))) {
      if (dx < 0) flipPage(zoneNum, readerDirection(zoneNum, 'next'));
      else flipPage(zoneNum, readerDirection(zoneNum, 'prev'));
      return;
    }

    if (Math.abs(dx) < 18 && Math.abs(dy) < 18) {
      const now = performance.now();
      if (now - z.lastTapAt < 260) {
        resetZoom(zoneNum);
        z.lastTapAt = 0;
        return;
      }
      z.lastTapAt = now;
      const rect = area.getBoundingClientRect();
      const tapX = e.clientX - rect.left;
      if (tapX < rect.width / 2) flipPage(zoneNum, readerDirection(zoneNum, 'prev'));
      else flipPage(zoneNum, readerDirection(zoneNum, 'next'));
    }
  });

  const clearPointer = (e) => {
    const z = zones[zoneNum];
    starts.delete(e.pointerId);
    z.activePointers.delete(e.pointerId);
    if (!z.activePointers.size) z.gesture = null;
  };

  area.addEventListener('pointercancel', clearPointer);
  area.addEventListener('lostpointercapture', clearPointer);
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
