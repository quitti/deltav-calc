# Phase 0 source inventory

Status: Task 1 complete; time-scale finding resolved
Verified: 2026-08-08

## Outcome

The full `de442.bsp` kernel is the correct ephemeris source for the approved date span. The smaller `de442s.bsp` is not usable because it covers only 1849-12-26 through 2150-01-22.

Local inspection confirms that `de442.bsp` contains all nine selected endpoint barycenters as type-2 Chebyshev SPK segments in the J2000 frame, centered on the Solar System barycenter. All nine have the same ephemeris-time bounds.

The kernel is suitable as the authoritative state-vector source. The browser package must be a validated derived artifact rather than a copy of the complete 114 MiB source kernel.

## Selected primary sources

| Artifact | Role | Bytes | SHA-256 | Notes |
| --- | --- | ---: | --- | --- |
| [`de442.bsp`](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/de442.bsp) | Authoritative state vectors | 119,771,136 | `8d5001fab315eeff222cc51f7cf7ffcdb43fb38fb9ac73ff09e09a5b361fd388` | Local MD5 `446656322267e7b819a26cb08a0d8718` matches NAIF's published checksum. |
| [`de442_tech-comments.txt`](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/de442_tech-comments.txt) | DE442 coverage, contents, provenance, and mass parameters | 31,841 | `1722f24a198fe54f8c25ae089ccfd06efd4bf22092e71da5d9d410040af5f666` | Authoritative source for the DE442 system `GM` values used below. |
| [`naif0012.tls`](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/lsk/naif0012.tls) | Reproducing current SPICE UTC/TDB conversions in validation tools | 5,257 | `678e32bdb5a744117a467cd9601cd6b373f0e9bc9bbde1371d5eee39600a039b` | Validation input only; it cannot predict future leap seconds. |

The locally downloaded [`gm_de440.tpc`](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/pck/gm_de440.tpc) was reviewed but is not selected as the production `GM` source. DE442 publishes its own integration mass parameters in its technical comments, and those values should remain paired with the DE442 state vectors.

## Coverage and segment structure

Official DE442 coverage is:

- Calendar label: 1549-12-31 00:00 through 2650-01-25 00:00 ET.
- Julian ephemeris dates: 2287184.50 through 2688976.50.
- SPK descriptor bounds: `-14200747200.0` through `20514081600.0` TDB/ET seconds past J2000.
- Frame: SPICE frame 1, `J2000`.
- Center: NAIF body 0, Solar System barycenter.
- Segment data type: SPK type 2, Chebyshev position records with velocity obtained by differentiation.

The application needs heliocentric state vectors for the Lambert calculation and date-faithful view. For each epoch it must subtract the Sun's barycentric position and velocity from the selected endpoint barycenter's state. It must not treat Solar System barycentric coordinates as already heliocentric.

## Endpoint mapping and mass parameters

Mass parameters below are copied from the DE442 technical comments and use `km^3/s^2`. The Earth endpoint uses `GMB`, the combined Earth-Moon-system value, because endpoint 3 is the Earth barycenter.

| UI body | NAIF target | Ephemeris endpoint | DE442 `GM` | Use |
| --- | ---: | --- | ---: | --- |
| Mercury | 1 | Mercury barycenter | 22,031.868551 | Reference-orbit burn model |
| Venus | 2 | Venus barycenter | 324,858.592000 | Reference-orbit burn model |
| Earth | 3 | Earth barycenter | 403,503.235648 | Reference-orbit burn model; DE442 `GMB` |
| Mars | 4 | Mars barycenter | 42,828.375816 | Reference-orbit burn model |
| Jupiter | 5 | Jupiter barycenter | 126,712,764.100000 | Reference-orbit burn model |
| Saturn | 6 | Saturn barycenter | 37,940,584.841800 | Reference-orbit burn model |
| Uranus | 7 | Uranus barycenter | 5,794,556.400000 | Reference-orbit burn model |
| Neptune | 8 | Neptune barycenter | 6,836,527.100580 | Reference-orbit burn model |
| Pluto | 9 | Pluto barycenter | 975.500000 | Reference-orbit burn model |
| Sun | 10 | Sun | 132,712,440,041.253311 | Heliocentric two-body Lambert propagation |

The values are gravitational mass parameters, not separate inertial masses and gravitational constants. Using `GM` directly avoids introducing a second source and unnecessary precision loss.

## Resolved time-scale finding

Draft 1.0 currently maps every selected date to 12:00 UTC. This is not a stable scientific definition across the full DE442 span:

1. UTC was introduced in its current leap-second form in 1972. SPICE applies a conventional pre-1972 mapping rather than recovering literal historical UTC.
2. UTC-to-TDB conversion after the last published leap second is provisional because future leap seconds cannot be predicted.
3. The kernel ends at 2650-01-25 00:00 ET, so 2650-01-25 12:00 UTC is outside coverage.

Approved resolution: interpret a selected calendar date as **00:00 TDB on the proleptic Gregorian calendar**. This is deterministic across the full span, matches the ephemeris time scale, and allows both official boundary dates to remain selectable. The UI continues to show a date without exposing a time-of-day control, while calculation details state the TDB convention.

The rejected 12:00 convention would have forced the upper selectable date to 2650-01-24. Literal UTC is not claimed for the full range.

## Licensing and provenance

NAIF's published rules allow anyone to download and use kernels hosted on the NAIF server. They permit redistribution of an unmodified NAIF kernel; a modified kernel must be renamed and re-attributed to the modifier. Commercial SPICE use is allowed without fees, acknowledgement is encouraged, and the material is supplied without warranty.

The planned browser data is transformed, derived data rather than an unmodified kernel. It must therefore:

- use project-specific filenames rather than `de442.bsp`;
- identify this project as the producer of the transformation;
- retain the source URL, source SHA-256, source MD5, transformation version, output hashes, coverage, units, frame, and error report;
- include the NASA/JPL/NAIF acknowledgement and applicable disclaimer;
- avoid implying NASA, JPL, Caltech, or NAIF endorsement; and
- remain outside the claim that all repository contents are original MIT-licensed work.

The project does not redistribute the SPICE Toolkit. SpiceyPy is used only as a temporary feasibility inspector at this checkpoint and is not yet a project dependency.

## Reproduction record

Local evidence was produced with:

- PowerShell `Get-FileHash` using SHA-256 and MD5;
- Python 3.12;
- SpiceyPy 7.0.0 installed into a temporary directory; and
- [`tools/feasibility/inspect_de442.py`](../../tools/feasibility/inspect_de442.py).

Inspector assertions to carry into Task 2:

- target IDs are exactly 1 through 9 plus Sun 10 for application needs;
- every selected endpoint segment has center 0, frame 1, data type 2, and identical coverage;
- the downloaded kernel hash must match this inventory before extraction; and
- every derived state-vector reader must be tested against direct SPICE evaluation at boundaries and randomized interior epochs.

## Primary references

- [DE442 technical comments](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/de442_tech-comments.txt)
- [NAIF planetary SPK summaries](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/aa_summaries.txt)
- [NAIF planetary SPK checksums](https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/aa_checksums.txt)
- [SPICE time subsystem](https://naif.jpl.nasa.gov/pub/naif/toolkit_docs/C/req/time.html)
- [NAIF rules regarding use of SPICE](https://naif.jpl.nasa.gov/naif/rules.html)
