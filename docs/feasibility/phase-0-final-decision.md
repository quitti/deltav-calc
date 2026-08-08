# Phase 0 final decision

Status: Complete

Decided: 2026-08-08

## Outcome

Phase 0 passes its scientific, data-size, accuracy, and measured-browser feasibility gate. The project can proceed to Phase 1 using the full phased implementation plan in the draft specification.

## Approved implementation choices

- Use DE442 as the authoritative state-vector source over its official supported coverage.
- Package one deterministic, full-coverage, content-hashed browser ephemeris asset plus a small versioned manifest.
- Do not split v1 data into date-range chunks. The passing candidate is 11,469,714 bytes Brotli-compressed with 12,581,568 decoded coefficient bytes, below the project's 15 MiB transfer target and [Cloudflare's 25 MiB individual static-asset limit](https://developers.cloudflare.com/workers/platform/limits/#static-assets).
- Use ordinary immutable HTTP caching for the hashed asset. Revalidate the small manifest and tolerate cache eviction by fetching the immutable asset again.
- Use the zero-revolution Izzo 2015 formulation as the Lambert solver baseline. The tested Vallado alternative is rejected for its outer/long-case failures.
- Run data decoding and calculations in a replaceable Web Worker with progress and cancellation. Transfer the decoded buffer into the worker without an unnecessary copy.
- Keep the manual exactly-365-date search behind an explicit button with progress and cancellation.

## Browser status

| Engine | Status | Phase 0 treatment |
| --- | --- | --- |
| Chromium/Blink | Passed | Accuracy, binary loading, worker execution, search timing, and termination measured |
| Firefox/Gecko | Not tested | Accepted for Phase 0; compatibility remains a pre-release risk |
| Safari/WebKit | Not tested | Accepted for Phase 0; compatibility remains a pre-release risk |

The untested engines are not inferred to pass. Phase 1 should still configure automated Chromium, Firefox, and WebKit flows, and the release phase must record representative non-Chromium outcomes before claiming the stated browser-support target.

## Evidence summary

- Full-coverage source and constants inventory: `phase-0-source-inventory.md`
- Browser-data size, accuracy, parse, and lookup evidence: `phase-0-browser-data-spike.md`
- Independent fixed, duration, best-day, Hohmann, and failure fixtures: `phase-0-transfer-reference-spike.md`
- Chromium worker accuracy and timing evidence: `phase-0-browser-worker-benchmark.md`

The full candidate's sampled worst cases stay inside the approved 1 km position and 1 mm/s velocity gates. The Chromium Izzo port matches all 30 fixed cases and all measured search winners within the approved one-second refinement and `0.0001 km/s` transfer tolerances.

## Packaging contract for implementation

The production data build must emit:

1. a content-hashed binary asset containing the complete supported v1 coefficient set;
2. a small manifest with schema version, source and generated hashes, byte length, coverage, bodies, units, frame, time scale, and measured residuals;
3. build checks for the 25 MiB per-file ceiling, manifest/hash agreement, MIME type, deployed content encoding, and immutable caching; and
4. a retryable user-facing failure when loading, decoding, or integrity validation fails—never a silent approximate-data fallback.

Coarse date chunks should be reconsidered only if later evidence on an explicitly supported browser or device invalidates this contract. That would be a documented architecture change, not an automatic fallback.

## Resume point

Proceed to Phase 1, Task 1: initialize the minimal TypeScript/Vite project and pin the Node and package-manager versions.
