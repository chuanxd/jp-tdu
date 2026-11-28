# Repository Guidelines

## Project Structure

This is an offline, Traditional Chinese driving simulator for practicing Japan’s left-hand traffic rules. Open `index.html` in desktop Chrome or Edge to run it locally. The simulator runs directly from the checkout without a build or dependency installation.

- `simulation.js` defines routes, vehicle dynamics, and rule evaluation. `input.js` handles controls, `scene.js` draws the Canvas 2D view, and `app.js` connects these modules to the interface.
- `rules.html`, `situations.html`, and `audit.html` provide the handbook, practice cases, and editorial review tools. Preserve offline access when changing these pages.
- `assets/` holds the road texture and its license. `validation.html` hosts manual acceptance checks, and `evidence/STATUS.md` tracks results alongside screenshots and measurement files.

## Coding Style

Follow the surrounding JavaScript’s two-space indentation and camelCase names, such as `initialState` and `signalAspect`. Keep simulation calculations in `simulation.js` so Node tests can exercise them independently of rendering. Use metres for world coordinates and metres per second for simulation speed. Preserve the fixed 1/60-second step when changing input or replay handling.

## Testing

Run `node --test simulation.test.cjs` from the repository root. Add simulation regressions to that file using `node:test`, strict assertions, and test names that describe observable behavior. For example, a braking change should cover stopping distance under the affected surface conditions.

For interface changes, run `node tests/browser-smoke.mjs <port>` against an isolated Chrome or Edge session. Supply its loopback DevTools port. The test navigates the session’s first tab.

## Updating Legal Material

Run `python3 check-laws.py --date YYYY-MM-DD` with the review date to compare pinned revisions with e-Gov. Exit code 1 indicates a revision requiring review. Exit code 2 indicates the check failed. Export local editorial review data before updating the material.

## Commits and Pull Requests

Git history is unavailable in this checkout. Use a short, imperative subject such as `Fix stopping distance on snow`. In the pull request, identify the affected route or page, link any related issue, and report the checks run. Include a screenshot for visible cockpit or teaching-interface changes.
