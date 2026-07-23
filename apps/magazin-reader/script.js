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
     • PDF.js normalizes mixed PDF pages into uniform StPageFlip pages.
     • Landscape PDF spreads are split into left/right virtual book pages.
     • StPageFlip handles the cover, double-page view and page turn physics.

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
const TOUCH_BLOCK   = 600; /* ms to suppress synthetic click after pointerdown */
const MAG_STATS_STORAGE_KEY = 'taurus_magazine_open_stats_v1';
const MAG_STATS_LOG_STORAGE_KEY = 'taurus_magazine_reading_log_v1';
const MAG_STATS_LOG_ENDPOINT = 'magazine-reading-log.jsonl';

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
 *   Each canvas is limited to 16 megapixels to avoid GPU upload stalls and
 *   browser canvas limits when four players render pages at the same time.
 *   Only pages near the current spread stay rendered; older canvases are
 *   released so long reading sessions do not degrade into blank pages.
 */
const PDF_RENDER_QUALITY = 4;
const PDF_MAX_CANVAS_PIXELS = 16_000_000;
const PDF_RENDER_CONCURRENCY = 1;
const PDF_LOAD_TIMEOUT_MS = 18000;
const PDF_FIRST_RENDER_TIMEOUT_MS = 26000;
const PDF_PAGE_RENDER_TIMEOUT_MS = 12000;
const PDF_EDGE_BLEED_MIN_CSS = 2;
const PDF_EDGE_BLEED_MAX_CSS = 8;
const PDF_EDGE_BLEED_RATIO = 0.006;
const RENDERED_PAGE_KEEP_BEHIND = 3;
const RENDERED_PAGE_KEEP_AHEAD = 5;
const RESIZE_RERENDER_DELAY = 180;
const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const READER_LABEL = 'Leser';

/* ── Per-zone state ──────────────────────────────────────────────────────── */
const zones = {};
[1, 2, 3, 4].forEach((n) => {
  zones[n] = {
    pdfDoc:        null,
    currentPage:   1,
    totalPages:    0,
    virtualPages:  [],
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
    pageFlip:       null,
    renderedPages: new Set(),
    renderedPageQuality: new Map(),
    pageRenderSerials: new Map(),
    zoomRerenderTimer: null,
    readingSession: null,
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
const coverCache = new Map();
const pdfRenderQueue = [];
let activePdfRenders = 0;

/* ── Utility ─────────────────────────────────────────────────────────────── */

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function getRenderBleedCss(cssW, cssH) {
  return clamp(
    Math.round(Math.min(cssW, cssH) * PDF_EDGE_BLEED_RATIO),
    PDF_EDGE_BLEED_MIN_CSS,
    PDF_EDGE_BLEED_MAX_CSS
  );
}

function withTimeout(promise, timeoutMs, message, onTimeout = null) {
  let timer = null;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      try { onTimeout?.(); } catch (err) { console.warn('Timeout-Aufräumen fehlgeschlagen:', err); }
      reject(new Error(message));
    }, timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function loadPdfDocument(url) {
  const baseOptions = {
    url,
    disableAutoFetch: ACTIVE_ZONES.length !== 2,
    disableStream: ACTIVE_ZONES.length !== 2,
  };
  const fallbackOptions = {
    url,
    disableAutoFetch: false,
    disableStream: false,
  };
  const attempts = [baseOptions, fallbackOptions];
  let lastError = null;

  for (let i = 0; i < attempts.length; i += 1) {
    const loadingTask = pdfjsLib.getDocument(attempts[i]);
    try {
      return await withTimeout(
        loadingTask.promise,
        PDF_LOAD_TIMEOUT_MS,
        `PDF-Laden dauerte zu lange (Versuch ${i + 1})`,
        () => loadingTask.destroy?.()
      );
    } catch (err) {
      lastError = err;
      try { loadingTask.destroy?.(); } catch (_) {}
    }
  }

  throw lastError || new Error('PDF konnte nicht geladen werden.');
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
  const localX = zoneNum >= 3 ? rect.right - clientX : clientX - rect.left;
  const localY = zoneNum >= 3 ? rect.bottom - clientY : clientY - rect.top;
  return {
    x: localX - rect.width / 2,
    y: localY - rect.height / 2,
  };
}

function getZoneLocalPoint(zoneNum, clientX, clientY) {
  const info = getFlipAreaRect(zoneNum);
  if (!info) return { x: clientX, y: clientY };
  const { rect } = info;
  return {
    x: zoneNum >= 3 ? rect.right - clientX : clientX - rect.left,
    y: zoneNum >= 3 ? rect.bottom - clientY : clientY - rect.top,
  };
}

function enqueuePdfRender(task, priority = false) {
  return new Promise((resolve, reject) => {
    const item = { task, resolve, reject };
    if (priority) pdfRenderQueue.unshift(item);
    else pdfRenderQueue.push(item);
    drainPdfRenderQueue();
  });
}

function drainPdfRenderQueue() {
  while (activePdfRenders < PDF_RENDER_CONCURRENCY && pdfRenderQueue.length) {
    const item = pdfRenderQueue.shift();
    activePdfRenders += 1;
    Promise.resolve()
      .then(item.task)
      .then(item.resolve, item.reject)
      .finally(() => {
        activePdfRenders -= 1;
        drainPdfRenderQueue();
      });
  }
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

function hasStPageFlip() {
  return !!(window.St && typeof window.St.PageFlip === 'function');
}

function getPageFlipLoader(pageFlip) {
  return pageFlip?.loadFromHTML || pageFlip?.loadFromHtml;
}

function ensureFlipPages(zoneNum) {
  const wrapper = document.getElementById(`flip-wrapper-${zoneNum}`);
  if (!wrapper) return null;

  let pages = document.getElementById(`flip-pages-${zoneNum}`);
  if (!pages) {
    pages = document.createElement('div');
    pages.className = 'flip-pages';
    pages.id = `flip-pages-${zoneNum}`;
    wrapper.appendChild(pages);
  }

  return pages;
}

function destroyPageFlip(zoneNum) {
  const z = zones[zoneNum];
  if (z.pageFlip?.destroy) {
    try { z.pageFlip.destroy(); } catch (err) { console.warn('StPageFlip destroy failed:', err); }
  }
  z.pageFlip = null;
  z.renderedPages.clear();
  z.renderedPageQuality.clear();
  z.pageRenderSerials.clear();
  clearTimeout(z.zoomRerenderTimer);
  z.zoomRerenderTimer = null;

  const pages = ensureFlipPages(zoneNum);
  if (pages) {
    pages.className = 'flip-pages';
    pages.style.transform = '';
    pages.innerHTML = '';
  }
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

async function renderPdfSliceToCanvas(page, slice, canvas, cssW, cssH, shouldApply = () => true, priority = true, renderQuality = null) {
  const targetCssW = Math.max(1, Math.floor(cssW));
  const targetCssH = Math.max(1, Math.floor(cssH));
  const unscaled = page.getViewport({ scale: 1 });

  const sliceX = slice === 'right' ? unscaled.width / 2 : 0;
  const sliceW = slice === 'full' ? unscaled.width : unscaled.width / 2;
  const sliceH = unscaled.height;

  let quality = Math.max(renderQuality || PDF_RENDER_QUALITY, window.devicePixelRatio || 1);
  const displayScale = Math.min(targetCssW / sliceW, targetCssH / sliceH);
  let renderScale = displayScale * quality;
  let fullW = Math.floor(unscaled.width * renderScale);
  let fullH = Math.floor(unscaled.height * renderScale);

  const pixelCount = fullW * fullH;
  if (pixelCount > PDF_MAX_CANVAS_PIXELS) {
    const safeScale = Math.sqrt(PDF_MAX_CANVAS_PIXELS / pixelCount);
    quality *= safeScale;
    renderScale = displayScale * quality;
    fullW = Math.floor(unscaled.width * renderScale);
    fullH = Math.floor(unscaled.height * renderScale);
  }

  const bufferCanvas = document.createElement('canvas');
  const bufferCtx = bufferCanvas.getContext('2d', { alpha: false, desynchronized: true });
  const renderViewport = page.getViewport({ scale: renderScale });
  bufferCanvas.width = Math.max(1, Math.floor(renderViewport.width));
  bufferCanvas.height = Math.max(1, Math.floor(renderViewport.height));
  bufferCtx.fillStyle = '#fff';
  bufferCtx.fillRect(0, 0, bufferCanvas.width, bufferCanvas.height);
  const releaseBuffer = () => {
    page.cleanup?.();
    bufferCanvas.width = 1;
    bufferCanvas.height = 1;
  };
  if (!shouldApply()) {
    releaseBuffer();
    return false;
  }

  await enqueuePdfRender(() => {
    const renderTask = page.render({
      canvasContext: bufferCtx,
      viewport: renderViewport,
      intent: 'display',
      background: 'rgb(255,255,255)',
    });
    return withTimeout(
      renderTask.promise,
      PDF_PAGE_RENDER_TIMEOUT_MS,
      'PDF-Seitenrendering dauerte zu lange.',
      () => renderTask.cancel?.()
    );
  }, priority);
  if (!shouldApply()) {
    releaseBuffer();
    return false;
  }

  const targetScale = quality;
  const targetW = Math.max(1, Math.floor(targetCssW * targetScale));
  const targetH = Math.max(1, Math.floor(targetCssH * targetScale));
  const bleed = Math.floor(getRenderBleedCss(targetCssW, targetCssH) * targetScale);
  const sourceX = Math.floor(sliceX * renderScale);
  const sourceW = Math.floor(sliceW * renderScale);
  const sourceH = Math.floor(sliceH * renderScale);
  const fittedW = Math.floor(sliceW * displayScale * targetScale) + bleed * 2;
  const fittedH = Math.floor(sliceH * displayScale * targetScale) + bleed * 2;
  const dx = Math.floor((targetW - fittedW) / 2);
  const dy = Math.floor((targetH - fittedH) / 2);

  canvas.width = targetW;
  canvas.height = targetH;
  canvas.style.width = `${targetCssW}px`;
  canvas.style.height = `${targetCssH}px`;
  canvas.style.imageRendering = 'auto';
  canvas.style.transform = 'translateZ(0)';
  canvas.style.backfaceVisibility = 'hidden';

  const targetCtx = canvas.getContext('2d', { alpha: false, desynchronized: true });
  targetCtx.fillStyle = '#fff';
  targetCtx.fillRect(0, 0, targetW, targetH);
  targetCtx.imageSmoothingEnabled = true;
  targetCtx.imageSmoothingQuality = 'high';
  targetCtx.drawImage(bufferCanvas, sourceX, 0, sourceW, sourceH, dx, dy, fittedW, fittedH);
  releaseBuffer();
  return true;
}

function onTap(el, handler) {
  const starts = new Map();
  let suppressClickUntil = 0;

  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    starts.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
    });
  }, { passive: true });

  el.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    const start = starts.get(e.pointerId);
    if (!start) return;
    starts.delete(e.pointerId);

    const moved = Math.hypot(e.clientX - start.x, e.clientY - start.y);
    if (moved > 12) return;

    suppressClickUntil = Date.now() + TOUCH_BLOCK;
    handler(e);
  });

  el.addEventListener('pointercancel', (e) => {
    starts.delete(e.pointerId);
  });

  el.addEventListener('click', (e) => {
    if (Date.now() < suppressClickUntil) return;
    handler(e);
  });
}

function wireLibraryScroll(zoneNum) {
  const body = document.getElementById(`lib-body-${zoneNum}`);
  if (!body || body.dataset.scrollWired === '1') return;
  body.dataset.scrollWired = '1';

  const starts = new Map();
  const isRotatedZone = zoneNum >= 3;

  body.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch' && e.pointerType !== 'pen') return;
    starts.set(e.pointerId, {
      y: e.clientY,
      scrollTop: body.scrollTop,
    });
  }, { passive: true });

  body.addEventListener('pointermove', (e) => {
    const start = starts.get(e.pointerId);
    if (!start) return;

    const dy = e.clientY - start.y;
    if (Math.abs(dy) < 4) return;

    e.preventDefault();
    body.scrollTop = start.scrollTop + (isRotatedZone ? dy : -dy);
  }, { passive: false });

  const clear = (e) => starts.delete(e.pointerId);
  body.addEventListener('pointerup', clear);
  body.addEventListener('pointercancel', clear);
  body.addEventListener('lostpointercapture', clear);
}

function magazineId(mag) {
  return mag.file || `${mag.year || 'unknown'}-${mag.title || 'magazin'}`;
}

function createEmptyStats() {
  return {
    version: 2,
    updatedAt: null,
    magazines: {},
  };
}

function createEmptyLog() {
  return {
    version: 1,
    updatedAt: null,
    events: [],
  };
}

function loadMagazineStats() {
  try {
    const raw = localStorage.getItem(MAG_STATS_STORAGE_KEY);
    if (!raw) return createEmptyStats();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return createEmptyStats();
    return {
      version: 2,
      updatedAt: parsed.updatedAt || null,
      magazines: parsed.magazines && typeof parsed.magazines === 'object' ? parsed.magazines : {},
    };
  } catch (err) {
    console.warn('Magazin-Statistik konnte nicht gelesen werden:', err);
    return createEmptyStats();
  }
}

function saveMagazineStats(stats) {
  try {
    localStorage.setItem(MAG_STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch (err) {
    console.warn('Magazin-Statistik konnte nicht gespeichert werden:', err);
  }
}

function loadMagazineLog() {
  try {
    const raw = localStorage.getItem(MAG_STATS_LOG_STORAGE_KEY);
    if (!raw) return createEmptyLog();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return createEmptyLog();
    return {
      version: 1,
      updatedAt: parsed.updatedAt || null,
      events: Array.isArray(parsed.events) ? parsed.events : [],
    };
  } catch (err) {
    console.warn('Magazin-Log konnte nicht gelesen werden:', err);
    return createEmptyLog();
  }
}

function saveMagazineLog(log) {
  try {
    localStorage.setItem(MAG_STATS_LOG_STORAGE_KEY, JSON.stringify(log));
  } catch (err) {
    console.warn('Magazin-Log konnte nicht gespeichert werden:', err);
  }
}

function createSessionId(zoneNum, mag) {
  return `${Date.now()}-${zoneNum}-${magazineId(mag).replace(/[^a-z0-9]+/gi, '-')}-${Math.random().toString(36).slice(2, 8)}`;
}

function roundSeconds(value) {
  return Math.round(value * 10) / 10;
}

function appendMagazineLogEvent(event) {
  const entry = {
    ...event,
    loggedAt: new Date().toISOString(),
  };
  const log = loadMagazineLog();
  log.events.push(entry);
  log.updatedAt = entry.loggedAt;
  saveMagazineLog(log);
  sendMagazineLogEvent(entry);
}

function sendMagazineLogEvent(entry) {
  const line = `${JSON.stringify(entry)}\n`;
  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([line], { type: 'application/x-ndjson' });
      if (navigator.sendBeacon(MAG_STATS_LOG_ENDPOINT, blob)) return;
    }
  } catch (_) {
    // Static deployments usually cannot accept writes; localStorage remains authoritative.
  }

  try {
    fetch(MAG_STATS_LOG_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-ndjson' },
      body: line,
      keepalive: true,
    }).catch(() => {});
  } catch (_) {
    // ignored
  }
}

function trackMagazineOpen(zoneNum, mag) {
  const stats = loadMagazineStats();
  const id = magazineId(mag);
  const now = new Date().toISOString();
  const current = stats.magazines[id] || {
    title: mag.title,
    year: mag.year,
    file: mag.file,
    opens: 0,
    completedReads: 0,
    totalReadSeconds: 0,
    averageReadSeconds: 0,
    lastReadSeconds: null,
    lastOpenedAt: null,
    lastClosedAt: null,
  };
  current.title = mag.title;
  current.year = mag.year;
  current.file = mag.file;
  current.opens = (Number(current.opens) || 0) + 1;
  current.lastOpenedAt = now;
  current.completedReads = Number(current.completedReads) || 0;
  current.totalReadSeconds = Number(current.totalReadSeconds) || 0;
  current.averageReadSeconds = Number(current.averageReadSeconds) || 0;
  stats.magazines[id] = current;
  stats.updatedAt = now;
  saveMagazineStats(stats);

  const session = {
    sessionId: createSessionId(zoneNum, mag),
    magazineId: id,
    zoneNum,
    title: mag.title,
    year: mag.year,
    file: mag.file,
    openedAt: now,
    openedAtMs: Date.now(),
  };
  appendMagazineLogEvent({
    type: 'open',
    sessionId: session.sessionId,
    magazineId: id,
    zoneNum,
    title: mag.title,
    year: mag.year,
    file: mag.file,
    openedAt: now,
  });
  return session;
}

function trackMagazineClose(zoneNum, reason = 'close') {
  const z = zones[zoneNum];
  const session = z?.readingSession;
  if (!session) return;

  const closedAtMs = Date.now();
  const closedAt = new Date(closedAtMs).toISOString();
  const readSeconds = roundSeconds(Math.max(0, (closedAtMs - session.openedAtMs) / 1000));

  const stats = loadMagazineStats();
  const current = stats.magazines[session.magazineId] || {
    title: session.title,
    year: session.year,
    file: session.file,
    opens: 0,
    completedReads: 0,
    totalReadSeconds: 0,
    averageReadSeconds: 0,
    lastReadSeconds: null,
    lastOpenedAt: session.openedAt,
    lastClosedAt: null,
  };

  current.title = session.title;
  current.year = session.year;
  current.file = session.file;
  current.completedReads = (Number(current.completedReads) || 0) + 1;
  current.totalReadSeconds = roundSeconds((Number(current.totalReadSeconds) || 0) + readSeconds);
  current.averageReadSeconds = current.completedReads > 0
    ? roundSeconds(current.totalReadSeconds / current.completedReads)
    : 0;
  current.lastReadSeconds = readSeconds;
  current.lastClosedAt = closedAt;
  stats.magazines[session.magazineId] = current;
  stats.updatedAt = closedAt;
  saveMagazineStats(stats);

  appendMagazineLogEvent({
    type: 'close',
    reason,
    sessionId: session.sessionId,
    magazineId: session.magazineId,
    zoneNum,
    title: session.title,
    year: session.year,
    file: session.file,
    openedAt: session.openedAt,
    closedAt,
    readSeconds,
    magazineAverageReadSeconds: current.averageReadSeconds,
    magazineCompletedReads: current.completedReads,
  });

  z.readingSession = null;
}

window.TaurusMagazineStats = {
  get: loadMagazineStats,
  log: loadMagazineLog,
  export: () => JSON.stringify(loadMagazineStats(), null, 2),
  exportLog: () => loadMagazineLog().events.map((event) => JSON.stringify(event)).join('\n'),
  clear: () => {
    localStorage.removeItem(MAG_STATS_STORAGE_KEY);
    localStorage.removeItem(MAG_STATS_LOG_STORAGE_KEY);
  },
};

async function getMagazineCoverDataUrl(mag) {
  const id = magazineId(mag);
  if (coverCache.has(id)) return coverCache.get(id);

  const promise = (async () => {
    const pdfDoc = await pdfjsLib.getDocument(`magazines/${mag.file}`).promise;
    try {
      const page = await pdfDoc.getPage(1);
      const targetW = 360;
      const targetH = 500;
      const viewport = page.getViewport({ scale: 1 });
      const scale = Math.min((targetW - 28) / viewport.width, (targetH - 28) / viewport.height);
      const renderViewport = page.getViewport({ scale });
      const buffer = document.createElement('canvas');
      buffer.width = Math.max(1, Math.floor(renderViewport.width));
      buffer.height = Math.max(1, Math.floor(renderViewport.height));
      const bufferCtx = buffer.getContext('2d', { alpha: false, desynchronized: true });
      bufferCtx.fillStyle = '#fff';
      bufferCtx.fillRect(0, 0, buffer.width, buffer.height);
      await enqueuePdfRender(() => page.render({
        canvasContext: bufferCtx,
        viewport: renderViewport,
        intent: 'display',
        background: 'rgb(255,255,255)',
      }).promise, false);

      const cover = document.createElement('canvas');
      cover.width = targetW;
      cover.height = targetH;
      const ctx = cover.getContext('2d', { alpha: false });
      ctx.fillStyle = '#f8f8fb';
      ctx.fillRect(0, 0, targetW, targetH);
      const x = Math.floor((targetW - buffer.width) / 2);
      const y = Math.floor((targetH - buffer.height) / 2);
      ctx.drawImage(buffer, x, y);
      const dataUrl = cover.toDataURL('image/jpeg', 0.84);
      page.cleanup?.();
      buffer.width = 1;
      buffer.height = 1;
      cover.width = 1;
      cover.height = 1;
      return dataUrl;
    } finally {
      pdfDoc.destroy?.();
    }
  })();

  coverCache.set(id, promise);
  return promise;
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
        <div class="flip-pages" id="flip-pages-${n}"></div>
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
    <div class="zone__reader-footer">
      <button class="reader-back-btn reader-back-btn--footer" id="reader-back-bottom-${n}" type="button"
              aria-label="Zurück zur Bibliothek">◀ Bibliothek</button>
    </div>
  `;

  zone.appendChild(libView);
  zone.appendChild(readerView);

  /* Fill library with magazine cards */
  fillLibrary(n);
  wireLibraryScroll(n);

  /* Wire reader-back button */
  onTap(document.getElementById(`reader-back-${n}`), () => closeReader(n));
  onTap(document.getElementById(`reader-back-bottom-${n}`), () => closeReader(n));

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
      <div class="mag-card__cover-wrap">
        <div class="mag-card__cover-placeholder" aria-hidden="true">▯</div>
        <img class="mag-card__cover" alt="" draggable="false" hidden>
      </div>
      <div class="mag-card__year">${mag.year}</div>
      <div class="mag-card__title">${mag.title}</div>
    `;
    onTap(card, () => openMagazine(n, mag));
    body.appendChild(card);

    const img = card.querySelector('.mag-card__cover');
    const placeholder = card.querySelector('.mag-card__cover-placeholder');
    getMagazineCoverDataUrl(mag)
      .then((src) => {
        img.src = src;
        img.hidden = false;
        placeholder.hidden = true;
      })
      .catch((err) => {
        console.warn(`Cover konnte nicht geladen werden (${mag.file}):`, err);
      });
  });
}

/* ── Open / close magazine ───────────────────────────────────────────────── */

async function openMagazine(zoneNum, mag) {
  window.TaurusAudio?.playKey('magazin-reader', 'open_magazine');
  const z = zones[zoneNum];
  if (z.mode === 'reading') return;
  z.readingSession = trackMagazineOpen(zoneNum, mag);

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
  z.currentPage   = 1;
  z.totalPages    = 0;
  z.virtualPages  = [];
  z.isFlipping    = false;
  z.renderSerial += 1;
  z.flipSerial += 1;
  const openSerial = z.renderSerial;
  destroyPageFlip(zoneNum);
  resetZoom(zoneNum);

  try {
    const url    = `magazines/${mag.file}`;
    const pdfDoc = await loadPdfDocument(url);
    if (z.renderSerial !== openSerial || z.mode !== 'reading') {
      pdfDoc.destroy?.();
      return;
    }
    z.pdfDoc     = pdfDoc;
    z.virtualPages = await withTimeout(
      buildVirtualPages(pdfDoc),
      PDF_FIRST_RENDER_TIMEOUT_MS,
      'Magazinseiten konnten nicht rechtzeitig vorbereitet werden.'
    );
    if (z.renderSerial !== openSerial || z.mode !== 'reading') return;
    z.totalPages = z.virtualPages.length;

    if (!hasStPageFlip()) {
      throw new Error('StPageFlip wurde nicht geladen. Bitte lib/page-flip.browser.min.js prüfen.');
    }

    const didRender = await withTimeout(
      setupPageFlipBook(zoneNum),
      PDF_FIRST_RENDER_TIMEOUT_MS,
      'Erste Magazinseite dauerte zu lange.'
    );
    if (z.renderSerial !== openSerial || z.mode !== 'reading') return;
    if (!didRender) throw new Error('Erste Magazinseite konnte nicht gerendert werden.');
    updatePageCounter(zoneNum);
    hideOverlay(zoneNum);
  } catch (err) {
    console.error(`Fehler beim Laden von ${mag.file}:`, err);
    z.renderSerial += 1;
    z.flipSerial += 1;
    try {
      z.pdfDoc?.cleanup?.();
      z.pdfDoc?.destroy?.();
    } catch (cleanupErr) {
      console.warn('Fehler beim Aufräumen nach Magazin-Ladefehler:', cleanupErr);
    }
    z.pdfDoc = null;
    const missingFlip = !hasStPageFlip();
    showOverlay(
      zoneNum,
      true,
      missingFlip
        ? 'StPageFlip fehlt oder ist unvollständig.\nBitte lib/page-flip.browser.min.js ersetzen.'
        : `Magazin konnte nicht geladen werden.\n(${mag.file})`
    );
  }
}

function closeReader(zoneNum) {
  window.TaurusAudio?.playKey('magazin-reader', 'close_magazine');
  const z = zones[zoneNum];
  trackMagazineClose(zoneNum, 'reader-close');
  const oldDoc = z.pdfDoc;
  z.mode       = 'library';
  z.pdfDoc     = null;
  z.isFlipping = false;
  z.renderSerial += 1;
  z.flipSerial += 1;
  destroyPageFlip(zoneNum);
  resetZoom(zoneNum);
  try {
    oldDoc?.cleanup?.();
    oldDoc?.destroy?.();
  } catch (err) {
    console.warn('PDF konnte nicht vollständig freigegeben werden:', err);
  }

  document.getElementById(`view-reader-${zoneNum}`).classList.add('zone__view--hidden');
  document.getElementById(`view-library-${zoneNum}`).classList.remove('zone__view--hidden');
}

function closeAllReadingSessions(reason = 'page-hide') {
  [1, 2, 3, 4].forEach((zoneNum) => {
    if (zones[zoneNum]?.readingSession) {
      trackMagazineClose(zoneNum, reason);
    }
  });
}

/* ── StPageFlip PDF rendering ────────────────────────────────────────────── */

function getBookPageElement(zoneNum, pageNum) {
  return document.querySelector(`#flip-pages-${zoneNum} .flip-book-page[data-page-num="${pageNum}"]`);
}

function buildBookPageMarkup(pageNum) {
  return `
    <article class="flip-book-page" data-page-num="${pageNum}" aria-label="Seite ${pageNum}">
      <div class="flip-book-page__inner">
        <canvas class="flip-canvas flip-canvas--book"></canvas>
      </div>
    </article>
  `;
}

async function buildVirtualPages(pdfDoc) {
  const virtualPages = [];
  for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum += 1) {
    const page = await pdfDoc.getPage(pageNum);
    const viewport = page.getViewport({ scale: 1 });
    const ratio = viewport.width / Math.max(1, viewport.height);

    if (ratio > 1.22) {
      virtualPages.push({ pdfPage: pageNum, slice: 'left', label: `${pageNum} links` });
      virtualPages.push({ pdfPage: pageNum, slice: 'right', label: `${pageNum} rechts` });
    } else {
      virtualPages.push({ pdfPage: pageNum, slice: 'full', label: `${pageNum}` });
    }
    page.cleanup?.();
  }
  return virtualPages;
}

function getBookPageSize(areaW, areaH) {
  const availableW = Math.max(180, areaW - 92);
  const availableH = Math.max(160, areaH - 76);
  const pageRatio = Math.SQRT2;
  let pageH = availableH;
  let pageW = pageH / pageRatio;

  if (pageW * 2 > availableW) {
    pageW = availableW / 2;
    pageH = pageW * pageRatio;
  }

  return {
    width: Math.max(160, Math.floor(pageW)),
    height: Math.max(220, Math.floor(pageH)),
  };
}

async function setupPageFlipBook(zoneNum, startPage = zones[zoneNum].currentPage || 1) {
  const z = zones[zoneNum];
  const area = document.getElementById(`flip-area-${zoneNum}`);
  if (!z.pdfDoc || !area || !hasStPageFlip()) return false;
  const targetPage = clamp(startPage, 1, Math.max(1, z.totalPages));
  destroyPageFlip(zoneNum);
  const pages = ensureFlipPages(zoneNum);
  if (!pages) return false;

  pages.classList.add('flip-pages--book');
  pages.style.transform = '';
  pages.innerHTML = Array.from({ length: z.totalPages }, (_, i) => buildBookPageMarkup(i + 1)).join('');

  const rect = area.getBoundingClientRect();
  const areaW = Math.max(1, Math.floor(rect.width || area.clientWidth || 600));
  const areaH = Math.max(1, Math.floor(rect.height || area.clientHeight || 420));
  const pageSize = getBookPageSize(areaW, areaH);

  z.pageFlip = new window.St.PageFlip(pages, {
    width: pageSize.width,
    height: pageSize.height,
    size: 'fixed',
    showCover: z.virtualPages[0]?.slice === 'full',
    usePortrait: false,
    mobileScrollSupport: false,
    useMouseEvents: false,
    maxShadowOpacity: 0.22,
    flippingTime: 650,
  });

  const pageEls = Array.from(pages.querySelectorAll('.flip-book-page'));
  const loadFromHtml = getPageFlipLoader(z.pageFlip);
  if (typeof loadFromHtml !== 'function') return false;
  loadFromHtml.call(z.pageFlip, pageEls);
  if (targetPage > 1 && typeof z.pageFlip.turnToPage === 'function') {
    z.pageFlip.turnToPage(targetPage - 1);
  }
  z.pageFlip.on('flip', (event) => {
    const nextIndex = Number(event?.data ?? 0);
    if (!Number.isFinite(nextIndex)) return;
    z.currentPage = clamp(Math.round(nextIndex) + 1, 1, Math.max(1, z.totalPages));
    updatePageCounter(zoneNum);
    renderVisibleSpread(zoneNum, z.currentPage);
  });

  z.currentPage = targetPage;
  z.lastAreaW = areaW;
  z.lastAreaH = areaH;
  await nextFrame();
  const didRender = await renderVisibleSpread(zoneNum, targetPage);
  pruneRenderedPages(zoneNum, targetPage);
  return didRender;
}

async function renderVisibleSpread(zoneNum, pageNum) {
  const z = zones[zoneNum];
  const primary = clamp(pageNum, 1, Math.max(1, z.totalPages));
  const didRenderPrimary = await renderPage(zoneNum, primary, true);
  await renderPage(zoneNum, primary + 1, true);
  await renderPage(zoneNum, primary - 1, false);
  renderNeighborPages(zoneNum, primary);
  return didRenderPrimary;
}

async function renderNeighborPages(zoneNum, pageNum) {
  await renderPage(zoneNum, pageNum, false);
  await renderPage(zoneNum, pageNum + 1, false);
  await renderPage(zoneNum, pageNum - 1, false);
  await renderPage(zoneNum, pageNum + 2, false);
  await renderPage(zoneNum, pageNum + 3, false);
  pruneRenderedPages(zoneNum, pageNum);
}

function releaseRenderedPage(zoneNum, pageNum) {
  const z = zones[zoneNum];
  const pageEl = getBookPageElement(zoneNum, pageNum);
  const canvas = pageEl?.querySelector('.flip-canvas--book');
  if (canvas) {
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (ctx) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, 1, 1);
    }
  }
  z.renderedPages.delete(pageNum);
  z.renderedPageQuality.delete(pageNum);
  z.pageRenderSerials.set(pageNum, (z.pageRenderSerials.get(pageNum) || 0) + 1);
}

function pruneRenderedPages(zoneNum, centerPage = zones[zoneNum].currentPage) {
  const z = zones[zoneNum];
  const minPage = Math.max(1, centerPage - RENDERED_PAGE_KEEP_BEHIND);
  const maxPage = Math.min(z.totalPages, centerPage + RENDERED_PAGE_KEEP_AHEAD);

  Array.from(z.renderedPages).forEach((pageNum) => {
    if (pageNum < minPage || pageNum > maxPage) releaseRenderedPage(zoneNum, pageNum);
  });
  z.pdfDoc?.cleanup?.();
}

function getRequiredRenderQuality(zoneNum) {
  const z = zones[zoneNum];
  const zoomBoost = z.zoomScale > 1.01 ? Math.min(2.25, z.zoomScale) : 1;
  return Math.max(PDF_RENDER_QUALITY, window.devicePixelRatio || 1) * zoomBoost;
}

function scheduleZoomQualityRender(zoneNum) {
  const z = zones[zoneNum];
  clearTimeout(z.zoomRerenderTimer);
  if (z.mode !== 'reading' || !z.pdfDoc) return;

  z.zoomRerenderTimer = setTimeout(async () => {
    if (z.mode !== 'reading' || !z.pdfDoc || z.isFlipping) return;
    z.renderedPages.delete(z.currentPage);
    z.renderedPages.delete(z.currentPage + 1);
    await renderVisibleSpread(zoneNum, z.currentPage);
    pruneRenderedPages(zoneNum);
  }, 160);
}

function getNextBookPage(zoneNum, direction) {
  const z = zones[zoneNum];
  const hasCover = z.pageFlip?.getSettings?.().showCover !== false;
  if (direction === 'next') {
    return hasCover && z.currentPage <= 1 ? 2 : z.currentPage + 2;
  }
  return hasCover && z.currentPage <= 2 ? 1 : Math.max(1, z.currentPage - 2);
}

function shouldInvertReaderNavigation(zoneNum) {
  return ACTIVE_ZONES.length === 2 && zoneNum === 1;
}

function directionFromHorizontalDelta(zoneNum, dx) {
  const direction = dx < 0 ? 'next' : 'prev';
  if (!shouldInvertReaderNavigation(zoneNum)) return direction;
  return direction === 'next' ? 'prev' : 'next';
}

function directionFromTap(zoneNum, tapX, areaW) {
  const direction = tapX < areaW / 2 ? 'prev' : 'next';
  if (!shouldInvertReaderNavigation(zoneNum)) return direction;
  return direction === 'next' ? 'prev' : 'next';
}

/**
 * Render one PDF page into one StPageFlip page.
 */
async function renderPage(zoneNum, pageNum, priority = true) {
  const z = zones[zoneNum];
  if (!z.pdfDoc) return false;

  if (pageNum < 1 || pageNum > z.totalPages) return false;
  const virtualPage = z.virtualPages[pageNum - 1];
  if (!virtualPage) return false;

  const existingPageEl = getBookPageElement(zoneNum, pageNum);
  const existingCanvas = existingPageEl?.querySelector('.flip-canvas--book') || null;
  const requiredQuality = getRequiredRenderQuality(zoneNum);
  const existingQuality = z.renderedPageQuality.get(pageNum) || 0;
  if (
    z.renderedPages.has(pageNum)
    && existingCanvas
    && existingCanvas.width > 1
    && existingCanvas.height > 1
    && existingQuality >= requiredQuality * 0.98
  ) {
    return true;
  }
  z.renderedPages.delete(pageNum);

  const renderId = (z.pageRenderSerials.get(pageNum) || 0) + 1;
  z.pageRenderSerials.set(pageNum, renderId);

  const pageEl = existingPageEl;
  const pageInner = pageEl?.querySelector('.flip-book-page__inner');
  const canvas = existingCanvas;
  if (!pageEl || !pageInner || !canvas) return false;

  const settings = z.pageFlip?.getSettings?.();
  const pageW = Math.max(1, Math.floor(settings?.width || pageEl.clientWidth || 320));
  const pageH = Math.max(1, Math.floor(settings?.height || pageEl.clientHeight || 450));

  for (let attempt = 1; attempt <= 2; attempt += 1) {
    let page = null;
    try {
      page = await z.pdfDoc.getPage(virtualPage.pdfPage);
      if (z.pageRenderSerials.get(pageNum) !== renderId || !z.pdfDoc) {
        page.cleanup?.();
        return false;
      }

      const didRender = await renderPdfSliceToCanvas(
        page,
        virtualPage.slice,
        canvas,
        pageW,
        pageH,
        () => z.pageRenderSerials.get(pageNum) === renderId && !!z.pdfDoc,
        priority,
        requiredQuality
      );
      if (!didRender || z.pageRenderSerials.get(pageNum) !== renderId || !z.pdfDoc) return false;

      z.renderedPages.add(pageNum);
      z.renderedPageQuality.set(pageNum, requiredQuality);
      applyZoomTransform(zoneNum);
      return true;
    } catch (err) {
      console.warn(`Seite ${pageNum} konnte nicht gerendert werden (Versuch ${attempt}):`, err);
      z.renderedPages.delete(pageNum);
      z.renderedPageQuality.delete(pageNum);
      if (attempt >= 2) return false;
      await nextFrame();
    } finally {
      page?.cleanup?.();
    }
  }

  return false;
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

      setupPageFlipBook(zoneNum, z.currentPage);
    });
  }, RESIZE_RERENDER_DELAY);
}

function updatePageCounter(zoneNum) {
  const z  = zones[zoneNum];
  const el = document.getElementById(`reader-pages-${zoneNum}`);
  if (!el) return;

  if (!z.totalPages) { el.textContent = ''; return; }
  const hasCover = z.pageFlip?.getSettings?.().showCover !== false;
  if ((hasCover && z.currentPage <= 1) || z.currentPage >= z.totalPages) {
    el.textContent = `${z.currentPage} / ${z.totalPages}`;
  } else {
    el.textContent = `${z.currentPage}–${Math.min(z.currentPage + 1, z.totalPages)} / ${z.totalPages}`;
  }
}

/* ── Page-flip navigation ────────────────────────────────────────────────── */

async function flipPage(zoneNum, direction) {
  const z = zones[zoneNum];
  if (z.isFlipping || !z.pdfDoc) return;
  if (z.zoomScale > 1.01) return;

  const newPage = getNextBookPage(zoneNum, direction);
  if (newPage < 1 || newPage > z.totalPages) return;

  z.isFlipping = true;
  const didRenderPrimary = await renderVisibleSpread(zoneNum, newPage);
  if (!didRenderPrimary) {
    z.isFlipping = false;
    showOverlay(zoneNum, true, 'Seite konnte nicht gerendert werden.\nBitte erneut versuchen.');
    window.setTimeout(() => hideOverlay(zoneNum), 1400);
    return;
  }
  if (direction === 'next') z.pageFlip?.flipNext();
  else z.pageFlip?.flipPrev();
  setTimeout(() => {
    z.isFlipping = false;
    pruneRenderedPages(zoneNum);
  }, 720);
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

    const currentMidClientX = (p1.clientX + p2.clientX) / 2;
    const currentMidClientY = (p1.clientY + p2.clientY) / 2;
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
    const local = getZoneLocalPoint(zoneNum, e.clientX, e.clientY);
    z.activePointers.set(e.pointerId, { x: local.x, y: local.y, clientX: e.clientX, clientY: e.clientY });
    starts.set(e.pointerId, { x: local.x, y: local.y, t: performance.now() });

    if (z.activePointers.size === 2) {
      const pointers = Array.from(z.activePointers.values());
      const p1 = pointers[0];
      const p2 = pointers[1];
      const startMidClientX = (p1.clientX + p2.clientX) / 2;
      const startMidClientY = (p1.clientY + p2.clientY) / 2;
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
        startX: local.x,
        startY: local.y,
        startPanX: z.panX,
        startPanY: z.panY,
      };
    }
  }, { passive: false });

  area.addEventListener('pointermove', (e) => {
    const z = zones[zoneNum];
    if (!z.activePointers.has(e.pointerId)) return;
    const local = getZoneLocalPoint(zoneNum, e.clientX, e.clientY);
    z.activePointers.set(e.pointerId, { x: local.x, y: local.y, clientX: e.clientX, clientY: e.clientY });

    if (z.gesture?.type === 'pinch' && z.activePointers.size >= 2) {
      e.preventDefault();
      updatePinch();
      return;
    }

    if (z.gesture?.type === 'pan' && z.gesture.pointerId === e.pointerId && z.zoomScale > 1) {
      e.preventDefault();
      z.panX = z.gesture.startPanX + (local.x - z.gesture.startX);
      z.panY = z.gesture.startPanY + (local.y - z.gesture.startY);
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
      const startMidClientX = (p1.clientX + p2.clientX) / 2;
      const startMidClientY = (p1.clientY + p2.clientY) / 2;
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
    if (hadGesture) {
      scheduleZoomQualityRender(zoneNum);
      return;
    }
    if (!start) return;

    const local = getZoneLocalPoint(zoneNum, e.clientX, e.clientY);
    const dx = local.x - start.x;
    const dy = local.y - start.y;
    const dt = performance.now() - start.t;

    if (z.zoomScale > 1.01) return;
    if (z.isFlipping) return;

    if (Math.abs(dx) > Math.abs(dy) && (Math.abs(dx) > 26 || (Math.abs(dx) > 16 && dt < 180))) {
      flipPage(zoneNum, directionFromHorizontalDelta(zoneNum, dx));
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
      const tapX = getZoneLocalPoint(zoneNum, e.clientX, e.clientY).x;
      flipPage(zoneNum, directionFromTap(zoneNum, tapX, rect.width));
    }
  });

  const clearPointer = (e) => {
    const z = zones[zoneNum];
    starts.delete(e.pointerId);
    z.activePointers.delete(e.pointerId);
    if (!z.activePointers.size) {
      const hadGesture = !!z.gesture;
      z.gesture = null;
      if (hadGesture) scheduleZoomQualityRender(zoneNum);
    }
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

  document.body.classList.toggle('taurus-players-2', ACTIVE_ZONES.length === 2);
  document.body.classList.toggle('taurus-players-4', ACTIVE_ZONES.length === 4);
  await loadCatalog();
  ACTIVE_ZONES.forEach(buildZone);

  window.addEventListener('resize', scheduleReaderRerender);
  window.visualViewport?.addEventListener('resize', scheduleReaderRerender);
  window.addEventListener('pagehide', () => closeAllReadingSessions('page-hide'));
  window.addEventListener('beforeunload', () => closeAllReadingSessions('before-unload'));
}

document.addEventListener('DOMContentLoaded', init);
