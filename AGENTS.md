# Repository Guidelines

## Project Structure

This is an open-source, Traditional Chinese 3D driving simulator for practicing Japan’s left-hand traffic rules and winter right-hand-drive (RHD) operation. It uses standard ES modules managed with `npm` and bundled by **Vite** (multi-page app), with `three` installed as an npm dependency.

- `index.html` is the primary cockpit simulator entry point. `pages/` holds standalone secondary pages (`rules.html`, `situations.html`, `audit.html`, `validation.html`).
- `src/core/simulation.js` defines routes, vehicle dynamics, and rule evaluation as a pure ES module with no DOM/WebGL dependency so Node tests exercise it directly.
- `src/render/scene.js` renders the Three.js WebGL world and Yaris cockpit view, importing `three` from npm and static textures from `src/assets/textures/`.
- `src/input/controls.js`, `src/audio/synth.js`, `src/handbook/`, `src/pages/`, and `src/styles/main.css` organize controls, Web Audio synthesis, handbook/situations components, page entry scripts, and styles.
- `public/data/` holds the large pinned Japanese legal datasets (`rules.js`, `regional-rules.js`, `national-material.js`) served statically and lazy-loaded on demand so the main cockpit bundle stays fast.
- `scripts/` contains Python maintenance utilities (`check-laws.py`, `extract-law-material.py`).
- `tests/` contains Node unit tests (`simulation.test.mjs`) and end-to-end browser smoke checks (`browser-smoke.mjs`).
- `docs/` holds public documentation, curated screenshots (`docs/screenshots/`), archived design plans (`docs/plans/`), and third-party notices (`docs/THIRD_PARTY_NOTICES.md`).

## Development Commands

- `npm install`: Install dependencies (`three`, `vite`).
- `npm run dev`: Start the local Vite development server.
- `npm run build`: Build the production static bundle into `dist/` (compatible with GitHub Pages).
- `npm run preview`: Preview the production build locally.

## Coding Style

Follow the surrounding JavaScript’s two-space indentation, ES module imports/exports, and camelCase names, such as `initialState` and `signalAspect`. Keep simulation calculations in `src/core/simulation.js` pure and independent of rendering or browser globals. Use metres for world coordinates and metres per second for simulation speed. Preserve the fixed 1/60-second step when changing input or replay handling. Do not vendor third-party npm packages into `assets/` or commit `node_modules/` or `dist/`.

## Testing

Run `npm test` (`node --test tests/simulation.test.mjs`) from the repository root. Add simulation regressions to `tests/simulation.test.mjs` using `node:test`, strict assertions, and test names that describe observable behavior.

For interface changes, run `npm run build` and verify with `node tests/browser-smoke.mjs <devtools-port> [base-url]` against an isolated Chrome or Edge session serving the app over HTTP (e.g., `npm run preview`).

## Updating Legal Material

Run `python3 scripts/check-laws.py --date YYYY-MM-DD` with the review date to compare pinned revisions in `public/data/rules.js` with e-Gov. Exit code 1 indicates a revision requiring review; exit code 2 indicates the check failed. Run `python3 scripts/extract-law-material.py --output public/data/national-material.js` to rebuild supplementary provisions and attachments from the pinned revisions. Export local editorial review data before updating legal datasets.

## Commits and Pull Requests

Use a short, imperative subject such as `Fix stopping distance on snow`. In the pull request, identify the affected route or page, link any related issue, and report the checks run (`npm test`, `npm run build`, and smoke tests if UI changed). Include screenshots for visible cockpit or teaching-interface changes.
