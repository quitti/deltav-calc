# Phase 0 browser-data spike

Status: Task 2 complete; candidate representation passes provisional gates
Verified: 2026-08-08

## Outcome

A single deterministic, full-coverage DE442-derived asset is feasible under the approved 15 MiB download target.

The smallest passing candidate produced by this spike is:

- 12,584,088 bytes raw, including its self-describing header;
- 12,581,568 bytes of decoded coefficient data;
- 11,469,714 bytes with Brotli quality 11;
- full DE442 coverage from `-14200747200.0` through `20514081600.0` TDB/ET seconds past J2000;
- all nine approved endpoint barycenters plus the Sun;
- worst sampled position error of 0.175956842 km;
- worst sampled velocity error of 0.000000563688 km/s, or 0.563688 mm/s; and
- passing margins against the approved 1 km and 1 mm/s gates.

This supports continuing with one immutable content-hashed asset. Final packaging remains a Phase 0 Task 5 decision after reference-transfer and real-browser timing work.

## Representation

The candidate stores Solar System barycentric J2000 Chebyshev position coefficients. At lookup time the reader evaluates the selected endpoint and Sun, subtracts the Sun state, and obtains the heliocentric position and velocity used by the visualization and Lambert solver.

Storing barycentric components avoids reproducing the Sun's short-period barycentric motion inside every endpoint fit. Velocity is the analytic derivative of the position polynomial, consistent with the documented SPK type-2 approach.

For each Cartesian axis and segment:

- coefficients `c0`, `c1`, and `c2` are little-endian float64;
- coefficients `c3` and above are little-endian float32;
- quantization occurs before validation; and
- the binary header records source hash, units, frame, center, time scale, body IDs, polynomial degree, segment span, counts, and byte offsets.

### Body configuration

| Body | Target | Requested segment days | Degree | Stored bytes |
| --- | ---: | ---: | ---: | ---: |
| Mercury | 1 | 16 | 14 | 5,424,192 |
| Venus | 2 | 64 | 12 | 1,205,376 |
| Earth barycenter | 3 | 32 | 12 | 2,410,752 |
| Mars | 4 | 64 | 12 | 1,205,376 |
| Jupiter | 5 | 128 | 12 | 602,688 |
| Saturn | 6 | 256 | 12 | 301,440 |
| Uranus | 7 | 1024 | 12 | 75,456 |
| Neptune | 8 | 1024 | 12 | 75,456 |
| Pluto | 9 | 1024 | 12 | 75,456 |
| Sun | 10 | 64 | 12 | 1,205,376 |

Segment counts use equal subdivisions over the exact source interval. Therefore an indicated 1024-day segment request becomes approximately 1022.372 days, and a 256-day request becomes approximately 255.918 days, so the last record ends exactly at the DE442 boundary without extrapolation.

## Accuracy evidence

The builder verified the quantized coefficients through:

- 124,820 direct barycentric checks distributed across every generated segment, including source boundaries;
- 45,018 additional direct heliocentric checks, comprising 5,000 deterministic random epochs plus both boundaries for every selectable endpoint; and
- comparison against geometric SPICE states from the source `de442.bsp` in J2000 with no aberration correction.

Worst values across both validation layers:

| Metric | Observed | Gate | Result |
| --- | ---: | ---: | --- |
| Position norm error | 0.175956842 km | ≤ 1 km | Pass |
| Velocity norm error | 0.563688 mm/s | ≤ 1 mm/s | Pass |

These are sampled feasibility results, not a proof over every real-valued epoch. The production pipeline must repeat boundary and randomized verification with versioned seeds and should add adversarial extrema searches.

## Size and V8 measurements

Environment: Node.js 24.14.0 on the current Windows development machine. These measurements exercise the same JavaScript typed-array and arithmetic primitives intended for the browser but do not replace Phase 0 Task 4 browser/device benchmarks.

| Measurement | Result |
| --- | ---: |
| Raw file | 12,584,088 bytes |
| Brotli quality 11 | 11,469,714 bytes |
| Compression ratio | 0.911446 |
| Decoded coefficient memory | 12,581,568 bytes |
| Median Brotli decompression, 7 runs | 133.222 ms |
| Median header/typed-array parse, 7 runs | 3.394 ms |
| 100,000 heliocentric state lookups | 58.162 ms |
| Mean lookup cost | 0.582 μs |

Hashes for the temporary passing artifact:

- raw SHA-256: `d5697dde7b5dabd093772cd9bfd2e32eae0e51492e49f738217e84268e1fdf8c`
- Brotli SHA-256: `92e804a361db3428fdfc9951f346ad7d812b6036fcea459c4d44dd0d1a6ecb17`
- coefficient payload SHA-256: `921924dfe72286ead8c1929beb5cfd37272fd26ef8e96b4c31c1e8a426e75a15`

The artifacts remain temporary and are not committed. Production artifacts will receive new versioned filenames and hashes after the extraction contract and verification suite stabilize.

## Candidate progression

| Candidate | Finding |
| --- | --- |
| Direct heliocentric float64, broad intervals | 9.9 MB raw, but duplicated Sun motion caused errors up to hundreds of kilometers and roughly 0.64 m/s. Rejected. |
| Barycentric float64, initial intervals | Position passed, but Mercury and Sun fits missed the velocity gate. Rejected. |
| Barycentric float64, tuned intervals | Accuracy passed; 20.67 MB raw and 17.81 MB Brotli exceeded the single-asset download target. Rejected as delivery format. |
| Float64 `c0`, float32 higher terms | 11.09 MB raw, but kilometer-scale quantization errors. Rejected. |
| Float64 `c0`–`c1`, float32 higher terms | 11.84 MB raw; narrowly missed position and velocity gates for Mercury and Venus. Rejected. |
| Float64 `c0`–`c2`, float32 higher terms | Accuracy and size both pass. Selected for continued feasibility work. |

## Reproduction

Tools:

- [`build_browser_ephemeris.py`](../../tools/feasibility/build_browser_ephemeris.py)
- [`benchmark_browser_ephemeris.mjs`](../../tools/feasibility/benchmark_browser_ephemeris.mjs)
- [`source-manifest.json`](../../tools/feasibility/source-manifest.json)

Commands:

```powershell
python tools/feasibility/build_browser_ephemeris.py C:\path\to\de442.bsp C:\temporary-output 2
node tools/feasibility/benchmark_browser_ephemeris.mjs C:\temporary-output\de442-browser-candidate-v1.bin
```

The build took approximately 64.7 seconds. Brotli quality-11 compression took approximately 28.6 seconds and is a build-time operation, not a client operation.

## Next risks

- Task 3 must prove that the state-vector error remains acceptable in transfer delta-v, Hohmann-opportunity, branch, and boundary fixtures.
- Task 4 must measure fetch/decode/lookup behavior in Chromium, Firefox, and WebKit, including a representative mobile-class device or throttled equivalent.
- The production reader requires cross-runtime fixtures proving its states match the Python builder and direct SPICE references.
- HTTP content encoding should be preferred over shipping a manually decoded `.br` format so browsers expose the raw `ArrayBuffer` without application-level decompression code.

## Primary reference

- [NAIF SPK Required Reading: type-2 Chebyshev representation](https://naif.jpl.nasa.gov/pub/naif/toolkit_docs/C/req/spk.html)
