'use strict';

(function taurusRuntimeBootstrap() {
  const THEME_KEY = 'taurus_theme';
  const PLAYERS_KEY = 'taurus_players';
  const MUTE_KEY = 'taurus_audio_muted';
  const GAME_MUSIC_KEY = 'taurus_game_music_enabled';
  const MODERATION_VOICE_KEY = 'taurus_moderation_voice_enabled';
  const LAUNCH_TRANSITION_DURATION_MS = 3000;
  const INTRO_MUSIC_DUCK_VOLUME = 0.2;
  const INTRO_MUSIC_DUCK_FADE_MS = 350;
  const VALID_PLAYER_COUNTS = [2, 3, 4];
  const DEFAULT_PLAYER_COUNT = 4;

  let appMusicAudio = null;
  let appMusicStarted = false;
  let currentAppMusicSrc = null;
  let activeAppName = null;
  let launchGatePromise = null;
  let launchGateResolve = null;

  const appNameFromPath = () => {
    const match = window.location.pathname.match(/apps\/([^/]+)/);
    return match ? match[1] : 'hub';
  };

  const clampPlayers = (value) => (VALID_PLAYER_COUNTS.includes(value) ? value : DEFAULT_PLAYER_COUNT);

  const getTheme = () => (localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark');
  const getPlayerCount = () => {
    const raw = localStorage.getItem(PLAYERS_KEY);
    if (raw === null) return DEFAULT_PLAYER_COUNT;
    return clampPlayers(parseInt(raw, 10));
  };
  const isMuted = () => localStorage.getItem(MUTE_KEY) === '1';
  const isGameMusicEnabled = () => localStorage.getItem(GAME_MUSIC_KEY) !== '0';
  const isModerationVoiceEnabled = () => localStorage.getItem(MODERATION_VOICE_KEY) !== '0';

  const setTheme = (theme) => {
    localStorage.setItem(THEME_KEY, theme === 'light' ? 'light' : 'dark');
    applyTheme();
  };

  const setPlayerCount = (count) => {
    const safe = clampPlayers(parseInt(count, 10));
    localStorage.setItem(PLAYERS_KEY, String(safe));
    applyPlayerCount();
  };

  const setMuted = (muted) => {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  };

  const setGameMusicEnabled = (enabled) => {
    localStorage.setItem(GAME_MUSIC_KEY, enabled ? '1' : '0');
    syncAppBackgroundMusic();
  };

  const setModerationVoiceEnabled = (enabled) => {
    localStorage.setItem(MODERATION_VOICE_KEY, enabled ? '1' : '0');
  };

  function applyTheme() {
    const isLight = getTheme() === 'light';
    document.body.classList.toggle('light-mode', isLight);

    if (window.location.pathname.includes('/apps/')) {
      document.body.classList.add('taurus-app-theme');
    }
  }

  function applyPlayerCount() {
    const count = getPlayerCount();
    document.body.classList.remove('taurus-players-2', 'taurus-players-3', 'taurus-players-4');
    document.body.classList.add(`taurus-players-${count}`);
    document.body.dataset.taurusPlayers = String(count);
  }

  const configBase = () => {
    const explicit = window.TAURUS_AUDIO_CONFIG?.basePath;
    if (typeof explicit === 'string' && explicit.length > 0) {
      try {
        return new URL(explicit, window.location.href).toString();
      } catch (_) {
        // fall through
      }
    }

    const scriptEl = document.currentScript;
    if (scriptEl?.src) {
      return new URL('../config/audio/', scriptEl.src).toString();
    }

    return '/config/audio/';
  };

  const resolveAudioFile = (appName, key) => {
    const appCfg = window.TAURUS_AUDIO_CONFIG?.apps?.[appName];
    if (!appCfg || !(key in appCfg)) return null;
    const file = appCfg[key];
    if (!file || file === 'null') return null;

    try {
      return new URL(file, configBase()).toString();
    } catch (_) {
      return null;
    }
  };

  async function playKey(appName, key, opts = {}) {
    if (isMuted()) return false;
    if (opts.requiresModerationEnabled && !isModerationVoiceEnabled()) return false;
    const src = resolveAudioFile(appName, key);
    if (!src) return false;

    try {
      const audio = new Audio(src);
      if (typeof opts.volume === 'number') audio.volume = Math.max(0, Math.min(1, opts.volume));
      await audio.play();
      return true;
    } catch (_) {
      return false;
    }
  }

  async function playSequence(appName, keys, gapMs = 120) {
    for (let i = 0; i < keys.length; i++) {
      // eslint-disable-next-line no-await-in-loop
      await playKey(appName, keys[i]);
      if (gapMs > 0 && i < keys.length - 1) {
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => setTimeout(resolve, gapMs));
      }
    }
  }

  function ensureAppMusic(appName) {
    const src = resolveAudioFile(appName, 'background_music');
    if (!src || !isGameMusicEnabled() || isMuted()) {
      if (appMusicAudio) appMusicAudio.pause();
      return null;
    }
    if (!appMusicAudio || currentAppMusicSrc !== src) {
      appMusicAudio = new Audio(src);
      appMusicAudio.loop = true;
      appMusicAudio.volume = 1;
      currentAppMusicSrc = src;
    }
    return appMusicAudio;
  }

  function syncAppBackgroundMusic() {
    if (!activeAppName || activeAppName === 'hub') return;
    const audio = ensureAppMusic(activeAppName);
    if (!audio) return;
    if (appMusicStarted) audio.play().catch(() => {});
  }

  function bindAppMusicStart() {
    const appName = appNameFromPath();
    if (appName === 'hub') return;
    activeAppName = appName;
    syncAppBackgroundMusic();

    const start = () => {
      appMusicStarted = true;
      syncAppBackgroundMusic();
    };
    window.addEventListener('pointerdown', start, { once: true });
  }

  function fadeAppMusicTo(targetVolume, durationMs = LAUNCH_TRANSITION_DURATION_MS) {
    return new Promise((resolve) => {
      if (!appMusicAudio) {
        resolve();
        return;
      }
      const from = appMusicAudio.volume;
      const to = Math.max(0, Math.min(1, targetVolume));
      if (durationMs <= 0 || Math.abs(to - from) < 0.001) {
        appMusicAudio.volume = to;
        resolve();
        return;
      }
      const start = performance.now();
      const step = () => {
        const elapsed = performance.now() - start;
        const t = Math.min(1, elapsed / durationMs);
        appMusicAudio.volume = from + (to - from) * t;
        if (t < 1) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  }

  function createLaunchOverlay(appName) {
    const appConfig = window.TAURUS_AUDIO_CONFIG?.apps?.[appName] || {};
    const label = (document.title || appName).replace(/\s+–.+$/, '').trim();
    const subtitle = appConfig.intro_text || 'Kurze Einführung zum Spiel';

    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: fixed; inset: 0; z-index: 9999; display: flex; align-items: center; justify-content: center;
      background: var(--bg, #080812); transition: opacity 420ms ease;
    `;

    const card = document.createElement('div');
    card.style.cssText = `
      width: min(90vw, 640px); border-radius: 24px; border: 1px solid rgba(255,255,255,0.18);
      background: rgba(10,10,28,0.9); color: #fff; padding: clamp(24px,4vw,40px);
      display: flex; flex-direction: column; gap: 16px; text-align: center;
    `;

    const titleEl = document.createElement('h2');
    titleEl.textContent = label;
    titleEl.style.margin = '0';
    const subtitleEl = document.createElement('p');
    subtitleEl.textContent = subtitle;
    subtitleEl.style.margin = '0';
    subtitleEl.style.opacity = '0.8';

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.textContent = 'Starten';
    startBtn.style.cssText = `
      border: none; border-radius: 999px; padding: 12px 24px; font-weight: 800; font-size: 1rem;
      background: linear-gradient(135deg,#3b82f6,#8b5cf6); color: #fff; cursor: pointer;
      align-self: center;
    `;

    card.appendChild(titleEl);
    card.appendChild(subtitleEl);
    card.appendChild(startBtn);
    card.hidden = true;
    overlay.appendChild(card);
    return { overlay, startBtn, card };
  }

  function initLaunchGate() {
    if (!window.location.pathname.includes('/apps/')) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('taurus_launch') !== '1') return;

    launchGatePromise = new Promise((resolve) => {
      launchGateResolve = resolve;
    });

    const appName = appNameFromPath();
    const { overlay, startBtn, card } = createLaunchOverlay(appName);
    document.body.appendChild(overlay);

    setTimeout(() => {
      card.hidden = false;
      playKey(appName, 'intro_voice', { requiresModerationEnabled: true, volume: 1 }).then((played) => {
        if (played) fadeAppMusicTo(INTRO_MUSIC_DUCK_VOLUME, INTRO_MUSIC_DUCK_FADE_MS);
      });
    }, LAUNCH_TRANSITION_DURATION_MS);

    startBtn.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      playKey('hub', 'start_button');
      fadeAppMusicTo(1, 260);
      overlay.style.opacity = '0';
      setTimeout(() => {
        overlay.remove();
        if (launchGateResolve) launchGateResolve();
        launchGateResolve = null;
      }, 380);
    });
  }

  function awaitLaunchStart() {
    return launchGatePromise || Promise.resolve();
  }

  window.TaurusRuntime = {
    keys: { THEME_KEY, PLAYERS_KEY, MUTE_KEY, GAME_MUSIC_KEY, MODERATION_VOICE_KEY },
    appNameFromPath,
    getTheme,
    setTheme,
    getPlayerCount,
    setPlayerCount,
    isMuted,
    setMuted,
    isGameMusicEnabled,
    setGameMusicEnabled,
    isModerationVoiceEnabled,
    setModerationVoiceEnabled,
    applyTheme,
    applyPlayerCount,
    awaitLaunchStart,
  };

  window.TaurusAudio = {
    resolveAudioFile,
    playKey,
    playSequence,
    isMuted,
    setMuted,
    isGameMusicEnabled,
    setGameMusicEnabled,
    isModerationVoiceEnabled,
    setModerationVoiceEnabled,
    syncAppBackgroundMusic,
    fadeAppMusicTo,
    playTimerWarning: () => playKey('global', 'timer_warning'),
  };

  document.addEventListener('DOMContentLoaded', () => {
    applyTheme();
    applyPlayerCount();
    bindAppMusicStart();
    initLaunchGate();
  });
})();
