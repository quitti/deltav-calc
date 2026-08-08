"""Generate Phase 0 optimized-duration transfer reference fixtures."""

from __future__ import annotations

import argparse
import importlib.metadata
import json
import math
from pathlib import Path
from typing import Any

import numpy as np
import spiceypy as spice
from lamberthub import gooding1990, izzo2015

from generate_transfer_references import (
    BODIES,
    IAU_NOMINAL_SOLAR_RADIUS_KM,
    SECONDS_PER_DAY,
    SOLVER_AGREEMENT_LIMIT_KM_S,
    SUN_GM_KM3_S2,
    conic_perihelion_km,
    date_et,
    endpoint_metrics,
    minimum_arc_radius_km,
    prograde_angle_degrees,
    sha256,
    state,
    vector,
)


DE442_END_ET = 20_514_081_600.0
TIE_LIMIT_KM_S = 1e-9
REFINEMENT_TOLERANCE_DAYS = 1.0 / SECONDS_PER_DAY

SEARCH_CASES = [
    ("earth-mars-default", "earth", "mars", "2030-01-15", 720, True),
    ("earth-jupiter-default", "earth", "jupiter", "2032-09-15", 720, True),
    ("venus-pluto-default", "venus", "pluto", "2040-06-15", 720, True),
    ("pluto-venus-default", "pluto", "venus", "2040-06-15", 720, True),
    ("earth-venus-best-case", "earth", "venus", "2028-02-15", 720, False),
    ("upper-boundary-shortened", "mars", "jupiter", "2649-01-25", 720, True),
]


def nominal_hohmann_days(departure_name: str, arrival_name: str, et: float) -> float:
    r1, _ = state(int(BODIES[departure_name]["target"]), et)
    r2, _ = state(int(BODIES[arrival_name]["target"]), et)
    semimajor = (float(np.linalg.norm(r1)) + float(np.linalg.norm(r2))) / 2.0
    return math.pi * math.sqrt(semimajor**3 / SUN_GM_KM3_S2) / SECONDS_PER_DAY


def better(candidate: dict[str, Any], incumbent: dict[str, Any] | None) -> bool:
    if incumbent is None:
        return True
    difference = candidate["objectiveKmS"] - incumbent["objectiveKmS"]
    if difference < -TIE_LIMIT_KM_S:
        return True
    return abs(difference) <= TIE_LIMIT_KM_S and candidate["durationDays"] < incumbent["durationDays"]


class DurationSearch:
    def __init__(self, departure_name: str, arrival_name: str, departure_et: float, plane: bool):
        self.departure_name = departure_name
        self.arrival_name = arrival_name
        self.departure_et = departure_et
        self.plane = plane
        self.departure = BODIES[departure_name]
        self.arrival = BODIES[arrival_name]
        self.r1, self.body_v1 = state(int(self.departure["target"]), departure_et)
        self.cache: dict[float, dict[str, Any] | None] = {}
        self.invalid_count = 0

    def evaluate(self, duration_days: float) -> dict[str, Any] | None:
        key = round(float(duration_days), 12)
        if key in self.cache:
            return self.cache[key]
        arrival_et = self.departure_et + duration_days * SECONDS_PER_DAY
        try:
            r2, body_v2 = state(int(self.arrival["target"]), arrival_et)
            v1, v2 = gooding1990(
                SUN_GM_KM3_S2,
                self.r1,
                r2,
                duration_days * SECONDS_PER_DAY,
                M=0,
                prograde=True,
            )
            departure_metrics = endpoint_metrics(
                self.r1, self.body_v1, v1, float(self.departure["gm"])
            )
            arrival_metrics = endpoint_metrics(r2, body_v2, v2, float(self.arrival["gm"]))
            perihelion = conic_perihelion_km(self.r1, v1)
            minimum_radius = perihelion
            if perihelion <= IAU_NOMINAL_SOLAR_RADIUS_KM:
                minimum_radius = minimum_arc_radius_km(
                    self.r1, v1, self.departure_et, arrival_et
                )
            if minimum_radius <= IAU_NOMINAL_SOLAR_RADIUS_KM:
                raise ValueError("solar-clearance")
            total_key = "fullBurnKmS" if self.plane else "bestCaseBurnKmS"
            value = {
                "durationDays": float(duration_days),
                "objectiveKmS": departure_metrics[total_key] + arrival_metrics[total_key],
                "r2": r2,
                "bodyV2": body_v2,
                "v1": v1,
                "v2": v2,
                "departure": departure_metrics,
                "arrival": arrival_metrics,
                "minimumTransferArcRadiusKm": minimum_radius,
            }
        except Exception:
            value = None
            self.invalid_count += 1
        self.cache[key] = value
        return value

    def search(self, horizon_days: float) -> dict[str, Any]:
        whole_days = int(math.floor(horizon_days))
        grid = [float(day) for day in range(1, whole_days + 1)]
        if not math.isclose(horizon_days, whole_days, abs_tol=1e-12):
            grid.append(float(horizon_days))
        coarse = [self.evaluate(day) for day in grid]
        seed_indexes: set[int] = set()
        if coarse and coarse[0] is not None:
            seed_indexes.add(0)
        if len(coarse) > 1 and coarse[-1] is not None:
            seed_indexes.add(len(coarse) - 1)
        for index in range(1, len(coarse) - 1):
            current = coarse[index]
            if current is None:
                continue
            left = coarse[index - 1]
            right = coarse[index + 1]
            if (left is None or current["objectiveKmS"] <= left["objectiveKmS"]) and (
                right is None or current["objectiveKmS"] <= right["objectiveKmS"]
            ):
                seed_indexes.add(index)

        candidates = [item for item in coarse if item is not None]
        for index in sorted(seed_indexes):
            left = grid[max(0, index - 1)]
            right = grid[min(len(grid) - 1, index + 1)]
            if left == right:
                continue
            ratio = (math.sqrt(5.0) - 1.0) / 2.0
            c = right - ratio * (right - left)
            d = left + ratio * (right - left)
            fc = self.evaluate(c)
            fd = self.evaluate(d)
            while right - left > REFINEMENT_TOLERANCE_DAYS:
                c_value = math.inf if fc is None else fc["objectiveKmS"]
                d_value = math.inf if fd is None else fd["objectiveKmS"]
                if c_value < d_value:
                    right, d, fd = d, c, fc
                    c = right - ratio * (right - left)
                    fc = self.evaluate(c)
                else:
                    left, c, fc = c, d, fd
                    d = left + ratio * (right - left)
                    fd = self.evaluate(d)
            if fc is not None:
                candidates.append(fc)
            if fd is not None:
                candidates.append(fd)

        winner: dict[str, Any] | None = None
        for candidate in candidates:
            if better(candidate, winner):
                winner = candidate
        if winner is None:
            return {
                "status": "no-valid-transfer",
                "horizonDays": horizon_days,
                "coarseEvaluationCount": len(grid),
                "refinementSeedCount": len(seed_indexes),
                "invalidEvaluationCount": self.invalid_count,
            }
        return self.finalize(winner, horizon_days, len(grid), len(seed_indexes))

    def finalize(
        self, winner: dict[str, Any], horizon_days: float, coarse_count: int, seed_count: int
    ) -> dict[str, Any]:
        izzo_v1, izzo_v2 = izzo2015(
            SUN_GM_KM3_S2,
            self.r1,
            winner["r2"],
            winner["durationDays"] * SECONDS_PER_DAY,
            M=0,
            prograde=True,
        )
        disagreements = {
            "departure": float(np.linalg.norm(winner["v1"] - izzo_v1)),
            "arrival": float(np.linalg.norm(winner["v2"] - izzo_v2)),
        }
        if max(disagreements.values()) > SOLVER_AGREEMENT_LIMIT_KM_S:
            raise RuntimeError("independent Lambert solvers disagree at search winner")
        arrival_et = self.departure_et + winner["durationDays"] * SECONDS_PER_DAY
        angle = prograde_angle_degrees(self.r1, winner["r2"])
        minimum_arc_radius = minimum_arc_radius_km(
            self.r1, winner["v1"], self.departure_et, arrival_et
        )
        return {
            "status": "ok",
            "horizonDays": horizon_days,
            "coarseEvaluationCount": coarse_count,
            "refinementSeedCount": seed_count,
            "invalidEvaluationCount": self.invalid_count,
            "durationDays": winner["durationDays"],
            "arrivalEtSeconds": arrival_et,
            "arrivalDateTdb": spice.timout(arrival_et, "YYYY-MM-DD HR:MN:SC.###### ::TDB"),
            "objectiveKmS": winner["objectiveKmS"],
            "transferAngleDegrees": angle,
            "transferAngleClass": "short" if angle <= 180.0 else "long",
            "departureTransferVelocityKmS": vector(winner["v1"]),
            "arrivalTransferVelocityKmS": vector(winner["v2"]),
            "departure": winner["departure"],
            "arrival": winner["arrival"],
            "minimumTransferArcRadiusKm": minimum_arc_radius,
            "independentSolverAgreementKmS": disagreements,
        }


def generate_case(case: tuple[str, str, str, str, int, bool]) -> dict[str, Any]:
    case_id, departure, arrival, date, configured_days, plane = case
    departure_et = date_et(date)
    available_days = max(0.0, (DE442_END_ET - departure_et) / SECONDS_PER_DAY)
    hohmann_days = nominal_hohmann_days(departure, arrival, departure_et)
    primary_horizon = min(float(configured_days), available_days)
    low_horizon = min(max(float(configured_days), 2.0 * hohmann_days), available_days)
    search = DurationSearch(departure, arrival, departure_et, plane)
    primary = search.search(primary_horizon)
    low = search.search(low_horizon)
    return {
        "id": case_id,
        "departureBody": departure,
        "arrivalBody": arrival,
        "departureDateTdb": date,
        "departureEtSeconds": departure_et,
        "configuredMaximumDays": configured_days,
        "planeChangeInclusive": plane,
        "availableArrivalCoverageDays": available_days,
        "nominalHohmannDays": hohmann_days,
        "primary": primary,
        "lowDeltaV": low,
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
        cases = [generate_case(case) for case in SEARCH_CASES]
    finally:
        spice.kclear()
    maximum_disagreement = max(
        value
        for case in cases
        for search_name in ("primary", "lowDeltaV")
        for value in case[search_name].get("independentSolverAgreementKmS", {}).values()
    )
    result = {
        "schemaVersion": 1,
        "kind": "phase-0-duration-search-references",
        "generatedOn": "2026-08-08",
        "model": {
            "coarseStepDays": 1,
            "refinementToleranceSeconds": 1,
            "tieLimitKmS": TIE_LIMIT_KM_S,
            "minimumDurationDays": 1,
            "primarySolver": "LambertHub Gooding 1990",
            "crossCheckSolver": "LambertHub Izzo 2015",
        },
        "provenance": {
            "kernelSha256": sha256(args.kernel),
            "lskSha256": sha256(args.lsk),
            "generatorSha256": sha256(Path(__file__)),
            "fixedGeneratorSha256": sha256(Path(__file__).with_name("generate_transfer_references.py")),
            "packages": {
                name: importlib.metadata.version(name)
                for name in ("lamberthub", "numpy", "spiceypy")
            },
        },
        "summary": {
            "caseCount": len(cases),
            "maximumSolverDisagreementKmS": maximum_disagreement,
            "coverageShortenedCaseCount": sum(
                case["primary"]["horizonDays"] < case["configuredMaximumDays"] for case in cases
            ),
        },
        "cases": cases,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result["summary"], indent=2))


if __name__ == "__main__":
    main()
