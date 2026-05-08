'use strict';

(function taurusRuntimeBootstrap() {
  const THEME_KEY = 'taurus_theme';
  const PLAYERS_KEY = 'taurus_players';
  const MUTE_KEY = 'taurus_audio_muted';
  const VALID_PLAYER_COUNTS = [2, 3, 4];
  const DEFAULT_PLAYER_COUNT = 4;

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

  async function playKey(appName, key) {
    if (isMuted()) return false;
    const src = resolveAudioFile(appName, key);
    if (!src) return false;

    try {
      const audio = new Audio(src);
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

  window.TaurusRuntime = {
    keys: { THEME_KEY, PLAYERS_KEY, MUTE_KEY },
    appNameFromPath,
    getTheme,
    setTheme,
    getPlayerCount,
    setPlayerCount,
    isMuted,
    setMuted,
    applyTheme,
    applyPlayerCount,
  };

  window.TaurusAudio = {
    resolveAudioFile,
    playKey,
    playSequence,
    isMuted,
    setMuted,
  };

  document.addEventListener('DOMContentLoaded', () => {
    applyTheme();
    applyPlayerCount();
  });
})();
