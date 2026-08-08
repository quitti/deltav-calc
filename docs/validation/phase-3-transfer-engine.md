# Phase 3 transfer-engine validation

Status: Complete locally; Chromium feasibility evidence passed, Gecko and WebKit not tested

Verified: 2026-08-08

## Implemented model

The production engine implements the approved `lambert-bary100k-v1` model: heliocentric DE442 barycenter states, a zero-revolution prograde Izzo transfer, circular 100,000 km endpoint reference orbits, full plane-change or optimistic best-case endpoint burns, flown-arc solar clearance, deterministic duration refinement, optional expanded low-delta-v search, exactly 365 manual departure candidates when coverage permits, and the next idealized Hohmann opportunity.

All failures that can arise from invalid inputs, collinear geometry, non-convergence, solar intersection, ephemeris coverage, cancellation, or no valid transfer remain explicit typed states. Calculation work has a module-worker protocol with loading, progress, result, cancellation, and error messages. The application integration in Phase 4 must terminate and replace a worker when ordinary synchronous calculations are superseded; the manual best-day loop additionally yields between dates and observes cancellation.

## Independent reference coverage

- 30 fixed transfers generated from direct DE442 SPICE states with LambertHub Gooding as the primary generator and Izzo as its cross-check. The production Izzo port matches all valid reference velocity components within `1e-9 km/s`; one fixture is the intentional flown-arc solar rejection.
- Six optimized-duration cases covering inner, outer, Pluto, inward/outward, best-case alignment, 720 days, expanded horizons, and upper-coverage clipping.
- Two exhaustive 365-date searches, including the independent Earth-to-Mars winner and an upper-coverage case.
- Nine idealized Hohmann opportunities covering inward/outward routes, inner/outer systems, Pluto, synodic wrap, and coverage-clipped unavailability.
- Two explicit no-valid-transfer references for solar intersection and exhausted arrival coverage.

The production tests also cover custom duration limits, shortened best-day candidate counts, deterministic tie order, identical repeated serialization, worker progress, and cancellation. Outer-system duration minima can be extremely flat: the validated compressed ephemeris shifts the Venus-to-Pluto low-delta-v duration by about 0.00836 days while the optimized delta-v remains within the approved `0.0001 km/s` accuracy gate. Duration is therefore tested at a physically honest tolerance independently from delta-v.

## Repeatability and performance evidence

The complete 114-test suite passed three consecutive fixed-input runs in 5.145 s, 5.381 s, and 4.331 s wall time on the current Windows development machine before the final custom-limit/tie additions. The final suite, data verifier, strict typecheck, and production build are required to pass at the phase checkpoint.

The production numerical core is the same tested representation and zero-revolution algorithm measured in the Phase 0 Chromium module-worker benchmark:

| Workload | Chromium median | Outcome |
| --- | ---: | --- |
| Primary Earth-to-Venus, 720 days | 7.4 ms | Passed |
| Expanded Pluto-to-Venus, 32,462.120794 days | 282.6 ms | Passed |
| Manual Earth-to-Mars, 365 dates | 1,923.0 ms | Passed with progress/cancellation requirement |

Those measurements establish the representative browser/mobile-class feasibility budget, but Phase 4 must re-run browser-level integration against the production worker bundle. Chromium/Blink is the only tested engine. Firefox/Gecko and Safari/WebKit remain explicitly **not tested** and no pass is inferred.

## Licensing provenance

The browser solver is ported directly from poliastro 0.17.0's MIT-licensed Izzo implementation and helper. Exact archive/source hashes and the full required notice are recorded in `THIRD_PARTY_NOTICES.md`. LambertHub remains a non-deployed independent reference-generator dependency and is conservatively treated as GPL-3.0 because its 1.0.0 distribution contains contradictory license metadata.
