"""Generate exactly-365-date Phase 0 best-day reference fixtures."""

from __future__ import annotations

import argparse
import importlib.metadata
import json
from pathlib import Path
from typing import Any

import spiceypy as spice

from generate_search_references import (
    DE442_END_ET,
    TIE_LIMIT_KM_S,
    DurationSearch,
)
from generate_transfer_references import SECONDS_PER_DAY, date_et, sha256


BEST_DAY_CASES = [
    ("earth-mars-default-365", "earth", "mars", "2030-01-15", 720, True),
    ("upper-boundary-365", "mars", "jupiter", "2649-01-25", 720, True),
]


class CompactDurationSearch(DurationSearch):
    """Keep per-date references compact; fully finalize only the winning date."""

    def finalize(
        self, winner: dict[str, Any], horizon_days: float, coarse_count: int, seed_count: int
    ) -> dict[str, Any]:
        return {
            "status": "ok",
            "horizonDays": horizon_days,
            "coarseEvaluationCount": coarse_count,
            "refinementSeedCount": seed_count,
            "invalidEvaluationCount": self.invalid_count,
            "durationDays": winner["durationDays"],
            "objectiveKmS": winner["objectiveKmS"],
        }


def better_date(candidate: dict[str, Any], incumbent: dict[str, Any] | None) -> bool:
    if incumbent is None:
        return True
    difference = candidate["result"]["objectiveKmS"] - incumbent["result"]["objectiveKmS"]
    if difference < -TIE_LIMIT_KM_S:
        return True
    if abs(difference) > TIE_LIMIT_KM_S:
        return False
    duration_difference = (
        candidate["result"]["durationDays"] - incumbent["result"]["durationDays"]
    )
    if duration_difference < -1.0 / SECONDS_PER_DAY:
        return True
    # Equal delta-v and duration retain the earlier candidate because dates are
    # evaluated chronologically.
    return False


def generate_case(case: tuple[str, str, str, str, int, bool]) -> dict[str, Any]:
    case_id, departure, arrival, start_date, configured_days, plane = case
    start_et = date_et(start_date)
    candidates: list[dict[str, Any]] = []
    winner: dict[str, Any] | None = None
    for offset in range(365):
        departure_et = start_et + offset * SECONDS_PER_DAY
        available_days = max(0.0, (DE442_END_ET - departure_et) / SECONDS_PER_DAY)
        horizon = min(float(configured_days), available_days)
        if horizon < 1.0:
            result: dict[str, Any] = {
                "status": "no-valid-transfer",
                "horizonDays": horizon,
                "reason": "less-than-one-day-of-arrival-coverage",
            }
        else:
            result = CompactDurationSearch(
                departure, arrival, departure_et, plane
            ).search(horizon)
        candidate = {
            "offsetDays": offset,
            "departureEtSeconds": departure_et,
            "departureDateTdb": spice.timout(
                departure_et, "YYYY-MM-DD HR:MN:SC.###### ::TDB"
            ),
            "result": result,
        }
        candidates.append(candidate)
        if result["status"] == "ok" and better_date(candidate, winner):
            winner = candidate

    if winner is None:
        finalized: dict[str, Any] = {"status": "no-valid-transfer"}
    else:
        winner_et = float(winner["departureEtSeconds"])
        winner_horizon = float(winner["result"]["horizonDays"])
        finalized = DurationSearch(departure, arrival, winner_et, plane).search(
            winner_horizon
        )
        finalized["departureEtSeconds"] = winner_et
        finalized["departureDateTdb"] = winner["departureDateTdb"]
        finalized["offsetDays"] = winner["offsetDays"]

    return {
        "id": case_id,
        "departureBody": departure,
        "arrivalBody": arrival,
        "startDateTdb": start_date,
        "candidateDateCount": len(candidates),
        "configuredMaximumDays": configured_days,
        "planeChangeInclusive": plane,
        "winner": finalized,
        "candidates": candidates,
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
        cases = [generate_case(case) for case in BEST_DAY_CASES]
    finally:
        spice.kclear()
    result = {
        "schemaVersion": 1,
        "kind": "phase-0-best-day-search-references",
        "generatedOn": "2026-08-08",
        "model": {
            "candidateDateCount": 365,
            "candidateDateRange": "selected date plus following 364 TDB calendar dates",
            "durationSearch": "one-day coarse scan with one-second bounded refinement",
            "tieLimitKmS": TIE_LIMIT_KM_S,
            "tieOrder": ["lower delta-v", "shorter duration", "earlier departure"],
        },
        "provenance": {
            "kernelSha256": sha256(args.kernel),
            "lskSha256": sha256(args.lsk),
            "generatorSha256": sha256(Path(__file__)),
            "durationGeneratorSha256": sha256(
                Path(__file__).with_name("generate_search_references.py")
            ),
            "fixedGeneratorSha256": sha256(
                Path(__file__).with_name("generate_transfer_references.py")
            ),
            "packages": {
                name: importlib.metadata.version(name)
                for name in ("lamberthub", "numpy", "spiceypy")
            },
        },
        "summary": {
            "caseCount": len(cases),
            "candidateDateCountPerCase": 365,
            "allCasesHaveWinner": all(case["winner"]["status"] == "ok" for case in cases),
            "maximumSolverDisagreementKmS": max(
                value
                for case in cases
                for value in case["winner"]["independentSolverAgreementKmS"].values()
            ),
        },
        "cases": cases,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result["summary"], indent=2))
    for case in cases:
        print(
            case["id"],
            case["winner"]["departureDateTdb"],
            case["winner"]["durationDays"],
            case["winner"]["objectiveKmS"],
        )


if __name__ == "__main__":
    main()
