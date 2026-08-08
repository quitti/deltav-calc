"""Find a reproducible one-day Lambert candidate that intersects the Sun.

This discovery tool searches near-opposition endpoint geometries first. Its
output is used to select a small typed-failure fixture; it is not production
code and does not write repository data.
"""

from __future__ import annotations

import argparse
import heapq
import math
from pathlib import Path

import numpy as np
import spiceypy as spice
from lamberthub import gooding1990

from generate_hohmann_references import ecliptic_state
from generate_transfer_references import (
    BODIES,
    IAU_NOMINAL_SOLAR_RADIUS_KM,
    SECONDS_PER_DAY,
    SUN_GM_KM3_S2,
    conic_perihelion_km,
    date_et,
    minimum_arc_radius_km,
    state,
)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("kernel", type=Path)
    parser.add_argument("lsk", type=Path)
    args = parser.parse_args()
    spice.furnsh(str(args.lsk))
    spice.furnsh(str(args.kernel))
    try:
        start_et = date_et("2000-01-01")
        day_count = int((date_et("2101-01-01") - start_et) / SECONDS_PER_DAY)
        closest: list[tuple[float, float, str, str]] = []
        names = list(BODIES)
        for offset in range(day_count):
            et = start_et + offset * SECONDS_PER_DAY
            positions = {
                name: ecliptic_state(int(BODIES[name]["target"]), et)[0]
                for name in names
            }
            for departure in names:
                for arrival in names:
                    if departure == arrival:
                        continue
                    r1 = positions[departure]
                    r2 = positions[arrival]
                    cosine = float(
                        np.dot(r1, r2) / (np.linalg.norm(r1) * np.linalg.norm(r2))
                    )
                    opposition_error = abs(
                        math.pi - math.acos(max(-1.0, min(1.0, cosine)))
                    )
                    item = (-opposition_error, et, departure, arrival)
                    if len(closest) < 500:
                        heapq.heappush(closest, item)
                    elif item > closest[0]:
                        heapq.heapreplace(closest, item)

        for negative_error, et, departure, arrival in sorted(
            closest, key=lambda item: -item[0]
        ):
            r1, _ = state(int(BODIES[departure]["target"]), et)
            r2, _ = state(
                int(BODIES[arrival]["target"]), et + SECONDS_PER_DAY
            )
            try:
                v1, _ = gooding1990(
                    SUN_GM_KM3_S2,
                    r1,
                    r2,
                    SECONDS_PER_DAY,
                    M=0,
                    prograde=True,
                )
                perihelion = conic_perihelion_km(r1, v1)
                if perihelion > IAU_NOMINAL_SOLAR_RADIUS_KM:
                    continue
                minimum_radius = minimum_arc_radius_km(
                    r1, v1, et, et + SECONDS_PER_DAY
                )
                if minimum_radius <= IAU_NOMINAL_SOLAR_RADIUS_KM:
                    print(
                        spice.timout(et, "YYYY-MM-DD ::TDB"),
                        departure,
                        arrival,
                        "oppositionErrorDegrees=",
                        math.degrees(-negative_error),
                        "minimumArcRadiusKm=",
                        minimum_radius,
                    )
                    return
            except Exception:
                continue
        raise RuntimeError("No one-day solar-intersection case found")
    finally:
        spice.kclear()


if __name__ == "__main__":
    main()
