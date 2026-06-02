'use strict';

window.TAURUS_AUDIO_CONFIG = {
  basePath: '/ux-project/config/audio/',
  apps: {
    global: {
      timer_warning: null,
    },
    hub: {
      background_music: null,
      background_music_track_1: 'homescreen-1.mp3',
      background_music_track_2: 'homescreen-2.mp3',
      background_music_track_3: 'homescreen-3.mp3',
      background_music_tracks: [
        { id: 'track-1', title: 'Ambient Pulse', file: 'background_music_track_1' },
        { id: 'track-2', title: 'Neon Drift', file: 'background_music_track_2' },
        { id: 'track-3', title: 'Atmosphere', file: 'background_music_track_3' },
      ],
      start_button: 'start-game.mp3',
      ui_click: 'click.mp3',
      bubble_tap: null,
      bubble_collision: null,
    },
    'circle-master': {
      detail_voice: 'circle-master-voice.wav',
      intro_voice: 'circle-master-moderation.mp3',
      background_music: 'circle-master-background.mp3',
      intro_icon: '⭕',
      intro_eyebrow: 'Kreis-Meister',
      intro_text: 'Willkommen bei Kreis-Meister. Zeichnet in 90 Sekunden den perfektesten Kreis. Alle Spieler treten gleichzeitig an. Sobald ihr einen gültigen Kreis gezeichnet habt, könnt ihr euren besten Versuch einreichen. Am Ende gewinnt der höchste Prozentsatz.',
    },
    'formen-meister': {
      detail_voice: null,
      intro_voice: null,
      background_music: null,
    },
    'klischee-check': {
      detail_voice: null,
      intro_voice: null,
      background_music: null,
    },
    'foto-labor': {
      detail_voice: null,
      intro_voice: null,
      background_music: null,
    },
    'perspektiven-spiegel': {
      detail_voice: null,
      intro_voice: null,
      background_music: null,
    },
    'persona-creator': {
      detail_voice: null,
      intro_voice: null,
      background_music: null,
    },
    'magazin-reader': {
      detail_voice: null,
      intro_voice: null,
      background_music: null,
    },
    'klangformen': {
      detail_voice: null,
      intro_voice: null,
      background_music: null,
    },
    'stroop-duell': {
      detail_voice: null,
      intro_voice: null,
      background_music: null,
    },
  },
};
