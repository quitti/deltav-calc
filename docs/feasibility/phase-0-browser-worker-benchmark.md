# Phase 0 browser worker benchmark

Status: Complete with Chromium passed; Gecko and WebKit not tested

Verified: 2026-08-08

Machine-readable evidence: [`phase-0-browser-worker-benchmark.json`](phase-0-browser-worker-benchmark.json)

## Outcome

The single compressed ephemeris asset and a robust zero-revolution Izzo worker solver are feasible in Chromium. The browser fetched and Brotli-decoded the 11,469,714-byte asset to 12,584,088 bytes in roughly 132 ms on repeated localhost runs, then parsed its typed-array views in about 0.2 ms.

All timed calculations ran inside a module Web Worker. The main page remained independently controllable and terminating the worker registered below the available performance-timer resolution.

The current browser-control environment exposes only the Codex in-app Chromium browser. No Gecko or WebKit instance was available. By project decision, Phase 0 records both engines as **not tested** rather than treating them as pending or inferring cross-engine success. This closes the feasibility task, but cross-engine compatibility remains an explicit release risk to verify before a production release.

## Accuracy gates before timing

The browser feasibility port uses the zero-revolution portion of Izzo 2015. Before browser timing, Node/V8 replayed all 30 direct-state fixed fixtures:

| Check | Result |
| --- | ---: |
| Fixed cases | 30 |
| Solver failures | 0 |
| Maximum departure-velocity difference | `2.1356e-12 km/s` |
| Maximum arrival-velocity difference | `1.4948e-12 km/s` |
| Maximum analytic/reference flown-arc-radius difference | `0.0000143 km` |

The worker's fixed Earth-to-Mars smoke case used the compressed browser ephemeris rather than direct SPICE states. Its endpoint position differences were 2.03 m and 2.72 m, and its Lambert endpoint-velocity differences remained below `3.61e-10 km/s`.

An initially tested Vallado universal-variable port failed 9 of the 30 outer/long fixed cases. LambertHub's own Vallado implementation reproduced at least the first investigated failure, proving it was an algorithm limitation rather than merely a JavaScript transcription error. Vallado is therefore rejected as the production baseline despite acceptable speed on converged cases.

## Chromium results

Environment: Codex in-app browser, Chromium/Blink, reported Chrome 150 user agent on Windows.

Each final workload timing is the median of five runs after one browser load. Searches include integer-day coverage, every valid coarse local-minimum seed, one-second bounded refinement, the selected plane mode, deterministic tie-breaking, and analytic flown-arc solar rejection.

| Workload | Evaluations | Refinement seeds | Median |
| --- | ---: | ---: | ---: |
| Primary Earth-to-Venus, 720-day horizon | 914 | 7 | **7.4 ms** |
| Expanded Pluto-to-Venus, 32,462.120794-day horizon | 40,603 | 291 | **282.6 ms** |
| Manual Earth-to-Mars, exactly 365 departure dates | 298,981 | per-date | **1,923.0 ms** |

The complete worker reproduced the independent search fixtures:

- Earth-to-Venus: selected duration differs by about 0.39 seconds and delta-v by `2.79e-8 km/s`.
- Pluto-to-Venus: selected the identical `29710.478558844807`-day duration and differs by `3.48e-8 km/s`.
- Manual Earth-to-Mars: selected the same departure date and differs by about 0.39 seconds and `5.14e-9 km/s`.

All differences are comfortably inside the approved one-second refinement and `0.0001 km/s` production tolerance.

## Interpretation

- One immutable ephemeris asset remains credible. Load/decode dominates an ordinary primary calculation, and immutable browser caching should amortize it.
- Primary and even extreme expanded-horizon searches are comfortably sub-second on the measured Chromium environment.
- The exhaustive manual 365-date action takes about two seconds and therefore needs visible progress, cancellation, and a deliberate button exactly as specified.
- Worker cancellation should terminate and replace the worker. A message-only cancellation flag cannot interrupt a worker trapped in a synchronous calculation loop until that loop yields.
- The timing harness is feasibility code. Its validated Izzo M=0 and analytic arc-clearance formulas are candidates for Phase 3, but must be moved into production through tests rather than copied without review.

## Browser-engine status

| Engine | Phase 0 status | Evidence |
| --- | --- | --- |
| Chromium/Blink | Passed | Five-run accuracy, timing, loading, worker, and cancellation evidence above |
| Firefox/Gecko | Not tested | No representative browser was available in the current environment |
| Safari/WebKit | Not tested | No representative browser was available in the current environment |

Before a production release, run the same browser-facing correctness flows in representative Firefox/Gecko and Safari/WebKit environments. Record module-worker compatibility, binary loading and decoding, progress delivery, termination behavior, and winner agreement. Performance medians are useful diagnostic evidence but are not required to repeat this feasibility gate.
