# Phase 4 calculation-experience validation

Status: Complete in Chromium; Gecko and WebKit not tested

Verified: 2026-08-08

## Outcome

The page now loads and verifies the content-addressed DE442 asset in a module worker, calculates the current URL-backed route, and replaces the Phase 1 fixture with real primary and optional low-delta-v results. Superseded calculations terminate with their worker; the last settled result remains visibly stale until its replacement arrives. Manual 365-date searches report progress, yield for cancellation, keep their result out of the URL, and apply the winning date only through a separate **Use this date** action.

The result and details surfaces expose total delta-v, departure/capture burns, v-infinity values, departure/arrival epochs, duration, Lambert branch/iterations, solar clearance, effective horizon, endpoint plane mode, 100,000 km reference-orbit assumption, model/data versions, limitations, and the next idealized Hohmann opportunity.

## Visualization

All nine labeled body anchors use one synchronized DE442 state snapshot at the settled departure epoch. Positions are rotated into ECLIPJ2000 and projected with one fixed logarithmic radial transform, preserving direction and radial ordering while keeping Mercury and Pluto selectable. Canvas 2D draws the selected departure-to-arrival presentation; a screen-reader-only text equivalent describes every anchor and the selected route. ResizeObserver redraws the canvas, reduced motion requires no animation, and deterministic label collision adjustment separates close labels. **Not to scale** remains visible.

The reviewed fixed 2030-01-15 dark-theme baselines are:

- `tests/browser/app-shell.spec.ts-snapshots/calculated-result-dark-chromium-win32.png`
- `tests/browser/app-shell.spec.ts-snapshots/ephemeris-orbit-view-dark-chromium-win32.png`

## Verification

- `npm test -- --run`: 119 tests passed across 15 files.
- `npm run typecheck`: passed.
- `npm run build`: passed and emitted the calculation worker as a separate production chunk.
- `npm run test:browser -- --project=chromium`: 21 flows passed.

Browser coverage includes fixed/default and custom durations, standard/extended precision, full-plane/best-case modes, optional low-delta-v comparison, restored URLs, stale/loading/error/retry states, manual search/use-date, cancellation on changed input, real date-position changes, assumptions/details, keyboard/map selection, 320 px width, 200% text scaling, reduced motion, dark/light contrast, unique IDs, named controls, and visual regression.

Chromium/Blink passed. Firefox/Gecko and Safari/WebKit are explicitly **not tested**; no compatibility result is inferred for either engine.
