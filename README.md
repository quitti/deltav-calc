# Delta-v Calculator

Delta-v Calculator is a browser-based educational tool for exploring estimated transfers between Solar System bodies. It is simple to use, keeps shareable calculation state in the URL, and builds to static assets for Cloudflare Workers.

The current local release candidate includes:

- Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, Neptune, and Pluto;
- year, synchronized month slider/dropdown, and optional day selection;
- an estimated two-impulse transfer between circular reference orbits with 100,000 km radius from each DE442 system barycenter;
- visible delta-v, transfer duration, arrival date, and calculation details;
- the next idealized Hohmann transfer opportunity for the selected route;
- a manually initiated search for the best departure day across exactly 365 candidate dates;
- an optional low-delta-v transfer search with a configurable maximum duration of 720 days by default;
- selectable conservative plane-change and optimistic best-case alignment assumptions;
- a date-faithful Solar System view using JPL ephemeris positions, with distances transformed for readability;
- a dark theme by default with an optional light theme; and
- shareable calculation state in the page URL.

Selectable departure dates follow the complete official DE442 coverage, from 1549-12-31 through 2650-01-25. Transfer arrival searches are clipped to the same coverage.

Selected calendar dates are interpreted at 00:00 TDB using the proleptic Gregorian calendar. This keeps calculations deterministic across the full historical and future range without claiming unknowable UTC leap-second behavior.

## Project status

Phases 0–5 are complete locally. The release candidate combines the accessible URL-backed interface, reproducible browser-readable DE442 data, validated transfer engine, Web Worker calculations, manual best-day search, Hohmann opportunity, calculation details, a date-faithful labeled Solar System view, and Cloudflare static-asset hardening. The verified checkpoint passes 119 unit/reference tests and 23 Chromium browser flows against a local Wrangler origin. Firefox/Gecko and Safari/WebKit were not tested and remain explicit compatibility risks. There is no remote deployment or remote verification yet.

- [Draft specification and implementation plan](docs/specification/2026-08-08-delta-v-calculator-draft-spec.md)
- [Phase 0 source inventory](docs/feasibility/phase-0-source-inventory.md)
- [Phase 0 browser-data spike](docs/feasibility/phase-0-browser-data-spike.md)
- [Phase 0 transfer-reference spike](docs/feasibility/phase-0-transfer-reference-spike.md)
- [Phase 0 browser-worker benchmark](docs/feasibility/phase-0-browser-worker-benchmark.md)
- [Phase 0 final decision](docs/feasibility/phase-0-final-decision.md)
- [DE442 browser-asset residual report](docs/data/de442-browser-v1-residuals.md)
- [Phase 3 transfer-engine validation](docs/validation/phase-3-transfer-engine.md)
- [Phase 4 calculation-experience validation](docs/validation/phase-4-calculation-experience.md)
- [Phase 5 release-candidate checklist](docs/validation/phase-5-release-candidate.md)
- [Original UI mockup used as a design reference](docs/ui/ui-mockup-v2.png)
- [Validated calculated-result screenshot](tests/browser/app-shell.spec.ts-snapshots/calculated-result-dark-chromium-win32.png)
- [Validated Solar System view screenshot](tests/browser/app-shell.spec.ts-snapshots/ephemeris-orbit-view-dark-chromium-win32.png)

## Local development and release checks

Use Node.js 24.13.1 and npm 11.9.0, as pinned in `package.json`, then install the Chromium test browser:

```powershell
npm ci
npx playwright install chromium
npm run dev
```

The main verification commands are:

```powershell
npm test -- --run
npm run data:verify
npm run typecheck
npm run build
npm run release:verify
npm run test:browser -- --project=chromium
```

Preview the production build through Cloudflare's local runtime, then optionally run the browser suite against that origin:

```powershell
npm run build
npm run preview:worker -- --port 8787
$env:PLAYWRIGHT_BASE_URL='http://127.0.0.1:8787'
npm run test:browser -- --project=chromium
```

`npm run worker:dry-run` validates Wrangler packaging without contacting a live Worker. A real deployment is an external state change and should only be run when separately authorized:

```powershell
npx wrangler deploy
```

### Regenerating the browser ephemeris

Regeneration requires Python 3.12, NumPy 2.4.6, SpiceyPy 7.0.0, and an independently downloaded `de442.bsp` matching the size and SHA-256 pinned in `tools/ephemeris/build-manifest.json`. The kernel is intentionally not stored in this repository.

```powershell
npm run data:build -- --kernel C:\path\to\de442.bsp
npm run data:verify
```

The builder performs two independent deterministic builds, validates residual limits, and writes the content-addressed browser asset, runtime manifest, and residual reports.

## Scientific limitations

- Results are patched-conic, two-impulse estimates between circular 100,000 km barycentric reference orbits, not complete mission designs.
- The default plane-change model is informative and conservative; the best-case option assumes favorable alignment.
- Transfers do not model continuous thrust, finite burns, launch-site geometry, atmospheric effects, perturbations during parking-orbit escape/capture, spacecraft mass, or operational constraints.
- The Hohmann opportunity is an idealized planning aid. The Lambert search result is the calculation used for the displayed delta-v.
- DE442 supplies body-system barycenter states. Selected dates use 00:00 TDB and are limited to the published ephemeris coverage.
- The tool is educational and must not be used as mission-planning or safety-critical software.

## Data and licensing

The project's original source code and project-authored documentation are licensed under the [MIT License](LICENSE).

The MIT License does **not** relicense NASA/JPL/NAIF ephemeris kernels, SPICE components, planetary constants, or other third-party material. Those inputs remain subject to their source terms. The generated ephemeris asset is identified as derived data and retains machine-readable provenance rather than being presented as original MIT-licensed data.

The current data distribution follows these published NAIF rules:

- SPICE kernels on the NAIF server may be downloaded and used by anyone.
- Commercial use of SPICE components is allowed without licensing fees.
- Unmodified NAIF kernels may be redistributed. Modified kernels must use a changed filename and identify the person or institution responsible for the modification.
- Redistribution of the unmodified SPICE Toolkit as a mirror is restricted; bundling relevant Toolkit components in a customer-built tool is covered separately by the NAIF rules.
- NASA/JPL/NAIF acknowledgement is encouraged, and their software and related material are supplied without warranty.

The data-bearing repository includes [third-party notices](THIRD_PARTY_NOTICES.md) with exact input filenames, download URLs, hashes, transformations, output details, acknowledgements, and disclaimers. The calculator must not imply endorsement by NASA, JPL, Caltech, or NAIF.

Phase 0 reference-generation tools use, but do not copy into the browser calculator, LambertHub 1.0.0, SpiceyPy 7.0.0 (MIT), and NumPy 2.4.6 (multi-license expression led by BSD-3-Clause). LambertHub 1.0.0 has conflicting published metadata: its package classifier says Apache, while its bundled license and README badge say GPL-3.0, so this project conservatively treats the development dependency as GPL-3.0. Their versions and generator/source hashes are embedded in the checked-in fixtures. The npm packages are pinned development, build, and test tooling rather than browser runtime dependencies; dependency licensing and security should be rechecked before each public release.

The production and disposable-browser Izzo ports are based directly on poliastro 0.17.0's MIT-licensed implementation. Exact archive/source hashes and the required copyright/license notice are recorded in `THIRD_PARTY_NOTICES.md`; no LambertHub code is deployed in the browser.

### Data and policy sources

- [NAIF rules regarding use of SPICE](https://naif.jpl.nasa.gov/naif/rules.html)
- [NAIF generic kernels](https://naif.jpl.nasa.gov/naif/data_generic.html)
- [NAIF SPK required reading](https://naif.jpl.nasa.gov/pub/naif/toolkit_docs/C/req/spk.html)
- [JPL DE442 technical comments and coverage](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/de442_tech-comments.txt)
- [JPL DE440 and DE441 planetary and lunar ephemerides](https://ssd.jpl.nasa.gov/doc/de440_de441.html)
- [LambertHub 1.0.0 package metadata with conflicting license signals](https://pypi.org/project/lamberthub/1.0.0/)
- [SpiceyPy 7.0.0 package metadata and MIT license](https://pypi.org/project/spiceypy/7.0.0/)
- [NumPy 2.4.6 package metadata and license expression](https://pypi.org/project/numpy/2.4.6/)

The production inputs and derived-output contract are pinned in [`tools/ephemeris/build-manifest.json`](tools/ephemeris/build-manifest.json). The generated asset is content-addressed, verified by `npm run data:verify`, and accompanied by machine-readable and human-readable residual reports. Regeneration requires the pinned local source kernel and the Python scientific dependencies listed in [third-party notices](THIRD_PARTY_NOTICES.md).

This project is an educational estimation tool, not mission-planning software.

## Acknowledgements

OpenAI Codex using GPT-5.6 contributed meaningfully to the project specification, planning, documentation, and UI exploration.
