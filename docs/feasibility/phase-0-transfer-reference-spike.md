# Phase 0 transfer-reference spike

Status: Phase 0 Task 3 complete

Verified: 2026-08-08

## Outcome

Thirty deterministic fixed-departure cases now exercise all nine selectable endpoint barycenters, inward and outward routes, contemporary and DE442-boundary eras, leap days, the 720-day limit, Pluto, both endpoint-plane models, and naturally occurring short- and long-angle prograde geometries.

The fixture is [`tests/fixtures/phase-0-fixed-transfers.json`](../../tests/fixtures/phase-0-fixed-transfers.json). Its SHA-256 is `ad50fe08f01e5e38e5b76e26ef16eacab346b43399bfe856a11adcf125e0238d`.

The optimized-duration fixture is [`tests/fixtures/phase-0-duration-searches.json`](../../tests/fixtures/phase-0-duration-searches.json). Its SHA-256 is `d6bc1c877b5ee55a8154f3ce6b0a8944b345a87072d9c590c114bd94509654aa`.

Together these complete the fixed-transfer, primary-duration, expanded low-delta-v, best-case-alignment, and arrival-coverage-shortening portions of Phase 0 Task 3.

The remaining Task 3 fixtures are:

- [`tests/fixtures/phase-0-best-day-searches.json`](../../tests/fixtures/phase-0-best-day-searches.json), SHA-256 `61844deec0cfd420a10441741462f590b92d8841f428ffaa55a92e63f6dc48d8`;
- [`tests/fixtures/phase-0-hohmann-opportunities.json`](../../tests/fixtures/phase-0-hohmann-opportunities.json), SHA-256 `84f01ad181814abd5b60c0a234963c30e2b0f2766e65bdf4364fa192c0850b0a`; and
- [`tests/fixtures/phase-0-no-valid-transfers.json`](../../tests/fixtures/phase-0-no-valid-transfers.json), SHA-256 `a9586ebe6c71c6b1faeb2243e0b98821ce9e26e140c52d8917c3e45a12a89a9e`.

All five Task 3 fixture files were generated twice with byte-identical results.

## Independent reference method

The generator reads geometric barycenter states directly from the official `de442.bsp`, subtracts the Sun state, and solves each heliocentric transfer twice:

- LambertHub 1.0.0 Gooding 1990 is the recorded reference result.
- LambertHub 1.0.0 Izzo 2015 is the independent algorithm cross-check.
- Both calls use zero revolutions and prograde motion.
- The endpoint date convention is `00:00:00 TDB` on the proleptic Gregorian calendar.
- Delta-v is calculated independently for the approved 100,000 km barycentric reference orbits and for both approved endpoint-plane modes.

LambertHub documents that a zero-revolution transfer has one solution and that its `low_path` setting has no effect in that case. The fixture therefore records whether the prograde endpoint geometry is short-angle or long-angle; it does not invent a second low/high-path branch.

The tool dependency is used only to generate independent validation data; it is not selected as browser production code. LambertHub 1.0.0 is Apache-2.0 licensed. The PyPI wheel SHA-256 recorded during the spike is `3a1f7ebadad9e325a8e06ae3da4680b716aeeb51c765debd9491267356c92ef4`.

## Results

| Measure | Result |
| --- | ---: |
| Cases | 30 |
| Short-angle prograde geometries | 10 |
| Long-angle prograde geometries | 20 |
| Maximum Gooding/Izzo endpoint-velocity disagreement | `2.1147451702289197e-12 km/s` |
| Approved production delta-v tolerance | `0.0001 km/s` |
| Solar-clearance failures | 1 |

The independent solvers agree roughly eight orders of magnitude more closely than the approved end-to-end delta-v tolerance. The fixture records full state vectors, transfer endpoint velocities, full and plane-projected `v∞`, departure and arrival burns, delta-v totals, transfer angle, solar clearance, model constants, package versions, and source/generator hashes.

Two consecutive runs of the final corrected generator produced byte-identical output with SHA-256 `ad50fe08f01e5e38e5b76e26ef16eacab346b43399bfe856a11adcf125e0238d`.

### Optimized-duration results

Six cases independently exercise the specified one-day coarse scan and one-second bounded refinement. Their selected Gooding solutions agree with Izzo to at most `1.068038150406654e-12 km/s`. Two consecutive full search runs produced byte-identical output with SHA-256 `d6bc1c877b5ee55a8154f3ce6b0a8944b345a87072d9c590c114bd94509654aa`.

Notable cases:

- Earth to Jupiter improves from `59.037120 km/s` at the 720-day primary boundary to `36.609242 km/s` at the `1956.564624`-day expanded-horizon boundary for the selected geometry.
- Venus to Pluto selects `10589.234955` days within a `32462.120794`-day low-delta-v horizon.
- Pluto to Venus selects `29710.478559` days and exposes 291 coarse local-minimum seeds over the same expanded horizon.
- The 2649-01-25 Mars-to-Jupiter case shortens both searches from the configured 720 days to exactly 365 days at the official DE442 arrival boundary.

On the current development machine, exhaustive Python reference runs took roughly 77–82 seconds for these six cases. This is not a browser benchmark, but it identifies the Pluto expanded-horizon search as the critical Phase 0 Task 4 workload. The browser implementation remains required to run in a cancellable Web Worker and may prune candidates only if it reproduces these reference winners.

### Exactly-365-date results

Two cases evaluate exactly the selected date plus the following 364 TDB calendar dates. The default Earth-to-Mars case performs a complete 720-day duration search for every departure date and selects 2030-12-27, a `283.813291`-day transfer at `5.276892 km/s`. The upper-boundary case begins 2649-01-25 and proves that each later departure loses one day of arrival coverage; its winner remains the first date with a 365-day transfer.

The exhaustive two-case Python run took about 323–326 seconds on the current development machine. This is the critical manual-search workload for Task 4 and a direct reason to require worker progress and cancellation.

### Idealized Hohmann-opportunity results

Nine direct-DE442 cases cover inward and outward routes, inner and outer bodies, Pluto, synodic wrap, and coverage exhaustion. Valid opportunities refine to at most `0.000002363°` phase residual. The 2650-01-01 Earth-to-Mars case has only 24 days of coverage remaining and stays `48.938125°` from the ideal phase, so it returns `no-opportunity-within-coverage`.

The Neptune/Pluto cases demonstrate why this result is informational: their nominal Hohmann transfer is about 37,492 days and the next idealized phase match from 2100 occurs in the 2350s/2360s. The UI must retain the **idealized circular, coplanar comparison** qualifier and must not call this a practical launch window.

### Typed failure results

The no-valid-transfer fixture distinguishes two failure causes:

- `solar-intersection`: Saturn to Earth on 2079-01-15 with a one-day maximum has exactly one candidate, whose flown arc reaches about 40,586 km from the Sun and is rejected.
- `arrival-coverage-exhausted`: Earth to Mars on 2650-01-25 has zero days of arrival coverage and therefore no candidate duration at or above the one-day minimum.

## Solar-clearance decision

Use the IAU 2015 nominal solar radius, `695,700 km`, as the v1 hard clearance boundary. A candidate is invalid when the minimum heliocentric radius **along the flown Lambert arc** is less than or equal to that value.

Do not reject a path merely because the full osculating conic has a perihelion inside the Sun. The perihelion can lie on an unflown portion of the conic. This distinction occurred in the fixture set: `earth-mars-contemporary` has an osculating perihelion of about 646,371 km but its flown arc remains outside the threshold. `saturn-pluto` actually traverses a minimum radius of about 278,924 km and is correctly marked invalid.

The production implementation should calculate this constraint analytically from the transfer conic where practical. The reference generator independently samples the arc and refines its minimum to a one-millisecond time interval using SPICE conic propagation.

## Search-refinement decision

Use this deterministic policy for the remaining Task 3 search fixtures and the production specification:

1. Search integer flight durations from 1 day through the effective horizon, including both endpoints.
2. Treat every valid coarse point no greater than its valid immediate neighbors as a refinement seed. Also retain valid search endpoints as candidates.
3. Refine each seed inside its adjacent one-day intervals with bounded minimization to a one-second flight-time tolerance. Invalid, non-finite, and solar-intersecting evaluations do not become minima.
4. Select the smallest unrounded total delta-v for the active endpoint-plane mode. If totals differ by no more than `1e-9 km/s`, choose the shorter flight.
5. For the manual 365-day departure search, run the same duration search at exactly 365 consecutive calendar dates beginning with the selected date. Break a remaining tie by the earlier departure date.

This scans the whole requested horizon rather than assuming the nominal Hohmann time contains the best direct solution. Phase 0 timing will determine whether all refinement seeds are affordable in-browser or whether an equivalent, proven pruning strategy is needed.

## Reproduction

Required temporary packages:

- Python 3.12
- SpiceyPy 7.0.0
- NumPy 2.4.6
- LambertHub 1.0.0

Run:

```powershell
python tools/feasibility/generate_transfer_references.py C:\path\to\de442.bsp C:\path\to\naif0012.tls tests/fixtures/phase-0-fixed-transfers.json
```

The generator verifies the two Lambert solutions agree within `1e-9 km/s` at both endpoints and stops on any mismatch. Source and generated hashes are embedded in the fixture.

## Task 3 conclusion

The selected model now has independent, versioned evidence for fixed transfers, optimized durations, expanded low-delta-v horizons, exactly-365-date searches, idealized Hohmann opportunities, plane modes, solar rejection, and arrival-coverage exhaustion. Phase 0 can proceed to real-browser worker timing without an unresolved transfer-model term.
