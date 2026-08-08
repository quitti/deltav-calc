# Third-party notices

This repository contains a derived browser ephemeris asset and development-time tooling that use third-party scientific data and software. The project's MIT License applies only to project-authored material; it does not relicense these inputs.

## JPL/NAIF DE442 source data

The generated `public/ephemeris/de442-browser-v1.08c49dc10bab022af2a22f8651d2d5dba292f3cd4deb79f2b8fd468cb7c76e94.bin` asset is derived from:

- `de442.bsp`, 119,771,136 bytes, SHA-256 `8d5001fab315eeff222cc51f7cf7ffcdb43fb38fb9ac73ff09e09a5b361fd388`, from <https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/de442.bsp>.
- `de442_tech-comments.txt`, 31,841 bytes, SHA-256 `1722f24a198fe54f8c25ae089ccfd06efd4bf22092e71da5d9d410040af5f666`, from <https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/de442_tech-comments.txt>. This supplies coverage provenance and system gravitational parameters.
- `naif0012.tls`, 5,257 bytes, SHA-256 `678e32bdb5a744117a467cd9601cd6b373f0e9bc9bbde1371d5eee39600a039b`, from <https://naif.jpl.nasa.gov/pub/naif/generic_kernels/lsk/naif0012.tls>. This is used only by validation/reference tooling for time conversion and is not embedded in the browser asset.

The transformation partitions the exact DE442 coverage into deterministic equal-duration segments, fits barycentric J2000 Chebyshev position coefficients, stores orders 0–2 as little-endian float64 and later orders as little-endian float32, and derives analytic velocity. Runtime heliocentric states subtract the Sun's barycentric state. The renamed output is project-generated derived data, not an unmodified NAIF kernel. Its source/output contract is in `tools/ephemeris/build-manifest.json`; quantified residuals are in `data/generated/de442-browser-v1.residuals.json` and `docs/data/de442-browser-v1-residuals.md`.

We gratefully acknowledge NASA's Navigation and Ancillary Information Facility and the Jet Propulsion Laboratory for making SPICE and planetary ephemeris data available. Their published usage rules are at <https://naif.jpl.nasa.gov/naif/rules.html>. NASA, JPL, Caltech, and NAIF do not endorse this project. The source material and this derived asset are supplied without warranty; this educational calculator is not suitable for mission planning.

## Development and validation software

These packages are used to generate or independently validate data and reference fixtures; they are not shipped as executable browser dependencies:

- SpiceyPy 7.0.0, MIT License: <https://pypi.org/project/spiceypy/7.0.0/>.
- NumPy 2.4.6, BSD-led multi-license expression: <https://pypi.org/project/numpy/2.4.6/>.
- LambertHub 1.0.0, Apache License 2.0: <https://pypi.org/project/lamberthub/1.0.0/>.

The Phase 0 disposable browser benchmark contains an attributed JavaScript adaptation of LambertHub's Izzo implementation, which credits the poliastro team. If that code is promoted into the production browser application, its exact upstream revision and full applicable notices must be recorded here before release.
