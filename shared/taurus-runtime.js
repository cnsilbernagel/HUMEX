'use strict';

(function taurusRuntimeBootstrap() {
  const THEME_KEY = 'taurus_theme';
  const PLAYERS_KEY = 'taurus_players';
  const MUTE_KEY = 'taurus_audio_muted';
  const GAME_MUSIC_KEY = 'taurus_game_music_enabled';
  const MODERATION_VOICE_KEY = 'taurus_moderation_voice_enabled';
  const LAUNCH_TRANSITION_DURATION_MS = 2000;
  const INTRO_MUSIC_DUCK_VOLUME = 0.2;
  const INTRO_MUSIC_DUCK_FADE_MS = 700;
  const INTRO_MUSIC_RESTORE_FADE_MS = 900;
  const INTRO_SKIP_DELAY_MS = 1500;
  const NAV_TRANSITION_DURATION_MS = 650;
  const HOME_BOOT_MODE_KEY = 'humex_home_boot_mode';
  const VALID_PLAYER_COUNTS = [2, 3, 4];
  const DEFAULT_PLAYER_COUNT = 4;
  const runtimeScriptSrc = document.currentScript?.src || '';

  let appMusicAudio = null;
  let appMusicStarted = false;
  let currentAppMusicSrc = null;
  let activeAppName = null;
  let launchGatePromise = null;
  let launchGateResolve = null;

  function ensureLaunchWaveStyles() {
    if (document.getElementById('taurusLaunchWaveStyles')) return;
    const style = document.createElement('style');
    style.id = 'taurusLaunchWaveStyles';
    style.textContent = `
      @keyframes taurusVoiceWave {
        0%, 100% { transform: scaleY(0.35); opacity: 0.48; }
        50% { transform: scaleY(1); opacity: 1; }
      }
    `;
    document.head.appendChild(style);
  }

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

    if (runtimeScriptSrc) {
      return new URL('../config/audio/', runtimeScriptSrc).toString();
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

  function createKeyAudio(appName, key, opts = {}) {
    if (isMuted()) return null;
    if (opts.requiresModerationEnabled && !isModerationVoiceEnabled()) return null;
    const src = resolveAudioFile(appName, key);
    if (!src) return null;

    const audio = new Audio(src);
    if (typeof opts.volume === 'number') audio.volume = Math.max(0, Math.min(1, opts.volume));
    return audio;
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

  async function startAppBackgroundMusic(appName, opts = {}) {
    activeAppName = appName;
    appMusicStarted = true;
    const audio = ensureAppMusic(appName);
    if (!audio) return false;
    const shouldApplyStartVolume = audio.paused || audio.currentTime === 0 || opts.forceVolume;
    if (shouldApplyStartVolume && typeof opts.volume === 'number') audio.volume = Math.max(0, Math.min(1, opts.volume));
    try {
      await audio.play();
      if (typeof opts.fadeTo === 'number') {
        fadeAppMusicTo(opts.fadeTo, opts.fadeMs || LAUNCH_TRANSITION_DURATION_MS);
      }
      return true;
    } catch (_) {
      if (typeof opts.fadeTo === 'number') audio.volume = Math.max(0, Math.min(1, opts.fadeTo));
      return false;
    }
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

  function createNavigationFadeOverlay() {
    const overlay = document.createElement('div');
    overlay.className = 'taurus-nav-transition';
    const isLight = getTheme() === 'light';
    overlay.style.cssText = `
      position: fixed; inset: 0; z-index: 10000; pointer-events: none;
      background: ${isLight ? '#f6f7fb' : 'var(--bg, #080812)'};
      opacity: 0; transition: opacity ${NAV_TRANSITION_DURATION_MS}ms ease;
    `;
    document.body.appendChild(overlay);
    requestAnimationFrame(() => { overlay.style.opacity = '1'; });
    return overlay;
  }

  function createHomeConfirmOverlay(targetHref) {
    return new Promise((resolve) => {
      const overlay = document.createElement('div');
      overlay.className = 'taurus-home-confirm';
      overlay.style.cssText = `
        position: fixed; inset: 0; z-index: 10001; display: grid; place-items: center;
        padding: clamp(20px, 4vw, 56px); background: rgba(4, 4, 12, 0.72);
        backdrop-filter: blur(10px); opacity: 0; transition: opacity 180ms ease;
      `;

      const card = document.createElement('div');
      card.style.cssText = `
        width: min(88vw, 520px); border-radius: 24px; padding: clamp(22px, 3.4vw, 34px);
        background: linear-gradient(180deg, rgba(26,26,58,0.96), rgba(14,14,34,0.96));
        border: 1px solid rgba(255,255,255,0.16); box-shadow: 0 24px 90px rgba(0,0,0,0.42);
        color: #eeeeff; display: flex; flex-direction: column; gap: 18px; text-align: center;
      `;

      const icon = document.createElement('div');
      icon.innerHTML = `
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" width="28" height="28" aria-hidden="true">
          <path d="M10.707 2.293a1 1 0 00-1.414 0l-7 7a1 1 0 001.414 1.414L4 10.414V17a1 1 0 001 1h2a1 1 0 001-1v-2a1 1 0 011-1h2a1 1 0 011 1v2a1 1 0 001 1h2a1 1 0 001-1v-6.586l.293.293a1 1 0 001.414-1.414l-7-7z"/>
        </svg>
      `;
      icon.style.cssText = `
        width: 58px; height: 58px; border-radius: 50%; margin: 0 auto 2px;
        display: grid; place-items: center; color: #c7d2fe;
        background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.14);
      `;

      const title = document.createElement('h2');
      title.textContent = 'Zurück zum Homescreen?';
      title.style.cssText = 'margin: 0; font-size: clamp(1.35rem, 3vw, 2rem); line-height: 1.1; font-weight: 900;';

      const text = document.createElement('p');
      text.textContent = 'Der aktuelle Stand dieser Anwendung wird verlassen.';
      text.style.cssText = 'margin: 0; color: rgba(238,238,255,0.72); font-size: clamp(0.88rem, 1.5vw, 1rem); line-height: 1.35;';

      const actions = document.createElement('div');
      actions.style.cssText = 'display: flex; gap: 12px; margin-top: 4px;';

      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.textContent = 'Abbrechen';
      cancel.style.cssText = `
        flex: 1; min-height: 52px; border-radius: 14px; border: 1px solid rgba(255,255,255,0.16);
        background: rgba(255,255,255,0.08); color: #eeeeff; font: inherit; font-weight: 800;
        cursor: pointer; touch-action: manipulation;
      `;

      const confirm = document.createElement('button');
      confirm.type = 'button';
      confirm.textContent = 'Zum Homescreen';
      confirm.style.cssText = `
        flex: 1; min-height: 52px; border-radius: 14px; border: none;
        background: linear-gradient(135deg,#3b82f6,#8b5cf6); color: #fff;
        font: inherit; font-weight: 900; cursor: pointer; touch-action: manipulation;
      `;

      const close = (confirmed) => {
        overlay.style.opacity = '0';
        setTimeout(() => {
          overlay.remove();
          resolve(confirmed ? targetHref : null);
        }, 180);
      };

      cancel.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        close(false);
      });
      confirm.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        close(true);
      });
      overlay.addEventListener('pointerdown', (event) => {
        if (event.target === overlay) close(false);
      });

      actions.appendChild(cancel);
      actions.appendChild(confirm);
      card.appendChild(icon);
      card.appendChild(title);
      card.appendChild(text);
      card.appendChild(actions);
      overlay.appendChild(card);
      document.body.appendChild(overlay);
      requestAnimationFrame(() => { overlay.style.opacity = '1'; });
    });
  }

  function runScreenTransition(callback, opts = {}) {
    const overlay = createNavigationFadeOverlay();
    if (opts.fadeAppMusic !== false) fadeAppMusicTo(0, NAV_TRANSITION_DURATION_MS);
    setTimeout(() => {
      if (typeof callback === 'function') callback();
      requestAnimationFrame(() => {
        overlay.style.opacity = '0';
        setTimeout(() => overlay.remove(), NAV_TRANSITION_DURATION_MS);
      });
    }, NAV_TRANSITION_DURATION_MS);
  }

  async function navigateWithTransition(targetHref, opts = {}) {
    if (opts.confirmHome) {
      const confirmedTarget = await createHomeConfirmOverlay(targetHref);
      if (!confirmedTarget) return;
      targetHref = confirmedTarget;
    }
    if (opts.homeReturn) {
      sessionStorage.setItem(HOME_BOOT_MODE_KEY, 'quick');
    }
    createNavigationFadeOverlay();
    if (opts.fadeAppMusic !== false) fadeAppMusicTo(0, NAV_TRANSITION_DURATION_MS);
    setTimeout(() => {
      window.location.href = targetHref;
    }, NAV_TRANSITION_DURATION_MS);
  }

  function reloadWithTransition(opts = {}) {
    createNavigationFadeOverlay();
    if (opts.fadeAppMusic !== false) fadeAppMusicTo(0, NAV_TRANSITION_DURATION_MS);
    setTimeout(() => {
      window.location.reload();
    }, NAV_TRANSITION_DURATION_MS);
  }

  function ensureAppControlTouchStyles() {
    if (document.getElementById('taurus-app-control-touch-styles')) return;
    const style = document.createElement('style');
    style.id = 'taurus-app-control-touch-styles';
    style.textContent = `
      .back-btn,
      [data-taurus-home-control="1"],
      [data-taurus-confirm-home="1"] {
        z-index: 3000 !important;
        pointer-events: auto !important;
        touch-action: manipulation !important;
        -webkit-tap-highlight-color: transparent !important;
      }
    `;
    document.head.appendChild(style);
  }

  function bindNavigationTransitions() {
    if (!window.location.pathname.includes('/apps/')) return;
    ensureAppControlTouchStyles();

    const handleNavigation = (event) => {
      const link = event.target.closest?.('a[href]');
      if (!link) return;
      if (event.type === 'pointerdown' && event.button && event.button !== 0) return;

      const href = link.getAttribute('href');
      if (href !== '../../' && href !== '../..' && href !== '/') return;
      if (link.dataset.taurusNoTransition === '1') return;
      if (event.type === 'click' && link.__taurusNavigationStartedAt && Date.now() - link.__taurusNavigationStartedAt < 1400) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      link.__taurusNavigationStartedAt = Date.now();
      navigateWithTransition(link.href, {
        confirmHome: link.dataset.taurusConfirmHome === '1',
        homeReturn: true,
      });
    };

    document.addEventListener('pointerdown', handleNavigation, true);
    document.addEventListener('click', handleNavigation, true);
  }

  function createLaunchOverlay(appName) {
    ensureLaunchWaveStyles();
    const appConfig = window.TAURUS_AUDIO_CONFIG?.apps?.[appName] || {};
    const label = (document.title || appName).replace(/\s+–.+$/, '').trim();
    const subtitle = appConfig.intro_text || 'Kurze Einführung zum Spiel';
    const eyebrow = appConfig.intro_eyebrow || 'Einführung';
    const icon = appConfig.intro_icon || '⭕';

    const overlay = document.createElement('div');
    overlay.style.cssText = `
      position: fixed; inset: 0; z-index: 9999; display: flex; align-items: center; justify-content: center;
      padding: clamp(24px, 5vw, 72px); background:
        radial-gradient(circle at 50% 25%, rgba(244,63,94,0.20), transparent 34%),
        radial-gradient(circle at 18% 82%, rgba(59,130,246,0.14), transparent 28%),
        var(--bg, #080812);
      transition: opacity 420ms ease;
    `;

    const card = document.createElement('div');
    card.style.cssText = `
      width: min(88vw, 760px); border-radius: 28px; border: 1px solid rgba(255,255,255,0.18);
      background: linear-gradient(180deg, rgba(18,18,42,0.96), rgba(8,8,18,0.94));
      color: #fff; padding: clamp(26px,4vw,48px); box-shadow: 0 24px 90px rgba(0,0,0,0.42);
      display: flex; flex-direction: column; align-items: center; gap: 18px; text-align: center;
      position: relative;
    `;

    const iconEl = document.createElement('div');
    iconEl.textContent = icon;
    iconEl.style.cssText = `
      width: 74px; height: 74px; display: grid; place-items: center; border-radius: 24px;
      background: rgba(244,63,94,0.16); border: 1px solid rgba(244,63,94,0.32);
      box-shadow: 0 0 42px rgba(244,63,94,0.22); font-size: 2.4rem;
    `;

    const eyebrowEl = document.createElement('div');
    eyebrowEl.textContent = eyebrow;
    eyebrowEl.style.cssText = `
      color: #fda4af; font-size: 0.78rem; font-weight: 800; letter-spacing: 0.12em;
      text-transform: uppercase;
    `;

    const titleEl = document.createElement('h2');
    titleEl.textContent = label;
    titleEl.style.cssText = 'margin: 0; font-size: clamp(2rem, 5vw, 4rem); line-height: 1; font-weight: 900;';
    const subtitleEl = document.createElement('p');
    subtitleEl.textContent = subtitle;
    subtitleEl.style.cssText = `
      margin: 0; max-width: 52rem; font-size: clamp(1rem, 1.8vw, 1.35rem);
      line-height: 1.55; color: rgba(255,255,255,0.82);
    `;

    const listeningEl = document.createElement('div');
    listeningEl.textContent = 'Moderation läuft';
    listeningEl.style.cssText = `
      margin-top: 4px; display: inline-flex; align-items: center; gap: 10px;
      padding: 9px 15px; border-radius: 999px; color: rgba(255,255,255,0.76);
      background: rgba(255,255,255,0.07); border: 1px solid rgba(255,255,255,0.10);
      font-size: 0.88rem; font-weight: 700;
    `;

    const waveEl = document.createElement('div');
    waveEl.setAttribute('aria-hidden', 'true');
    waveEl.style.cssText = `
      display: flex; align-items: center; justify-content: center; gap: 5px;
      height: 30px; margin-top: -6px;
    `;
    [0, 1, 2, 3, 4].forEach((idx) => {
      const bar = document.createElement('span');
      bar.style.cssText = `
        width: 5px; height: 24px; border-radius: 999px;
        background: linear-gradient(180deg, rgba(255,255,255,0.92), rgba(147,170,255,0.6));
        transform-origin: center; animation: taurusVoiceWave 820ms ease-in-out infinite;
        animation-delay: ${idx * 95}ms;
      `;
      waveEl.appendChild(bar);
    });

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.setAttribute('aria-label', 'Moderation überspringen');
    skipBtn.dataset.taurusIntroSkip = '1';
    skipBtn.innerHTML = `
      <svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true" focusable="false">
        <path d="M4.5 6.5 12 14l-7.5 7.5" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M14 6.5 21.5 14 14 21.5" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M24 6.5v15" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/>
      </svg>
    `;
    skipBtn.style.cssText = `
      position: absolute; right: 16px; bottom: 16px; z-index: 4; width: 44px; height: 44px;
      display: grid; place-items: center; border: 1px solid rgba(255,255,255,0.14);
      border-radius: 999px; background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.9);
      padding: 0; line-height: 1;
      cursor: pointer; touch-action: manipulation; opacity: 0; pointer-events: none;
      transform: translateY(4px); transition: opacity 420ms ease, transform 420ms ease, background 180ms ease;
    `;

    const startBtn = document.createElement('button');
    startBtn.type = 'button';
    startBtn.textContent = 'Starten';
    startBtn.style.cssText = `
      border: none; border-radius: 999px; padding: 12px 24px; font-weight: 800; font-size: 1rem;
      background: linear-gradient(135deg,#3b82f6,#8b5cf6); color: #fff; cursor: pointer;
      align-self: center;
    `;

    card.appendChild(iconEl);
    card.appendChild(eyebrowEl);
    card.appendChild(titleEl);
    card.appendChild(subtitleEl);
    card.appendChild(listeningEl);
    card.appendChild(waveEl);
    card.appendChild(skipBtn);
    card.appendChild(startBtn);
    card.hidden = true;
    overlay.appendChild(card);
    return { overlay, startBtn, skipBtn, card };
  }

  function waitForAudioEnd(audio) {
    if (!audio) return Promise.resolve();
    return new Promise((resolve) => {
      if (audio.ended) {
        resolve();
        return;
      }
      audio.addEventListener('ended', resolve, { once: true });
      audio.addEventListener('error', resolve, { once: true });
    });
  }

  function finishLaunchOverlay(overlay) {
    if (!launchGateResolve) return;
    fadeAppMusicTo(1, INTRO_MUSIC_RESTORE_FADE_MS);
    overlay.style.opacity = '0';
    setTimeout(() => {
      overlay.remove();
      if (launchGateResolve) launchGateResolve();
      launchGateResolve = null;
    }, 420);
  }

  async function runAutomaticLaunchIntro(appName, overlay, card, skipBtn) {
    await startAppBackgroundMusic(appName);
    const introVoice = createKeyAudio(appName, 'intro_voice', { requiresModerationEnabled: true, volume: 1 });
    let introFinished = false;

    if (introVoice) {
      setTimeout(() => {
        if (!introFinished) fadeAppMusicTo(INTRO_MUSIC_DUCK_VOLUME, INTRO_MUSIC_DUCK_FADE_MS);
      }, Math.max(0, LAUNCH_TRANSITION_DURATION_MS - INTRO_MUSIC_DUCK_FADE_MS));
    }

    setTimeout(async () => {
      card.hidden = false;
      let skipHandled = false;

      const revealSkipButton = () => {
        if (skipBtn && launchGateResolve && document.body.contains(skipBtn)) {
          skipBtn.style.opacity = '1';
          skipBtn.style.pointerEvents = 'auto';
          skipBtn.style.transform = 'translateY(0)';
        }
      };

      const eventHitsSkipButton = (event) => {
        if (!skipBtn || skipBtn.style.pointerEvents !== 'auto') return false;
        if (event.target?.closest?.('[data-taurus-intro-skip="1"]')) return true;
        const rect = skipBtn.getBoundingClientRect();
        const contains = (x, y) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
        if (event.changedTouches?.length) {
          return Array.from(event.changedTouches).some((touch) => contains(touch.clientX, touch.clientY));
        }
        if (Number.isFinite(event.clientX) && Number.isFinite(event.clientY)) {
          return contains(event.clientX, event.clientY);
        }
        return false;
      };

      const removeSkipListeners = () => {
        document.removeEventListener('pointerdown', handleSkipPointerDown, true);
        document.removeEventListener('touchstart', handleSkipPointerDown, true);
      };

      const activateSkip = (event) => {
        if (skipHandled || !launchGateResolve || !eventHitsSkipButton(event)) return;
        skipHandled = true;
        removeSkipListeners();
        event.preventDefault?.();
        event.stopPropagation?.();
        if (introVoice) {
          introVoice.pause();
          introVoice.currentTime = 0;
        }
        finishLaunchOverlay(overlay);
      };

      function handleSkipPointerDown(event) {
        activateSkip(event);
      }

      if (skipBtn) {
        document.addEventListener('pointerdown', handleSkipPointerDown, true);
        document.addEventListener('touchstart', handleSkipPointerDown, { capture: true, passive: false });
        skipBtn.addEventListener('pointerdown', (e) => {
          e.stopPropagation();
          activateSkip(e);
        });
      }

      if (introVoice) {
        try {
          const voiceFinished = waitForAudioEnd(introVoice);
          await introVoice.play();
          setTimeout(revealSkipButton, INTRO_SKIP_DELAY_MS);
          await voiceFinished;
        } catch (_) {
          // If autoplay is blocked, continue so the game is not stuck behind the launch gate.
          setTimeout(revealSkipButton, INTRO_SKIP_DELAY_MS);
        }
      } else {
        setTimeout(revealSkipButton, INTRO_SKIP_DELAY_MS);
      }

      introFinished = true;
      removeSkipListeners();
      finishLaunchOverlay(overlay);
    }, LAUNCH_TRANSITION_DURATION_MS);
  }

  function initLaunchGate() {
    if (!window.location.pathname.includes('/apps/')) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('taurus_launch') !== '1') return;

    launchGatePromise = new Promise((resolve) => {
      launchGateResolve = resolve;
    });

    const appName = appNameFromPath();
    const { overlay, startBtn, skipBtn, card } = createLaunchOverlay(appName);
    document.body.appendChild(overlay);
    startBtn.hidden = true;

    runAutomaticLaunchIntro(appName, overlay, card, skipBtn);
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
    navigateWithTransition,
    reloadWithTransition,
    runScreenTransition,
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
    startAppBackgroundMusic,
    syncAppBackgroundMusic,
    fadeAppMusicTo,
    playTimerWarning: () => playKey('global', 'timer_warning'),
  };

  document.addEventListener('DOMContentLoaded', () => {
    applyTheme();
    applyPlayerCount();
    bindAppMusicStart();
    bindNavigationTransitions();
    initLaunchGate();
  });
})();
