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
- LambertHub 1.0.0 is used only by independent Python reference generators. Its distribution metadata is contradictory: the package classifier says Apache Software License, while the bundled `LICENSE` and README badge identify GNU GPL v3. This project conservatively treats that development dependency as GPL-3.0 and does not copy or deploy it: <https://pypi.org/project/lamberthub/1.0.0/>.

## poliastro Izzo implementation

`src/orbital/lambert.ts` and the Phase 0 disposable browser benchmark contain a TypeScript/JavaScript port of the zero-revolution portion of poliastro 0.17.0's Izzo implementation and its hypergeometric helper:

- Official release archive: <https://github.com/poliastro/poliastro/archive/refs/tags/v0.17.0.zip>, SHA-256 `18e52604b092a1d0e93ff2d2e368d719ca54cd7b4299d232a59dcc81c90fd8b8`.
- `src/poliastro/core/iod.py`, SHA-256 `433bb5196490cd336888d8492d513884553ff33e8d79a3a3af5d433a14f665d2`.
- `src/poliastro/_math/special.py`, SHA-256 `11dbef7a3f70d7d96738fbe302c832402f967310416843e1b8c533ef18dd6148`.

The port removes Python, NumPy, Numba, unit-wrapper, and multi-revolution code; uses the project's typed vector primitives and failures; and retains only the approved zero-revolution prograde branch. It was modified for this project in 2026.

> The MIT License (MIT)
>
> Copyright (c) 2012-2021 Juan Luis Cano Rodríguez and the poliastro development team
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
