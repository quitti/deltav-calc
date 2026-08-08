"""Generate Phase 0 idealized Hohmann-opportunity reference fixtures."""

from __future__ import annotations

import argparse
import importlib.metadata
import json
import math
from pathlib import Path
from typing import Any, Callable

import numpy as np
import spiceypy as spice

from generate_search_references import DE442_END_ET
from generate_transfer_references import (
    BODIES,
    SECONDS_PER_DAY,
    SUN_GM_KM3_S2,
    date_et,
    sha256,
    vector,
)


REFINEMENT_TOLERANCE_DAYS = 1.0 / SECONDS_PER_DAY
PHASE_MATCH_LIMIT_DEGREES = 1e-4
CASES = [
    ("earth-mars-outward", "earth", "mars", "2030-01-15"),
    ("mars-earth-inward", "mars", "earth", "2030-01-15"),
    ("earth-jupiter-outward", "earth", "jupiter", "2032-09-15"),
    ("jupiter-earth-inward", "jupiter", "earth", "2032-09-15"),
    ("venus-mercury-inward", "venus", "mercury", "2040-06-15"),
    ("mercury-venus-outward", "mercury", "venus", "2040-06-15"),
    ("neptune-pluto-outward", "neptune", "pluto", "2100-01-15"),
    ("pluto-neptune-inward", "pluto", "neptune", "2100-01-15"),
    ("coverage-clipped-unavailable", "earth", "mars", "2650-01-01"),
]


def ecliptic_state(target: int, et: float) -> tuple[np.ndarray, np.ndarray]:
    body, _ = spice.spkgeo(target, et, "ECLIPJ2000", 0)
    sun, _ = spice.spkgeo(10, et, "ECLIPJ2000", 0)
    relative = np.asarray(body, dtype=np.float64) - np.asarray(sun, dtype=np.float64)
    return relative[:3], relative[3:]


def semimajor_axis_km(r: np.ndarray, v: np.ndarray) -> float:
    inverse = 2.0 / float(np.linalg.norm(r)) - float(np.dot(v, v)) / SUN_GM_KM3_S2
    return 1.0 / inverse


def wrap_signed(angle: float) -> float:
    return (angle + math.pi) % (2.0 * math.pi) - math.pi


def longitude(r: np.ndarray) -> float:
    return math.atan2(float(r[1]), float(r[0]))


def golden_minimum(
    objective: Callable[[float], float], left: float, right: float
) -> tuple[float, float]:
    ratio = (math.sqrt(5.0) - 1.0) / 2.0
    c = right - ratio * (right - left)
    d = left + ratio * (right - left)
    fc = objective(c)
    fd = objective(d)
    while right - left > REFINEMENT_TOLERANCE_DAYS:
        if fc < fd:
            right, d, fd = d, c, fc
            c = right - ratio * (right - left)
            fc = objective(c)
        else:
            left, c, fc = c, d, fd
            d = left + ratio * (right - left)
            fd = objective(d)
    return (c, fc) if fc < fd else (d, fd)


def generate_case(case: tuple[str, str, str, str]) -> dict[str, Any]:
    case_id, departure_name, arrival_name, selected_date = case
    selected_et = date_et(selected_date)
    departure_target = int(BODIES[departure_name]["target"])
    arrival_target = int(BODIES[arrival_name]["target"])
    departure_r, departure_v = ecliptic_state(departure_target, selected_et)
    arrival_r, arrival_v = ecliptic_state(arrival_target, selected_et)
    departure_a = semimajor_axis_km(departure_r, departure_v)
    arrival_a = semimajor_axis_km(arrival_r, arrival_v)
    departure_n = math.sqrt(SUN_GM_KM3_S2 / departure_a**3)
    arrival_n = math.sqrt(SUN_GM_KM3_S2 / arrival_a**3)
    transfer_a = (departure_a + arrival_a) / 2.0
    transfer_seconds = math.pi * math.sqrt(transfer_a**3 / SUN_GM_KM3_S2)
    required_phase = wrap_signed(math.pi - arrival_n * transfer_seconds)
    synodic_seconds = 2.0 * math.pi / abs(departure_n - arrival_n)
    available_seconds = DE442_END_ET - selected_et
    search_seconds = min(synodic_seconds, available_seconds)
    search_days = search_seconds / SECONDS_PER_DAY

    def phase_error(days: float) -> float:
        et = selected_et + days * SECONDS_PER_DAY
        current_departure_r, _ = ecliptic_state(departure_target, et)
        current_arrival_r, _ = ecliptic_state(arrival_target, et)
        actual = wrap_signed(longitude(current_arrival_r) - longitude(current_departure_r))
        return wrap_signed(actual - required_phase)

    grid = [float(day) for day in range(int(math.floor(search_days)) + 1)]
    if not math.isclose(grid[-1], search_days, abs_tol=1e-12):
        grid.append(search_days)
    magnitudes = [abs(phase_error(day)) for day in grid]
    seeds: set[int] = {0, len(grid) - 1}
    for index in range(1, len(grid) - 1):
        if magnitudes[index] <= magnitudes[index - 1] and magnitudes[index] <= magnitudes[index + 1]:
            seeds.add(index)
    refined: list[tuple[float, float]] = []
    for index in sorted(seeds):
        left = grid[max(0, index - 1)]
        right = grid[min(len(grid) - 1, index + 1)]
        if left == right:
            refined.append((left, magnitudes[index]))
        else:
            refined.append(golden_minimum(lambda days: abs(phase_error(days)), left, right))
    best_days, residual = min(refined, key=lambda item: (item[1], item[0]))
    opportunity_et = selected_et + best_days * SECONDS_PER_DAY
    opportunity_departure_r, _ = ecliptic_state(departure_target, opportunity_et)
    opportunity_arrival_r, _ = ecliptic_state(arrival_target, opportunity_et)
    actual_phase = wrap_signed(
        longitude(opportunity_arrival_r) - longitude(opportunity_departure_r)
    )
    residual_degrees = math.degrees(residual)
    return {
        "id": case_id,
        "status": (
            "ok"
            if residual_degrees <= PHASE_MATCH_LIMIT_DEGREES
            else "no-opportunity-within-coverage"
        ),
        "departureBody": departure_name,
        "arrivalBody": arrival_name,
        "selectedDateTdb": selected_date,
        "selectedEtSeconds": selected_et,
        "departureOsculatingSemimajorAxisKm": departure_a,
        "arrivalOsculatingSemimajorAxisKm": arrival_a,
        "nominalTransferDays": transfer_seconds / SECONDS_PER_DAY,
        "requiredDeparturePhaseDegrees": math.degrees(required_phase),
        "nominalSynodicDays": synodic_seconds / SECONDS_PER_DAY,
        "searchHorizonDays": search_days,
        "searchWasCoverageClipped": available_seconds < synodic_seconds,
        "coarseEvaluationCount": len(grid),
        "refinementSeedCount": len(seeds),
        "opportunityEtSeconds": opportunity_et,
        "opportunityDateTdb": spice.timout(
            opportunity_et, "YYYY-MM-DD HR:MN:SC.###### ::TDB"
        ),
        "daysFromSelectedDate": best_days,
        "actualDeparturePhaseDegrees": math.degrees(actual_phase),
        "absolutePhaseResidualDegrees": residual_degrees,
        "departurePositionEclipJ2000Km": vector(opportunity_departure_r),
        "arrivalPositionEclipJ2000Km": vector(opportunity_arrival_r),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("kernel", type=Path)
    parser.add_argument("lsk", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    spice.furnsh(str(args.lsk))
    spice.furnsh(str(args.kernel))
    try:
        cases = [generate_case(case) for case in CASES]
    finally:
        spice.kclear()
    result = {
        "schemaVersion": 1,
        "kind": "phase-0-idealized-hohmann-opportunity-references",
        "generatedOn": "2026-08-08",
        "model": {
            "frame": "ECLIPJ2000 heliocentric geometric barycenter positions",
            "nominalRadii": "osculating semimajor axes at selected date",
            "phaseConvention": "signed prograde destination longitude minus departure longitude",
            "searchHorizon": "one nominal synodic period clipped to DE442 coverage",
            "coarseStepDays": 1,
            "refinementToleranceSeconds": 1,
            "phaseMatchLimitDegrees": PHASE_MATCH_LIMIT_DEGREES,
            "qualifier": "idealized circular, coplanar comparison",
        },
        "provenance": {
            "kernelSha256": sha256(args.kernel),
            "lskSha256": sha256(args.lsk),
            "generatorSha256": sha256(Path(__file__)),
            "packages": {
                name: importlib.metadata.version(name)
                for name in ("numpy", "spiceypy")
            },
        },
        "summary": {
            "caseCount": len(cases),
            "maximumAbsolutePhaseResidualDegrees": max(
                case["absolutePhaseResidualDegrees"] for case in cases
            ),
            "coverageClippedCaseCount": sum(
                case["searchWasCoverageClipped"] for case in cases
            ),
            "unavailableCaseCount": sum(
                case["status"] == "no-opportunity-within-coverage" for case in cases
            ),
        },
        "cases": cases,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result["summary"], indent=2))


if __name__ == "__main__":
    main()
