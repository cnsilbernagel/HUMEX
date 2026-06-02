'use strict';

window.TAURUS_AUDIO_CONFIG = {
  basePath: '/ux-project/config/audio/',
  apps: {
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
      start_button: 'start-button.wav',
      ui_click: 'ui-click.wav',
    },
    'circle-master': {
      detail_voice: 'circle-master-voice.wav',
    },
    'klischee-check': {
      detail_voice: null,
    },
    'foto-labor': {
      detail_voice: null,
    },
    'perspektiven-spiegel': {
      detail_voice: null,
    },
    'persona-creator': {
      detail_voice: null,
    },
    'magazin-reader': {
      detail_voice: null,
    },
    'klangformen': {
      detail_voice: null,
    },
    'stroop-duell': {
      detail_voice: null,
    },
  },
};
