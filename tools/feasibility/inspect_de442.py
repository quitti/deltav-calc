"""Inspect a DE442 SPK without changing or extracting the source kernel.

Usage:
    python inspect_de442.py path/to/de442.bsp

The script requires SpiceyPy 7.0.0. It emits deterministic JSON containing
the source hashes and every SPK segment descriptor.
"""

from __future__ import annotations

import hashlib
import json
import sys
from pathlib import Path

import spiceypy as spice


def digest(path: Path, algorithm: str) -> str:
    hasher = hashlib.new(algorithm)
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            hasher.update(block)
    return hasher.hexdigest()


def inspect_spk(path: Path) -> dict[str, object]:
    segments: list[dict[str, object]] = []
    handle = spice.dafopr(str(path))
    try:
        spice.dafbfs(handle)
        while spice.daffna():
            descriptor = spice.dafgs()
            doubles, integers = spice.dafus(descriptor, 2, 6)
            target, center, frame, data_type, start_address, end_address = (
                int(value) for value in integers
            )
            segments.append(
                {
                    "target": target,
                    "target_name": spice.bodc2n(target),
                    "center": center,
                    "center_name": spice.bodc2n(center),
                    "frame": frame,
                    "frame_name": spice.frmnam(frame),
                    "data_type": data_type,
                    "start_et_seconds": float(doubles[0]),
                    "end_et_seconds": float(doubles[1]),
                    "start_address": start_address,
                    "end_address": end_address,
                }
            )
    finally:
        spice.dafcls(handle)

    return {
        "file": path.name,
        "bytes": path.stat().st_size,
        "md5": digest(path, "md5"),
        "sha256": digest(path, "sha256"),
        "segments": segments,
    }


def main() -> int:
    if len(sys.argv) != 2:
        print("Usage: python inspect_de442.py path/to/de442.bsp", file=sys.stderr)
        return 2

    kernel = Path(sys.argv[1]).resolve()
    if not kernel.is_file():
        print(f"Kernel not found: {kernel}", file=sys.stderr)
        return 2

    print(json.dumps(inspect_spk(kernel), indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
