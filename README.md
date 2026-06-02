# TAURUS – UX Project

Web-based multi-touch application suite for the **TAURUS table** by [eyefactive](https://www.eyefactive.com/). Designed for deployment in **eyefactive AppSuite** as an HTML5 application.

## Project Structure

```
/
├── index.html                    # TAURUS Hub – main app launcher
├── style.css                     # Hub styles
└── apps/
    └── persona-creator/          # Persona Creator app
        ├── index.html
        ├── style.css
        └── script.js
```

## Applications

### 👥 Persona Creator
A cooperative 4-player activity where each user around the table contributes a different aspect of a shared persona.

| Zone | User | Topic | Rotation |
|------|------|-------|----------|
| 1 (bottom-right) | User 1 | Grunddaten – Name, Age, Location, Job | 0° |
| 2 (bottom-left)  | User 2 | Hobbys & Interessen | 0° |
| 3 (top-right)    | User 3 | Persönlichkeit (up to 4 traits) | 180° |
| 4 (top-left)     | User 4 | Lebenssituation – Relationship, Children, Living | 180° |

A live **Persona Preview Card** is displayed in the center of the table and updates in real-time as users make their selections. Once all fields are filled, any player can finalise the persona to reveal the completed profile.

## Running Locally

Open `index.html` in any modern browser (no build step required):

```bash
# Using Python's built-in server
python3 -m http.server 8080

# Then open http://localhost:8080
```

## Deployment (eyefactive AppSuite)

Package the entire repository as a ZIP and upload it to the AppSuite CMS. Set `index.html` as the entry point. The application runs fully client-side with no back-end dependencies.

## Global Runtime Settings

The suite now shares global settings across hub and apps via `localStorage`:

- `taurus_theme` (`dark` default, optional `light`)
- `taurus_players` (`4` default, supports `2`, `3`, `4`)
- `taurus_audio_muted` (`0` default, `1` = muted)
- `taurus_edge_light` (`1` default, `0` = homescreen Randlicht aus)

Runtime helper files:

- `shared/taurus-runtime.js` (shared theme/player/audio runtime)
- `shared/taurus-runtime.css` (shared player-layout + app light-mode fallback)

## Audio Moderation Configuration

Use `config/taurus-audio-config.js` to map moderation events to audio filenames.

- Set an event to `null` if no audio should be played.
- Place audio files in `config/audio/`.
- The hub settings contain an audio on/off toggle (mute).
- New optional hub event: `ui_click` (general click/tap feedback sound).
- New optional hub events: `bubble_tap`, `bubble_collision`.
- New global event: `global.timer_warning` (shared warning tick for timed games).
- Every game can provide `background_music` and `intro_voice`.

## Adding More Apps

1. Create a new directory under `apps/<app-name>/`
2. Add an `app-tile` entry in `index.html`
3. Implement the app following the same HTML5 / vanilla JS pattern
