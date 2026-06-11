'use strict';

window.TAURUS_AUDIO_CONFIG = {
  apps: {
    global: {
      countdown: 'countdown.mp3',
      timer_warning: 'timer.mp3',
    },
    hub: {
      background_music: null,
      background_music_track_1: 'homescreen-1.mp3',
      background_music_track_2: 'homescreen-2.mp3',
      background_music_track_3: 'homescreen-3.mp3',
      background_music_track_4: 'homescreen-4.mp3',
      background_music_track_5: 'homescreen-5.mp3',
      background_music_track_6: 'homescreen-6.mp3',
      background_music_tracks: [
        { id: 'track-1', title: 'Atmosphere', file: 'background_music_track_3' },
        { id: 'track-2', title: 'Fopihe', file: 'background_music_track_6' },
        { id: 'track-3', title: 'Aberrant', file: 'background_music_track_5' },
        { id: 'track-4', title: 'Neon Drift', file: 'background_music_track_2' },
        /*{ id: 'track-3', title: 'Eurodance', file: 'background_music_track_4' },
        { id: 'track-4', title: 'Claw Machine', file: 'background_music_track_1' }*/
      ],
      start_button: 'start-game.mp3',
      ui_click: 'click.mp3',
      bubble_tap: 'grab.mp3',
      bubble_collision: 'collision.mp3',
    },
    'circle-master': {
      detail_voice: 'circle-master-voice.wav',
      intro_voice: 'circle-master-moderation.mp3',
      background_music: 'circle-master-background.mp3',
      result_info_voice: 'circle-master-result-info-1.mp3',
      intro_icon: '⭕',
      intro_eyebrow: 'Kreis-Meister',
      intro_text: 'Willkommen zu Kreis-Meister! Ihr habt 90 Sekunden Zeit, um den perfekten Kreis zu zeichnen. Klingt leicht? Dann zeigt mal, was ihr draufhabt. Am Ende entscheidet die Genauigkeit – also ruhig bleiben, sauber ziehen und los geht’s!',
    },
    'line-master': {
      detail_voice: null,
      intro_voice: 'line-master-moderation.mp3',
      background_music: 'circle-master-background.mp3',
      result_info_voice: 'line-master-result-info-1.mp3',
      intro_icon: '━',
      intro_eyebrow: 'Linien-Meister',
      intro_text: 'Willkommen zu Linien-Meister! Ihr habt 90 Sekunden Zeit, um eine möglichst gerade Linie zu zeichnen. Ruhig ansetzen, sauber durchziehen und am Ende zählt, wer am wenigsten wackelt.',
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
      intro_voice: 'magazin-moderation-1.mp3',
      background_music: 'magazin-background.mp3',
      intro_icon: '📖',
      intro_eyebrow: 'Magazine',
      intro_text: 'Wie entsteht ein echtes Magazin? Willkommen im Get it Magazin-Archiv. Entdeckt Ausgaben vergangener Semester und erfahrt, wie Studierende des Studiengangs User Experience und Information Design im Modul Creative Writing im 6. Semester eigene Magazine entwickeln.',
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
      tick_loop: 'timer.mp3',
      result_info_voice: null,
      intro_icon: '🎨',
      intro_eyebrow: 'Farben-Duell',
      intro_text: 'Willkommen zu Farben-Duell! Schreibt zuerst eure Namen, dann entscheidet jeder für sich so schnell wie möglich, ob Farbwort und Schriftfarbe zusammenpassen.',
    },
  },
};
