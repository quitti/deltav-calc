# Phase 0 feasibility tools

These tools inspect official source artifacts without adding those large artifacts or temporary Python packages to the repository.

## DE442 inspection

Requirements:

- Python 3.12
- SpiceyPy 7.0.0
- an independently downloaded `de442.bsp` whose hash matches `source-manifest.json`

Run:

```powershell
python tools/feasibility/inspect_de442.py C:\path\to\de442.bsp
```

The command prints deterministic JSON with the source hashes and all SPK segment descriptors. Compare its endpoint records with [`docs/feasibility/phase-0-source-inventory.md`](../../docs/feasibility/phase-0-source-inventory.md).

The source kernel and temporary packages are intentionally not stored under this directory.

## Browser-data candidate

Build and validate a full-coverage heliocentric Chebyshev candidate:

```powershell
python tools/feasibility/build_browser_ephemeris.py C:\path\to\de442.bsp C:\temporary-output
```

Then measure Brotli size, decoded coefficient memory, parse time, and random-access state evaluation using Node/V8:

```powershell
node tools/feasibility/benchmark_browser_ephemeris.mjs C:\temporary-output\de442-browser-candidate-v1.bin
```

Generated `.bin`, `.br`, and report files belong in temporary storage until Phase 0 selects and fully validates a production representation.

## Fixed transfer references

Generate the checked-in fixed-departure reference cases from direct SPICE states and independent Gooding/Izzo Lambert implementations:

```powershell
python tools/feasibility/generate_transfer_references.py C:\path\to\de442.bsp C:\path\to\naif0012.tls tests/fixtures/phase-0-fixed-transfers.json
```

Additional temporary requirements are NumPy 2.4.6 and LambertHub 1.0.0. The generator rejects solver disagreements above `1e-9 km/s` and records dependency, source, generator, and model provenance in the fixture.

Generate optimized primary and expanded-horizon low-delta-v references with the same inputs:

```powershell
python tools/feasibility/generate_search_references.py C:\path\to\de442.bsp C:\path\to\naif0012.tls tests/fixtures/phase-0-duration-searches.json
```

This is an exhaustive scientific reference generator, not the intended browser implementation. Outer-body expanded horizons can take more than a minute on a development machine.

Generate the exactly-365-date manual-search references:

```powershell
python tools/feasibility/generate_best_day_references.py C:\path\to\de442.bsp C:\path\to\naif0012.tls tests/fixtures/phase-0-best-day-searches.json
```

Generate idealized Hohmann-opportunity references:

```powershell
python tools/feasibility/generate_hohmann_references.py C:\path\to\de442.bsp C:\path\to\naif0012.tls tests/fixtures/phase-0-hohmann-opportunities.json
```

Generate typed no-valid-transfer references:

```powershell
python tools/feasibility/generate_failure_references.py C:\path\to\de442.bsp C:\path\to\naif0012.tls tests/fixtures/phase-0-no-valid-transfers.json
```

`find_solar_failure_case.py` is the read-only discovery scan used to select the one-day solar-intersection case. It searches 2000–2100 near-opposition geometries and prints the first independently confirmed result.

## Browser worker benchmark

First verify the worker solver and analytic flown-arc clearance against all fixed fixtures:

```powershell
node tools/feasibility/verify_browser_lambert.mjs
```

Serve the static harness with the temporary Brotli candidate:

```powershell
python tools/feasibility/serve_browser_benchmark.py C:\temporary-output\de442-browser-candidate-v1.bin.br --port 8765
```

Open `http://127.0.0.1:8765/?workload=smoke|primary|pluto|manual&runs=5` in the engine under test. The server maps only the harness, checked-in fixtures, and explicitly passed candidate. It marks the candidate as Brotli encoded so the browser measures native decoding.
