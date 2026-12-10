# HUMEX

<p align="center">
  <img src="Humex%20Logo.svg" alt="HUMEX logo" width="360">
</p>

**HUMEX** stands for **Human User Experience**: a project exploring how people can learn, interact, and share experiences through playful digital environments.

## About the project

HUMEX is a collection of browser-based, multi-touch experiences developed for the **TAURUS 70-inch interactive touch table by eyefactive**. The table brings several people together around one large shared surface, where they can interact directly and at the same time.

The project is designed for **co-located groups of approximately two to four people**. Depending on the experience, participants work together, compare their results, or compete in a friendly way. The research direction is to explore how shared, hands-on interaction can make topics approachable and encourage conversation—for example, by offering playful insights into university programmes and areas of study.

HUMEX is an evolving prototype rather than a finished research product. Its experiences provide a practical basis for exploring interaction concepts and developing the project further.

## Experiences enabled by default

These are the experiences currently visible in the HUMEX launcher by default:

| Experience | What it offers |
| --- | --- |
| **Magazine** | Browse issues of the *Get it* magazine archive on the shared table. |
| **Kreis-Meister** (Circle Master) | Draw the most accurate circle you can within a time limit and compare results. |
| **Linien-Meister** (Line Master) | Test your precision by drawing the straightest line against the clock. |
| **Farben-Duell** (Colour Duel) | A multi-player Stroop challenge: decide whether the displayed word and its colour match. |

Player-count options vary by experience. The launcher and shared runtime support settings for two, three, or four participants, while individual experiences may offer a subset.

## Platform and requirements

- **Target hardware:** eyefactive TAURUS 70-inch multi-touch table.
- **Interaction:** browser-based HTML, CSS, and JavaScript; the launcher uses the Pointer Events API and supports up to ten simultaneous touch points.
- **Runtime:** a modern browser or the eyefactive AppSuite environment.
- **Build and backend:** no build step or back-end service is required; the project runs as a static web application.

The TAURUS table and AppSuite are the intended deployment environment. A desktop browser can be used to preview the interface, but it does not reproduce the shared multi-touch experience.

## Run locally

From the repository root, start a local HTTP server:

```bash
python3 -m http.server 8080
```

Then open [http://localhost:8080](http://localhost:8080) in a modern browser. Serving the files over HTTP keeps the experience close to its intended deployment environment.

## Deploy to eyefactive AppSuite

1. Package the repository contents as a ZIP file.
2. Upload the package through the AppSuite CMS.
3. Set `index.html` as the entry point.

The application runs client-side and does not require a separate server after deployment.

## Repository map

```text
.
├── index.html                 # HUMEX launcher
├── script.js                  # Launcher and experience configuration
├── style.css                  # Launcher styles
├── shared/                    # Shared TAURUS runtime and styles
├── config/                    # Audio configuration and assets
└── apps/                      # Browser-based experiences
```

## Research and collaboration

HUMEX provides a tangible platform for prototyping and discussing multi-user interaction on a large touch surface. The current experiences demonstrate different interaction patterns; the broader research direction is to develop playful ways of exploring topics such as university study programmes together.

The project is evolving, and its concepts can be extended with new experiences, interaction ideas, and evaluation in real-world settings.
