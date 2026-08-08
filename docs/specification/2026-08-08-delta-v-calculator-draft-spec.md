# Solar-system delta-v calculator — draft specification and implementation plan

Status: Draft 3.0 — Phase 5 local release candidate complete; remote deployment not run
Date: 2026-08-08
Current mockup: [UI mockup v2](../ui/ui-mockup-v2.png)
Previous mockup: [UI mockup v1](../ui/ui-mockup-v1.png)

## Purpose

Build a small, fast web page that estimates the delta-v needed to transfer between two user-selected Solar System bodies. The page must be easy to host as Cloudflare Worker static assets, work without a per-calculation backend request, preserve the current calculation in the URL, and make the result understandable without requiring orbital-mechanics knowledge.

Selectable departure dates are capped to the official DE442 coverage: 1549-12-31 through 2650-01-25 inclusive. Calculations use observation-fitted JPL DE442 ephemeris data for endpoint position and velocity, plus published gravitational parameters. Internally and in documentation, use **celestial body** rather than **stellar body**: only the Sun is a star.

## Product goals

- Make the common path—choose From, To, and a month—obvious and quick.
- Support Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, Neptune, and Pluto in v1. The Sun is visible but not a transfer endpoint in v1.
- Label every selectable body in the Solar System view and let users choose an endpoint directly from that view.
- Show total delta-v in `km/s`, rounded to two decimal places by default.
- Offer more digits as an opt-in display setting without changing the calculation.
- Let a user omit the day to find the best departure day in the chosen month.
- Encode all result-affecting inputs in a shareable URL.
- Explain assumptions, arrival date, flight time, burn breakdown, and data provenance on demand.
- Show the next idealized Hohmann transfer opportunity for the selected route after the selected departure date.
- Use a dark theme by default, with an optional light theme available in Settings.
- Be keyboard accessible, screen-reader usable, responsive, and usable without interacting with the visualization.

## Non-goals for v1

- Mission design, spacecraft sizing, propellant budgeting, aerobraking, gravity assists, finite-burn or continuous-thrust transfers, launch-site effects, plane-change planning, or n-body trajectory optimization.
- A claim that the displayed value is the delta-v of a real mission profile.
- Moons, asteroids, comets, exoplanets, or arbitrary Horizons targets.
- User accounts, saved server-side calculations, telemetry, or a required network call after the app has loaded.
- Photorealistic body sizes or orbit distances in the visualization.

## Baseline transfer definition

A departure date and two bodies do **not** uniquely determine delta-v. A trajectory also needs an arrival time, endpoint orbit assumptions, and a transfer model. Draft 0.2 adopts the following baseline:

> Evaluate zero-revolution, prograde Lambert transfers that leave on the selected date and arrive no later than the configured maximum duration. Measure departure from and capture into circular reference orbits with a 100,000 km radius from each selected endpoint barycenter.

This is a patched-conic estimate:

1. Read heliocentric position and velocity vectors for both bodies from the ephemeris.
2. Solve Lambert's problem from the departure position to the target's position at each candidate arrival epoch.
3. Convert the heliocentric velocity differences into departure and arrival hyperbolic-excess speeds (`v∞`).
4. Convert each `v∞` into an impulsive burn from/to the endpoint's 100,000 km barycentric-radius circular reference orbit using the corresponding system `GM`.
5. Include the best-case injection/capture geometry or the additional plane-change cost according to the selected calculation mode.
6. Search candidate arrival epochs up to the configured maximum transfer duration, which defaults to 720 days.

The headline result includes both departure and arrival capture. The details panel must call this **Estimated reference-orbit-to-reference-orbit transfer delta-v** and show departure, plane-change, and capture contributions separately, along with the chosen arrival date and transfer duration. “Mass” is represented numerically by the standard gravitational parameter `GM`, which is more appropriate and precise for orbit calculations than separately multiplying a rounded mass by `G`.

The 100,000 km value is orbital radius measured from the selected endpoint barycenter, not altitude above a physical surface. It is a deliberately uniform reference-orbit convention, not a claim that this orbit is practical, stable, outside an atmosphere or ring system, or representative of real mission staging around every endpoint.

### Endpoint plane-mismatch model

At each endpoint epoch, derive the instantaneous heliocentric orbital-plane unit normal of that endpoint barycenter:

```text
n = normalize(r_body × v_body)
```

Let `v∞` be the three-dimensional hyperbolic-excess velocity vector from the Lambert transfer relative to the endpoint barycenter. Define:

```text
v∞,full = magnitude(v∞)
v∞,best = magnitude(v∞ - dot(v∞, n) n)
burn(speed) = sqrt(speed² + 2μ/r₀) - sqrt(μ/r₀)
```

where `μ` is the endpoint system `GM` and `r₀` is the 100,000 km reference-orbit radius.

- **Plane-change-inclusive**, the default, uses `burn(v∞,full)`.
- **Best-case alignment** uses `burn(v∞,best)`.
- The displayed plane-change contribution is `burn(v∞,full) - burn(v∞,best)` at departure plus the equivalent difference at arrival.

This is a deterministic simplified 3D plane-mismatch penalty. It is not a finite B-plane, hyperbolic-periapsis orientation, or launch-site targeting model, and the interface must say so in calculation details.

Custom endpoint orbits are deliberately deferred until the baseline works. A later advanced toggle may replace either endpoint's 100,000 km default with another circular-orbit value or named orbit model. These controls stay hidden by default, and their settings must become shareable URL state when introduced.

The preliminary product decision gate is closed. Phase 0 validated the scientific-data size, accuracy, memory, and performance assumptions, and Draft 2.0 finalizes the full implementation plan from that evidence.

The v1 endpoint list is decided: Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, Neptune, and Pluto. Pluto is not optional or deferred. The Moon and other bodies remain possible later additions.

No scientific result should be labeled final until the approved Phase 0 validation gates pass.

## User experience

### Primary flow

1. The page opens with `Earth → Mars`, the current UTC year and month, and day 15.
2. The user chooses the departure body in the upper **From** combobox. This puts the Solar System view into **Choose destination** mode.
3. The user clicks or taps any other labeled body in the Solar System view. That body becomes **To**, the upper To combobox updates, and the view highlights the route. Pluto behaves exactly like the eight planets.
4. The user may also choose To through its searchable combobox. Focusing or activating either upper endpoint control sets which endpoint the next map selection replaces. A swap button reverses the route.
5. The user chooses a year and month. The month dropdown and 12-step slider are two synchronized controls over the same month value. Day defaults to the 15th and remains editable.
6. The result updates after a short debounce. While computing, the previous result remains visible but is marked “Updating…”.
7. The result card shows `0.00 km/s` precision by default. “More digits” shows four decimal places and preserves trailing significant information.
8. The result card also shows the optimized transfer duration and arrival date as secondary information; these are not hidden behind advanced settings.
9. A compact **Next idealized Hohmann opportunity** summary shows its center date, days from the selected departure date, and nominal Hohmann flight time. Full assumptions appear in calculation details.
10. The orbit view highlights the endpoints and selected transfer. Equivalent endpoint selection remains available through the upper controls for keyboard and assistive-technology users.
11. “Settings and calculation details” reveals assumptions, burn breakdown, plane-change behavior, maximum duration, low-delta-v comparison, manual 365-day best-day search, Hohmann methodology, precision/data notes, and share/copy controls.

### Theme behavior

- Dark is the default theme for every first-time visit, regardless of the operating-system preference.
- A **Light theme** toggle is available inside **Settings and calculation details**. Turning it on changes the entire interface, including the Solar System view, controls, results, focus states, warnings, and overlays.
- Persist the user's explicit choice locally under a versioned preference key. On later visits, restore that preference before first paint to avoid a bright or dark flash.
- Theme is display-only state: it does not change calculations, is not included in shared calculation URLs, and must not create browser-history entries.
- If local storage is unavailable, the toggle still works for the current page session and dark remains the next-visit fallback.
- Both themes must satisfy the same contrast, focus, chart-label, and non-color-cue requirements. Do not treat the light theme as an inverted afterthought.

### Date semantics

- Dates: 1549-12-31 through 2650-01-25 inclusive, matching the official DE442 coverage exactly. Year/month/day controls must disable impossible boundary combinations.
- Month: required.
- Month dropdown: lists January through December and provides precise keyboard/typeahead selection.
- Month slider: integer range 1–12 with a visible current-month label, arrow-key support, and January/December endpoints.
- Changing either month control synchronously updates the other control, normalized state, calculation, and URL exactly once. Neither control owns a separate value.
- Day: defaults to 15 and is validated against the selected month/year.
- A supplied date represents `00:00:00 TDB` on the proleptic Gregorian calendar. Browser timezone and future leap-second assumptions must never affect the calculation.
- If `day` is omitted from a URL, normalize it to 15 rather than starting a search.
- **Find best day in next 365 days** is a manual button near the departure-date controls, not a toggle and not an automatically recalculated setting.
- Pressing it evaluates exactly 365 candidate departure dates: the currently selected date and the following 364 calendar dates. Leap years do not add a candidate.
- The search uses the current route and calculation settings. Every candidate transfer and arrival must remain within DE442 coverage.
- Near the upper DE442 coverage boundary, the search is shortened to the remaining covered departure dates and clearly reports the reduced candidate count.
- The result reports the winning departure date, delta-v, transfer duration, and improvement relative to the currently selected date. It does not change the selected date or URL until the user presses a separate **Use this date** action.
- Changing the route, date, or calculation settings invalidates the previous best-day result. The search never runs automatically after such a change.
- Every arrival candidate must remain within DE442 coverage. Dynamically cap the effective maximum duration to the number of covered days remaining after the selected departure; disclose when this shortens the user's configured value.

### Empty, error, and edge states

- From and To cannot be identical. If they become equal, swap to the prior opposite endpoint or show a direct inline correction.
- Clicking the currently selected departure while choosing a destination does not create a same-body route; keep selection mode active and explain that another body is required.
- Every map target must have a comfortably sized pointer/touch hit area independent of the body's drawn size. Visual scale must not make Mercury or Pluto difficult to select.
- An invalid URL value is replaced by its default and a non-blocking “Some shared settings were invalid” notice appears.
- If no valid Lambert solution is found within the configured maximum duration, show “No transfer found within the selected duration,” preserve the inputs, and offer details—not `0`, `NaN`, or a stale result.
- If no later Hohmann opportunity can be evaluated before DE442 coverage ends, show “No later Hohmann opportunity within ephemeris coverage” rather than wrapping to an unsupported date.
- If date data or calculation code fails to load, show a retry action and a plain-language error.
- Never imply scale accuracy in the orbit diagram; label it “Not to scale.”

## Information architecture and v1 layout

The v2 mockup follows the supplied sketch while tightening hierarchy:

- Top row: From selector, swap action, To selector, and a concise instruction for the current map-selection step.
- Second row: departure year, synchronized month dropdown/slider, and optional day on the left; dominant result card with delta-v, duration, and arrival date on the right.
- Main panel: top-down orbit/transfer visualization with readable labels for Mercury, Venus, Earth, Mars, Jupiter, Saturn, Uranus, Neptune, and Pluto; distinct Start/Destination states; and zoom/reset controls.
- Bottom disclosure: settings, scientific assumptions, result breakdown, source information, and URL copy action.
- On narrow screens: selectors, date, result, visualization, then details in one column. The result remains above the visualization.

The generated v2 image is directional, not a pixel-perfect implementation contract. It predates the decision to make dark the default theme and is intentionally not regenerated for Draft 0.4. Exact spacing, focus states, map-selection feedback, mobile behavior, and label collision handling will be defined in code and accessibility tests. The map is explicitly not to scale.

### Date-faithful Solar System view

The Solar System view must mirror the bodies' relative heliocentric positions for the calculation's effective departure epoch. It is a scientific state view with a readability transform, not a decorative set of evenly spaced planet icons.

- Read each body's heliocentric state from the same ephemeris reader and epoch used by the calculation.
- Project positions into a documented top-down inertial/ecliptic plane. Preserve each body's heliocentric direction, angular ordering around the Sun, and radial ordering.
- Compress radial distance with one documented monotonic transform so Mercury remains selectable and Pluto remains visible. Do not independently place or reorder bodies for layout convenience.
- Draw body glyphs and label offsets for legibility rather than physical size. Leader lines and collision avoidance may move labels, never the underlying position anchors.
- Keep **Not to scale** visible because radii, body sizes, label positions, and transfer-curve presentation are transformed.
- The effective view epoch is the selected proleptic Gregorian date at `00:00:00 TDB`. If `day` is omitted from a URL, it normalizes to day 15; omission never starts an optimization.
- While a new calculation is pending, retain and visibly mark the previous settled view as stale; update all body positions together only when the new effective epoch is known.
- Month slider/dropdown changes therefore update the relative positions after the corresponding calculation settles.
- The labeled body anchors form one departure-epoch snapshot. The transfer curve begins at the departure body's snapshot anchor and ends at a separately styled and explicitly labeled destination-at-arrival marker derived from the solver's arrival epoch. Keep the destination body's departure-epoch anchor visible so orbital motion during transit is not hidden or misrepresented.

## Settings and details

Keep advanced controls collapsed by default:

- Light theme: off by default; display-only and locally persisted.
- More digits: off by default; display-only.
- Endpoint orbit model: circular orbit with 100,000 km radius from each endpoint barycenter, displayed read-only in v1.
- Include arrival capture: on and fixed in the baseline model.
- Maximum transfer duration: 720 days by default and editable. The upper validation bound is limited by the available ephemeris horizon.
- Include plane change: on by default. Turning it off selects a clearly labeled **Best-case alignment** calculation. Inline help must explain that best-case assumes burn geometry can be aligned without additional plane-change delta-v and is therefore optimistic.
- Primary transfer: minimize total departure-plus-plane-change-plus-capture delta-v among direct transfers whose duration does not exceed the effective configured maximum, 720 days by default.
- Low-delta-v comparison: off by default. Turning it on displays a separate minimum-delta-v result using an expanded horizon equal to the greater of the configured maximum duration or twice the nominal Hohmann transfer time, clipped to DE442 coverage. Clearly mark when its duration exceeds the primary limit.
- Best-day search is initiated by the **Find best day in next 365 days** button beside the departure controls. It is not a Settings toggle.
- Data and method: DE442 identifier/version, coefficient build version, transfer model, reference frame, proleptic-Gregorian/TDB date convention, and limitations.

A later **Custom parking orbits** toggle may reveal independent departure and arrival orbit controls. It is not part of the initial UI or implementation gate.

Changing a result-affecting setting updates the URL and recalculates. Display-only state such as theme, an open accordion, or visualization zoom is not included in the URL.

## URL contract

Use query parameters with stable lowercase identifiers:

```text
/?from=earth&to=jupiter&year=2032&month=9&day=15&maxDays=720&planeChange=1&lowDeltaV=0&precision=standard&model=lambert-bary100k-v1
```

- Every parameter has a documented default. A URL containing no query parameters loads the default calculation.
- Canonical calculation state: `from`, `to`, `year`, `month`, `day`, `maxDays`, `planeChange`, `lowDeltaV`, `precision`, and `model`.
- Best-day search progress and results are derived session state, not canonical URL state.
- Omit values equal to defaults where omission is unambiguous.
- Omit `day` only when it equals the default value 15; parsing an omitted day restores 15.
- `precision=standard|extended` affects formatting only.
- Use `history.replaceState` while editing; never create a history entry for every selection change.
- Reading an old or unknown parameter must not crash the page. Unknown parameters are ignored.
- `model=lambert-bary100k-v1` identifies the endpoint-barycenter, reference-radius, and transfer assumptions so future algorithm or endpoint-orbit changes cannot silently reinterpret old links.
- When custom endpoint orbits are added, introduce explicit versioned parameters such as `departOrbit`, `departRadiusKm`, `arriveOrbit`, and `arriveRadiusKm`; do not overload the v1 model identifier.

The same normalized state object must drive parsing, form controls, calculation, and URL serialization to prevent drift.

## Next idealized Hohmann opportunity

For the selected ordered route, compute the first idealized Hohmann departure opportunity on or after the selected departure date:

- Transform each endpoint's selected-date heliocentric state into `ECLIPJ2000` and derive its osculating semimajor axis about the Sun. Treat those two axes as the fixed circular radii for this idealized comparison.
- Let `tH = π sqrt((((a1 + a2) / 2)^3) / GM_sun)` and let the destination's nominal mean motion be `n2 = sqrt(GM_sun / a2^3)`. The required signed prograde departure phase is `wrap(π - n2 tH)` for both outward and inward routes.
- Measure actual phase as the signed `ECLIPJ2000` destination longitude minus departure longitude. Search from the selected date through one nominal synodic period, clipped to DE442 coverage, with a one-day coarse scan and bounded refinement to one second.
- If coverage ends before a phase match can be refined, report that no idealized opportunity is available within the data range rather than wrapping or extrapolating.
- Support both outward and inward transfers and preserve route direction.
- Display the refined center date, days from the selected departure date, nominal Hohmann flight time, and a concise “idealized circular, coplanar comparison” qualifier.
- Do not present the center date as a guaranteed practical launch interval. Defining an actual window width requires a future tolerance such as an allowed delta-v or phase-angle penalty.
- Keep this result derived-only: it adds no URL parameter and updates whenever route or departure date changes.

Phase 0 reference cases must include inward and outward inner/outer routes, Pluto, synodic wrap, and a DE442-coverage-clipped unavailable result. Opportunity fixtures use direct DE442 states independently of the production reader.

## Scientific data and calculation design

### Authoritative inputs

- Endpoint state vectors: a reproducible subset derived from NASA/JPL DE442. Use system barycenters for Mars, Jupiter, Saturn, Uranus, Neptune, and Pluto; the center/barycenter distinction for Mercury and Venus is immaterial in this model because they have no natural satellites. Use the Earth-Moon barycenter for Earth consistently with this agreed simplification.
- State-vector format/conventions: NAIF SPICE SPK, whose segments provide position and velocity for a target relative to a center over a finite interval.
- Endpoint system gravitational parameters: values pinned from the DE442 technical comments or other versioned JPL/NAIF constants, recorded with source URLs and kernel/version hashes.
- Time: parse the selected proleptic Gregorian calendar date directly as `00:00:00 TDB`. Do not route calculation dates through UTC or the browser timezone.

Primary references:

- JPL DE442 technical comments: <https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/de442_tech-comments.txt>
- JPL DE440/DE441 background paper used by DE442: <https://ssd.jpl.nasa.gov/doc/de440_de441.html>
- NAIF SPK required reading: <https://naif.jpl.nasa.gov/pub/naif/toolkit_docs/C/req/spk.html>
- NAIF generic kernels: <https://naif.jpl.nasa.gov/naif/data_generic.html>

### Packaging strategy

Do not ship the full DE442 kernel directly. Add a deterministic build tool that extracts only required barycenters and the required temporal span, fits or preserves bounded Chebyshev segments, and emits browser-readable binary chunks plus a manifest containing:

- source kernel names and SHA-256 hashes;
- covered bodies and epochs;
- coefficient order, segment interval, units, frame, and time scale;
- maximum measured position/velocity residual per body against the source kernel;
- generated artifact hashes and schema version.

Each emitted asset must remain below Cloudflare's 25 MiB individual static-asset limit. Phase 0 selects one full-coverage data asset referenced by a small manifest and cached immutably by content hash. Coarse time-range assets are rejected for v1 because the validated full asset fits the size and browser-performance budgets without date-dependent asset selection.

### Solver rules

- Use SI-derived units internally with explicit types/conversion helpers; expose `km`, `s`, and `km/s` at boundaries.
- Use heliocentric geometric barycenter states in a named inertial reference frame.
- Evaluate the single zero-revolution prograde Lambert solution. Record whether its prograde transfer angle is geometrically short (`≤ 180°`) or long (`> 180°`); do not treat a zero-revolution low/high-path flag as a second solution.
- Phase 0 selects the zero-revolution Izzo 2015 formulation as the browser solver baseline. Its feasibility port matches all 30 independent fixed fixtures; a Vallado universal-variable candidate is rejected after failing 9 outer/long cases.
- Search integer flight durations from 1 day through the effective horizon, including both endpoints. Refine every valid coarse local minimum and valid search endpoint inside adjacent one-day intervals with bounded minimization to a one-second flight-time tolerance.
- Select the smallest unrounded total delta-v for the active endpoint-plane mode. Treat totals within `1e-9 km/s` as tied, then choose the shorter duration; for a manual best-day search, break any remaining tie with the earlier departure date.
- Reject a candidate when its minimum heliocentric radius along the actually flown Lambert arc is less than or equal to the IAU nominal solar radius of 695,700 km. Do not reject it solely because perihelion on an unflown part of the osculating conic is below that radius.
- Treat solver convergence, collision/periapsis constraints, ephemeris coverage, and non-finite values as typed failures.
- Calculation results include: total delta-v, departure/capture burns, `v∞` values, departure/arrival epochs, flight duration, branch, iteration/error metadata, and model version.
- Endpoint-orbit results include barycentric radius, circular speed, system `GM`, and machine-readable assumption warnings.
- The visualization consumes calculated state but never performs a separate approximation that can change the numeric result.
- The visualization derives every body anchor from ephemeris state at the effective departure epoch, then applies only the documented common projection and radial display transform.

The endpoint plane-mismatch, deterministic search refinement, and flown-arc solar-clearance rules are approved and must be covered by independent fixtures. Phase 0 browser timing may replace the exhaustive refinement implementation only with an equivalent pruning strategy that is proven to select the same fixtures.

## Transfer duration and future transit thrust

Transfer duration is part of v1. A Lambert transfer does account for the destination moving while the spacecraft is in flight: every candidate solution connects the departure body's position at departure to the destination body's predicted position at its candidate arrival epoch. The optimizer searches those arrival epochs and reports the selected duration and arrival date.

The baseline assumes instantaneous departure and capture impulses with an unpowered coast between them. **Transit thrust** would model propulsion applied during that coast. It makes sense as a later feature, especially for long outer-system transfers or high-thrust/continuous-thrust comparisons, but it changes the question from “what ballistic transfer connects these states?” to “what thrust program can this spacecraft execute?”

A finite-burn or continuous-thrust model therefore requires at least:

- propulsion type and maximum thrust;
- initial wet mass and dry mass or propellant mass;
- specific impulse/exhaust velocity;
- burn timing, direction, throttle, and coast policy;
- optimization objective, such as minimum propellant, minimum time, or a weighted compromise;
- explicit treatment of changing spacecraft mass and, for sufficiently long transfers, the selected perturbation model.

The future UI should compare ballistic and powered options rather than silently replacing the baseline. It should show duration, total delivered delta-v, propellant used, arrival conditions, and the assumptions/model version. A simple “apply thrust throughout transit” toggle would be misleading without these spacecraft inputs.

## Accuracy and validation contract

“Accurate” must be measurable at three layers:

1. **Ephemeris reproduction:** generated browser coefficients are compared against the source DE442 kernel at segment boundaries and randomized interior epochs. Approved gate: position error ≤ 1 km and velocity error ≤ 1 mm/s for every supported barycenter across the packaged span. Tighten if the extraction method readily supports it.
2. **Solver correctness:** universal-variable propagation and Lambert fixtures cover near-collinear, inner-to-outer, outer-to-inner, and long-duration cases. Compare independent reference fixtures; the approved delta-v tolerance is ≤ 0.0001 km/s before display rounding.
3. **End-to-end reference cases:** at least 30 versioned route/date cases at both DE442 coverage boundaries, contemporary dates, all endpoint bodies, leap years, manual 365-day best-day searches, 720-day/custom duration limits, primary/low-delta-v horizons, Hohmann opportunities, plane-change modes, and both short- and long-angle prograde geometries where they naturally occur. Fixtures must record their independent generator and source hashes.

Rounding tests must prove that standard display uses exactly two decimal places and extended display does not imply more accuracy than the model's validated error budget.

## Default state

| Setting | Default |
| --- | --- |
| From | Earth |
| To | Mars |
| Year and month | Current UTC year and month |
| Day | 15 |
| Maximum transfer duration | 720 days |
| Endpoint reference orbit | 100,000 km radius from each endpoint barycenter |
| Include plane change | On |
| Low-delta-v comparison | Off |
| Precision | Standard, two decimal places |
| Theme | Dark |

Every default must be centralized in one versioned state schema shared by initialization, URL parsing, canonical serialization, controls, tests, and calculation requests.

## Pre-implementation decision gate — closed

All preliminary product decisions and the Phase 0 feasibility choices are approved.

### Approved precision contract

- Use IEEE-754 64-bit numbers internally and preserve full values in calculation objects and reproducible fixtures.
- Standard display: two decimal places in `km/s`, as already selected.
- Extended display: four decimal places in `km/s`, labeled **More digits**, not “more accurate.”
- Initial numerical gates: generated ephemeris state within 1 km and 1 mm/s of DE442; transfer delta-v within 0.0001 km/s of independent reference fixtures.
- Always label the result an estimate and separate numerical agreement from patched-conic model limitations. Do not claim a physical confidence interval unless one is actually derived.

### Approved execution architecture

- Run ephemeris decoding, fixed-date searches, manual 365-day best-day searches, Lambert solves, and low-delta-v comparisons in a dedicated Web Worker.
- Send versioned calculation requests with monotonically increasing request IDs. Ignore superseded responses and support explicit cancellation.
- Keep the previous result visibly stale while work continues; return progress by search stage and candidate count for longer searches.
- Start in TypeScript with 64-bit JavaScript numbers. Introduce WebAssembly only if profiling shows the validated TypeScript implementation misses its performance budget.
- Proposed settled-cache performance targets: fixed-date result within 500 ms; 365-day best-day and low-delta-v searches produce progress promptly and finish within 5 seconds on the agreed mid-range test device. Validate rather than promise these numbers before the data/solver spike.

### Approved client-data caching

Use one content-hashed, compressed DE442-derived data asset plus a small versioned manifest. This is simpler than date-chunk selection and covers every calculation after one download.

Phase 0 produced a passing full-coverage candidate: 11,469,714 bytes Brotli-compressed, 12,581,568 decoded coefficient bytes, and sampled errors below the approved 1 km and 1 mm/s gates. Chromium fetched and decoded it in roughly 132 ms in the feasibility harness. These measurements approve the single-asset approach for v1. Evidence: `docs/feasibility/phase-0-browser-data-spike.md`, `docs/feasibility/phase-0-browser-worker-benchmark.md`, and `docs/feasibility/phase-0-final-decision.md`.

Use ordinary immutable HTTP caching for the content-hashed asset. Do not require Cache Storage or a service worker in v1 merely to duplicate HTTP caching. Browser-managed caches are best-effort and may be evicted, so the app must always be able to fetch the immutable asset again. The manifest must be revalidated and identify the asset URL, schema version, byte length, and SHA-256 hash. A load, decode, integrity, or storage failure must show a retryable error rather than silently switching to approximate data.

The production reader must avoid unnecessary copies: transfer the decoded `ArrayBuffer` into the calculation worker and construct typed-array views over that buffer. The data pipeline and release build must verify the deployed content encoding, MIME type, manifest/hash agreement, and immutable cache headers. The raw and compressed candidates both remain below Cloudflare's per-file limit; the exact transport encoding is a build/deployment concern, not a reason to introduce date chunks.

### Browser support

- Responsive behavior from 320 CSS px mobile layouts through desktop widths and at 200% zoom.
- Support the current and previous major stable releases of Chromium, Firefox/Gecko, and Safari/WebKit at release time, including their mobile variants where available.
- Use standards-based APIs with automated Chromium, Firefox, and WebKit browser tests. No Chromium-only correctness path.
- Degrade cache misses into a normal re-download, not a broken or permanently offline state.

## Technical architecture

Provisional stack: TypeScript, Vite, vanilla custom elements or small framework-free view modules, Canvas 2D for the orbit view, a dedicated calculation Web Worker, Vitest for unit/property tests, Playwright for Chromium/Firefox/WebKit browser and accessibility flows, and Wrangler for Cloudflare Workers Static Assets.

All normal calculations run client-side. This makes shared URLs deterministic, removes an availability dependency on a calculation API, and lets matched static assets be served without invoking Worker code. A service worker is deferred until offline behavior is intentionally designed.

Proposed source boundaries:

```text
docs/
  specification/2026-08-08-delta-v-calculator-draft-spec.md
  ui/ui-mockup-v1.png
  ui/ui-mockup-v2.png
src/
  app.ts
  state/url-state.ts
  state/theme.ts
  state/defaults.ts
  domain/bodies.ts
  domain/time.ts
  ephemeris/manifest.ts
  ephemeris/reader.ts
  orbital/lambert.ts
  orbital/endpoint-orbit.ts
  orbital/transfer-search.ts
  worker/calculation-worker.ts
  worker/protocol.ts
  propulsion/ (future)
  ui/body-combobox.ts
  ui/date-controls.ts
  ui/result-card.ts
  ui/orbit-view.ts
  ui/details-panel.ts
data/generated/
  manifest.json
tools/
  build-ephemeris.ts
  generate-reference-fixtures.py
tests/
  unit/
  browser/
  fixtures/reference-cases.json
public/
  ephemeris/
wrangler.jsonc
```

The framework choice is provisional until the first implementation phase confirms bundle size, accessible combobox effort, and visualization needs.

## Accessibility, responsiveness, and performance

- Meet WCAG 2.2 AA for contrast, focus visibility, labels, error association, keyboard order, target size, reduced motion, and non-color cues.
- Verify WCAG 2.2 AA contrast and visible focus independently in the default dark theme and optional light theme.
- Implement endpoint selectors with the ARIA combobox pattern and full keyboard behavior.
- Announce completed result changes through a polite live region, not every intermediate search step.
- Provide a text summary equivalent to the orbit view.
- Keep controls usable at 320 CSS px width and at 200% zoom.
- Initial targets on a mid-range mobile device: interactive shell under 2 seconds on repeat visit, input-to-result update under 500 ms after required data is cached, and no main-thread task over 100 ms during ordinary input.
- Ephemeris data downloads must show progress and support cancellation when inputs change.

## Privacy and deployment

- No user data leaves the browser in v1 beyond ordinary static-asset requests.
- No analytics, cookies, accounts, D1, KV, or R2 are required.
- Deploy the built SPA and immutable ephemeris chunks as Cloudflare Worker static assets.
- Configure SPA fallback, content types, immutable cache headers for hashed data, and a short cache lifetime for `index.html` and the data manifest.
- Deployment is not considered verified until a remote Worker URL has passed the browser smoke suite; local Wrangler success alone is insufficient.

## Resume State

- Current phase: Phase 5 complete locally; remote preview deployment requires separate authorization
- Last completed checkpoint: Phase 5 added size/hash/configuration gates, pinned Wrangler packaging, hardened static headers, SPA fallback, a local Worker smoke suite, and release documentation
- Last known good commit: `224d607` (Phase 4 boundary; Phase 5 boundary is this checkpoint)
- Active blockers: Remote deployment is not authorized. Firefox/Gecko and Safari/WebKit were not tested and remain explicit compatibility risks.
- Last verified commands: 119 unit/reference tests, ephemeris verification, strict typecheck, production build, release verifier, Wrangler dry-run packaging, and 23 Chromium browser flows against the local Worker origin pass on 2026-08-08. See `docs/validation/phase-5-release-candidate.md`.
- Browser note: Firefox/Gecko and Safari/WebKit remain not tested by project decision; no cross-engine pass is inferred from the Chromium result
- Next resume step: authorize a Cloudflare preview deployment and verify its actual URL, or explicitly begin post-v1 Phase 6 custom parking-orbit design

## Phase Map

| Phase | Goal | Dependencies | Can delegate? | Acceptance gate |
| --- | --- | --- | --- | --- |
| 0 | Prove scientific and browser-data feasibility | Approved preliminary specification | Explorer only | DE442 subset, reference transfers, size, memory, and timing evidence pass agreed gates |
| 1 | Establish the accessible, shareable UI shell | Phase 0 contracts | Explorer only | Unit and browser smoke tests pass locally |
| 2 | Build a traceable ephemeris data pipeline | Phase 0 evidence; Phase 1 interfaces | Sequential specialist worker | Generated-data residual report passes over full DE442 coverage |
| 3 | Implement and validate transfer calculations | Phase 2 data reader; approved model | Sequential specialist worker | Solver and independent reference fixtures meet tolerances |
| 4 | Integrate calculation, visualization, and details | Phases 1–3 | Parallel workers with disjoint UI files | Full browser, accessibility, and URL flows pass |
| 5 | Harden and prepare Cloudflare delivery | Phase 4 | No parallel writes to config/docs | Build limits, local Worker smoke, and release checklist pass |
| 6 | Add optional custom parking orbits | Stable v1 after Phase 5 | Sequential domain/UI work | Default results remain unchanged; custom-orbit fixtures and URLs pass |
| 7 | Add powered transit models | Stable v1; approved spacecraft-input model | Sequential propulsion specialist | Independent finite-burn fixtures and comparison UX pass |

## Phased implementation plan

### Phase 0 — Scientific and data feasibility gate

**Goal:** Retire the highest-risk assumptions before committing to the full implementation plan or UI architecture.

**Dependencies:** Preliminary product decision gate complete.

**Owned files:** disposable or clearly marked feasibility tools and reports under `tools/feasibility/`, `docs/feasibility/`, plus proposed reference fixtures under `tests/fixtures/`. No production UI code.

**Subagent split:** Read-only scientific/data explorer work may run independently, but one owner consolidates sources, units, results, and recommendations. No parallel edits to the specification.

**Tasks:**

- [x] Task 1: Inventory exact DE442 target IDs, barycenters, `GM` values, full official coverage, source hashes, and license/provenance for every endpoint. Evidence: `docs/feasibility/phase-0-source-inventory.md` and `tools/feasibility/source-manifest.json`.
- [x] Task 2: Produce a compact deterministic full-coverage browser subset and measure compressed bytes, decoded memory, parse time, and random-access cost. Evidence: `docs/feasibility/phase-0-browser-data-spike.md`.
- [x] Task 3: Generate and independently verify representative inner-, outer-, Pluto-, Hohmann-opportunity-, plane-change-, primary/low-delta-v-, 720-day-boundary-, coverage-boundary-, and no-solution cases. Evidence: `docs/feasibility/phase-0-transfer-reference-spike.md` and five versioned files under `tests/fixtures/`.
- [x] Task 4: Benchmark fixed-date, low-delta-v, and manual 365-day best-day searches in a Web Worker. Chromium passes; Firefox/Gecko and Safari/WebKit are explicitly not tested by project decision and remain pre-release risks. Evidence: `docs/feasibility/phase-0-browser-worker-benchmark.md`.
- [x] Task 5: Select one full immutable asset from measured size/performance, update the specification, and finalize this full phased implementation plan. Evidence: `docs/feasibility/phase-0-final-decision.md`.

**Acceptance gate:** Exact sources, full DE442 coverage, and barycenter semantics are proven; reference transfer and Hohmann-opportunity calculations meet approved tolerances; data fits the selected Cloudflare/browser strategy; searches remain responsive through worker progress/cancellation; no unresolved calculation term remains.

**Checkpoint:** Commit suggestion `docs: validate delta-v feasibility`. Record commands, source hashes, artifact sizes, worst-case errors, browser timings, failed cases, selected cache strategy, and `Next resume step: Phase 1, Task 1`.

### Phase 1 — Testable product shell

**Goal:** A responsive UI shell with validated controls and canonical URL state, using a deterministic placeholder result clearly labeled as such.

**Dependencies:** Complete Phase 0 and approve the resulting full implementation plan.

**Owned files:** `package.json`, lockfile, `index.html`, `src/app.ts`, `src/state/defaults.ts`, `src/state/url-state.ts`, `src/state/theme.ts`, `src/domain/bodies.ts`, `src/ui/*`, `src/styles.css`, `tests/unit/defaults.test.ts`, `tests/unit/url-state.test.ts`, `tests/unit/theme.test.ts`, `tests/browser/app-shell.spec.ts`, `vite.config.ts`, `playwright.config.ts`, `wrangler.jsonc`.

**Subagent split:** Explorer only, read-only, to compare a framework-free accessible combobox with one small UI dependency. Main implementation remains sequential because the repo skeleton and shared contracts are new.

**Tasks:**

- [x] Task 1: Initialize the minimal TypeScript/Vite project and pin Node/package-manager versions. `npm test -- --run`, `npm run typecheck`, and `npm run build` pass with the intentionally empty baseline on Node 24.13.1 and npm 11.9.0.
- [x] Task 2: Write failing default-state and URL-state tests for canonical round trips, omitted/default values, invalid values, unknown keys, model version, maximum duration, plane change, low-delta-v, and precision. Verify that best-day progress/results are excluded from URL state. The 13 focused tests and strict typecheck pass.
- [x] Task 3: Write failing browser tests for dark first-visit default, persisted light-theme selection without URL mutation, keyboard route selection, map-based destination selection, active endpoint replacement, Pluto selection, swapping, synchronized month slider/dropdown input, date validation, optional day, details disclosure, narrow layout, and URL replacement. Seven Chromium flows pass; Firefox/Gecko and Safari/WebKit remain explicitly not tested.
- [x] Task 4: Add a clearly marked fixture result card and interactive labeled orbit-view placeholder matching `docs/ui/ui-mockup-v2.png`; focused Chromium fixture/orbit screenshot baselines were added after 9 behavioral flows stabilized.
- [x] Task 5: Run `npm test -- --run`, `npm run typecheck`, `npm run build`, and the project-approved Chromium browser command. All pass; `dist/` is generated and untracked. Firefox/Gecko and Safari/WebKit remain explicitly not tested.

**Acceptance gate:** Tests pass; dark is the first-visit default and light preference restores without a theme flash or URL change; app works at 320 px and 200% zoom; every endpoint can be selected from the labeled view by pointer/touch and from the upper comboboxes by keyboard; slider/dropdown month changes remain synchronized; copying/reloading a canonical URL restores state; no scientific calculation is implied by placeholder data.

**Checkpoint:** Commit suggestion `feat: establish accessible calculator shell`. Update Resume State with commands/results, commit hash, intentionally untouched scientific modules, remaining decisions, and `Next resume step: Phase 2, Task 1`.

### Phase 2 — Reproducible ephemeris data

**Goal:** Browser-readable, versioned ephemeris data for every supported endpoint barycenter and the complete calculation horizon, with quantified residuals against DE442.

**Dependencies:** Approved body list, time-of-flight horizon, reference frame/time scale, and error budgets.

**Owned files:** `tools/build-ephemeris.ts` or an approved Python equivalent, `src/ephemeris/manifest.ts`, `src/ephemeris/reader.ts`, `data/generated/*`, `public/ephemeris/*`, `tests/unit/ephemeris*.test.ts`, source/provenance documentation.

**Subagent split:** Sequential specialist worker after an explorer records viable SPK parsing/extraction options. Worker owns only the files above, must not change UI or URL contracts, and reports source hashes plus generated sizes.

**Tasks:**

- [x] Task 1: Pin source kernels/constants by URL, version, license/provenance, and SHA-256. `tools/ephemeris/build-manifest.json` records the verified inputs and complete derived-output contract before any production artifact is generated.
- [x] Task 2: Added manifest/schema, synthetic known-state reader, exact-boundary, leap-day, and proleptic-Gregorian-to-TDB tests. The reader returns typed heliocentric J2000 position/velocity states and typed format/range failures.
- [x] Task 3: Implemented pinned deterministic extraction and generated the full asset twice with byte-identical asset and payload hashes. The published content-addressed asset is 12,584,088 bytes with SHA-256 `08c49dc10bab022af2a22f8651d2d5dba292f3cd4deb79f2b8fd468cb7c76e94`.
- [x] Task 4: Compared every segment plus 5,000 fixed-seed randomized heliocentric epochs per endpoint and both coverage boundaries against direct SPICE states. Machine and human residual reports record a 0.152287618 km worst position error and 0.000000521203 km/s worst velocity error, both within gate.
- [x] Task 5: `npm run data:verify`, 27 unit tests, strict typecheck, and production build pass. Verification asserts exact coverage, all ten data bodies including the Sun, file/payload hashes, binary layout, residual gates, and the 25 MiB static-file ceiling.

**Acceptance gate:** All supported bodies cover every possible departure and arrival epoch; residuals meet the approved budget; hashes and provenance are recorded; offline reads return typed state vectors.

**Checkpoint:** Commit suggestion `feat: add validated DE442 ephemeris subset`. Record commands/results, artifact sizes/hashes, residual maxima, known exclusions, and `Next resume step: Phase 3, Task 1`.

### Phase 3 — Transfer engine

**Goal:** A pure, deterministic transfer engine whose outputs match independently generated fixtures within the approved tolerance.

**Dependencies:** Phase 2 reader; approved delta-v definition, transfer branches, constraints, and search bounds.

**Owned files:** `src/domain/time.ts`, `src/orbital/lambert.ts`, `src/orbital/endpoint-orbit.ts`, `src/orbital/plane-change.ts`, `src/orbital/hohmann-opportunity.ts`, `src/orbital/transfer-search.ts`, `src/worker/calculation-worker.ts`, `src/worker/protocol.ts`, `tests/unit/orbital*.test.ts`, `tests/unit/worker*.test.ts`, `tests/fixtures/reference-cases.json`, `tools/generate-reference-fixtures.py`.

**Subagent split:** Sequential specialist worker. A separate spec reviewer may inspect equations and fixtures read-only after implementation. No UI changes.

**Tasks:**

- [x] Task 1: Added vector/unit primitives, 100,000 km reference-orbit conversion, best-case versus plane-change-inclusive endpoint burns, solar-clearance evaluation, and typed failure tests.
- [x] Task 2: The MIT-attributed production Izzo port matches 30 independent fixed fixtures across naturally occurring short/long prograde angles and long inner/outer/Pluto routes; nine independent Hohmann cases cover inward/outward, synodic wrap, and coverage exhaustion.
- [x] Task 3: Added primary/expanded duration, exactly-365-date, shortened-boundary, 720-day/custom-limit, deterministic tie, progress/cancellation, and arrival-coverage tests. Six duration and two exhaustive best-day reference winners pass.
- [x] Task 4: Retained the 30 independently generated direct-state fixtures plus versioned duration, best-day, Hohmann, and no-valid-transfer sets. Every file records generator/kernel/package provenance and hashes.
- [x] Task 5: Repeated the full fixed-input suite three times, asserted identical repeated serialization, and retained the measured Chromium worker budgets: 7.4 ms primary, 282.6 ms extreme expanded, and 1,923.0 ms manual 365-day medians. Gecko and WebKit remain not tested.

**Acceptance gate:** Every reference case meets the approved numerical tolerance; no non-finite result escapes; repeated inputs are bitwise/deterministically serialized; performance target is met or the plan records a concrete optimization blocker.

**Checkpoint:** Commit suggestion `feat: implement validated patched-conic transfers`. Record fixture provenance, worst-case error, timings, unsupported cases, and `Next resume step: Phase 4, Task 1`.

### Phase 4 — Product integration

**Goal:** Replace placeholders with real calculations and a truthful, accessible visualization/details experience.

**Dependencies:** Stable Phase 1 state contract and Phase 3 result contract.

**Owned files:** `src/app.ts`, `src/ui/result-card.ts`, `src/ui/orbit-view.ts`, `src/ui/details-panel.ts`, related styles, `tests/browser/calculation-flow.spec.ts`, accessibility and visual tests.

**Subagent split:** Two parallel workers are safe only after interfaces freeze: worker A owns `result-card.ts` and `details-panel.ts`; worker B owns `orbit-view.ts`. Both treat `app.ts`, shared styles, and browser tests as read-only; the main agent integrates shared changes afterward.

**Tasks:**

- [x] Task 1: Added live Chromium flows for fixed-day, manual 365-day search and **Use this date**, primary/low-delta-v, plane-change/best-case, default/custom duration, stale/loading/error/retry states, extended precision, cancellation, and restored URLs.
- [x] Task 2: Wired content-hash-verified DE442 loading and transfer search through a replaceable module worker. The last result remains visibly stale until replacement; manual search yields progress and cancellation.
- [x] Task 3: The result/details surfaces render burn and v-infinity breakdowns, assumptions, chosen epochs/duration, branch/iterations, solar clearance, effective horizon, model/data versions, Hohmann opportunity, and limitations.
- [x] Task 4: Fixed ECLIPJ2000 reference and projection tests pass. Every body anchor uses the settled departure snapshot and one monotonic logarithmic transform; Canvas renders the selected departure/arrival presentation with text equivalent, reduced-motion behavior, resize handling, collision-adjusted labels, and visible **Not to scale** disclosure.
- [x] Task 5: 119 unit/reference tests and 21 Chromium flows pass, including named-control/unique-ID checks, both-theme contrast, 320 px, 200% text scaling, reduced motion, date-position changes, and reviewed visual baselines. Gecko and WebKit remain not tested.

**Acceptance gate:** Real results drive every surface; URL restore is deterministic; every body anchor matches ephemeris-derived direction and radial ordering for fixed reference dates; visualization and text agree; keyboard/screen-reader flows work; both themes pass contrast checks; standard and extended display formatting pass boundary cases.

**Checkpoint:** Commit suggestion `feat: integrate delta-v calculation experience`. Record screenshots, audit results, known visual debt, and `Next resume step: Phase 5, Task 1`.

### Phase 5 — Cloudflare hardening and release candidate

**Goal:** A documented, size-checked release candidate deployable as Cloudflare Worker static assets.

**Dependencies:** Phase 4 acceptance gate.

**Owned files:** `wrangler.jsonc`, build configuration, cache headers/routing files, `README.md`, release checklist, deployment smoke tests, this specification's final status fields.

**Subagent split:** No parallel writes. Deployment configuration, documentation, and verified commands must remain consistent.

**Tasks:**

- [x] Task 1: Added release build checks for application bundle budgets, the per-file 25 MiB maximum, 20,000-file maximum, content hashes, SPA fallback, ephemeris integrity, cache rules, and security headers.
- [x] Task 2: Production build and Wrangler dry run pass; local Wrangler responses and 23 Chromium browser flows pass against the Worker origin.
- [x] Task 3: Recorded each outcome in `docs/validation/phase-5-release-candidate.md`. Chromium, keyboard, narrow width, text scaling, reduced motion, automated forced colors, slow ephemeris loading, and corrupted URL handling pass. Firefox/Gecko and Safari/WebKit remain not tested; a human Windows High Contrast visual review is deferred.
- [x] Task 4: Documented local development, data regeneration, scientific limitations, test commands, and deployment commands in `README.md`.
- [x] Task 5: Remote deployment was not separately authorized and was not run. No remote verification or deployment URL is claimed.

**Acceptance gate:** Production build and local Worker smoke pass; assets fit platform limits; provenance is published; manual outcomes are recorded; remote status is stated precisely.

**Checkpoint:** Commit suggestion `chore: prepare Cloudflare release candidate`. Update Resume State with exact commands/results, commit and optional deployment URL, skipped manual checks, remaining risks, and the next release action.

### Phase 6 — Optional custom parking orbits (post-v1)

**Goal:** Let advanced users override either 100,000 km reference orbit without complicating the default flow.

**Dependencies:** A stable and validated v1 release; user feedback on useful orbit presets and custom radius/altitude semantics.

**Owned files:** `src/orbital/endpoint-orbit.ts`, new advanced endpoint controls, URL-state schema/version migration, endpoint-orbit unit/reference tests, and related browser tests.

**Subagent split:** Sequential domain work followed by UI work because the URL and calculation contracts depend on the finalized orbit schema.

**Tasks:**

- [ ] Task 1: Specify supported orbit forms and validation—at minimum the 100,000 km default and custom circular altitude/radius—plus behavior for rings, atmospheres, Hill-sphere limits, and major moons.
- [ ] Task 2: Add failing domain/reference tests and versioned URL round-trip tests for independent departure and arrival orbit choices.
- [ ] Task 3: Implement endpoint-orbit calculations and reveal controls only behind a **Custom parking orbits** toggle.
- [ ] Task 4: Add comparison and regression tests proving that all omitted/default parameters reproduce v1 results exactly.
- [ ] Task 5: Run the complete numerical, URL, browser, accessibility, and build suites.

**Acceptance gate:** Default use remains as simple as v1; custom orbit links restore exactly; infeasible inputs are explained; baseline reference fixtures are unchanged.

**Checkpoint:** Commit suggestion `feat: add optional custom parking orbits`. Record the URL/model version, migration behavior, fixtures, manual checks, and `Next resume step: Phase 7 specification review`.

### Phase 7 — Powered transit models (future exploration)

**Goal:** Compare the ballistic baseline with an explicitly configured finite-burn or continuous-thrust trajectory without conflating their delta-v, duration, or feasibility.

**Dependencies:** Stable v1; approved spacecraft/propulsion input schema, dynamics fidelity, optimizer objective, performance budget, and independent validation tool.

**Owned files:** new `src/propulsion/*`, new powered-trajectory worker boundary, advanced propulsion controls, versioned URL schema, powered-transfer fixtures, and comparison browser tests. Existing Lambert code remains the baseline and must not be replaced.

**Subagent split:** Begin with read-only scientific exploration. Implementation is sequential under an orbital/propulsion specialist until the numerical contract is stable; comparison UI may then proceed separately against frozen result types.

**Tasks:**

- [ ] Task 1: Write a separate design decision covering finite-burn versus low-thrust scope, force model, mass depletion, control parameterization, objective, solver, and validation source.
- [ ] Task 2: Create independent reference trajectories and failing conservation, convergence, and boundary tests before production implementation.
- [ ] Task 3: Implement the powered propagator/optimizer behind a cancellable worker boundary with explicit non-convergence results.
- [ ] Task 4: Add an advanced comparison UI showing ballistic versus powered duration, delivered delta-v, propellant, and assumptions; never reduce this to an unexplained toggle.
- [ ] Task 5: Validate representative inner- and outer-system transfers, long durations, URL restoration, performance, accessibility, and graceful cancellation.

**Acceptance gate:** Independent reference trajectories meet approved tolerances; spacecraft inputs and objective are explicit; ballistic results remain unchanged; comparisons distinguish delta-v, propellant, and duration correctly.

**Checkpoint:** Commit suggestion `feat: add powered transfer comparison`. Record model/version, reference-tool provenance, worst-case error, performance, non-convergent cases, and remaining mission-design limitations.

## Draft completion checklist

- [x] Original sketch translated into a first polished mockup.
- [x] Core usability and URL behavior specified.
- [x] Scientific ambiguity made explicit with a provisional calculation model.
- [x] Uniform 100,000 km barycentric-radius reference orbits and arrival capture selected as the baseline.
- [x] Transfer duration made a visible baseline result.
- [x] Custom parking orbits and powered transit recorded as post-v1 phases.
- [x] Real-data provenance and full DE442-coverage validation strategy specified.
- [x] Cloudflare-compatible packaging direction specified.
- [x] Resumable phases, owned files, checks, and checkpoints added.
- [x] Resolve every item in the pre-implementation decision gate.
- [x] Pluto confirmed as a fully selectable v1 endpoint.
- [x] Labeled map endpoint selection and synchronized month slider/dropdown added to the UI contract.
- [x] Dark default theme and locally persisted light-theme toggle added to the UI contract.
- [x] Solar System view required to mirror ephemeris-derived relative positions for the effective departure date.
- [x] DE442 system barycenters selected as the ephemeris endpoints.
- [x] Day 15, 720-day duration, plane-change-inclusive default, optional low-delta-v comparison, and a manual 365-day best-day search recorded.
- [x] Primary and low-delta-v search horizons defined.
- [x] Selectable dates expanded and capped to exact official DE442 coverage.
- [x] Next idealized Hohmann opportunity added as a derived result.
- [x] Responsive Chromium, Firefox/Gecko, and Safari/WebKit support recorded.
- [x] The 100,000 km endpoint-orbit value defined as barycentric orbital radius, not altitude.
- [x] Two-decimal standard display, four-decimal **More digits** display, and numerical validation gates approved.
- [x] Draft 1.0 closes the pre-implementation decision gate before Phase 0 begins.
- [x] Phase 0 closes with Chromium passed, Firefox/Gecko and Safari/WebKit explicitly not tested, and their compatibility retained as a pre-release risk.
- [x] One full immutable ephemeris asset plus a small revalidated manifest selected for v1; coarse date chunks rejected.
- [x] Draft 2.0 finalizes the full phased implementation plan and advances the resume point to Phase 1, Task 1.
