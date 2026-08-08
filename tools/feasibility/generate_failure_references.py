"""Generate typed no-valid-transfer Phase 0 reference fixtures."""

from __future__ import annotations

import argparse
import importlib.metadata
import json
from pathlib import Path

import numpy as np
import spiceypy as spice
from lamberthub import gooding1990, izzo2015

from generate_search_references import DE442_END_ET
from generate_transfer_references import (
    BODIES,
    IAU_NOMINAL_SOLAR_RADIUS_KM,
    SECONDS_PER_DAY,
    SOLVER_AGREEMENT_LIMIT_KM_S,
    SUN_GM_KM3_S2,
    date_et,
    minimum_arc_radius_km,
    sha256,
    state,
    vector,
)


def solar_intersection_case() -> dict[str, object]:
    departure_date = "2079-01-15"
    departure_et = date_et(departure_date)
    arrival_et = departure_et + SECONDS_PER_DAY
    r1, _ = state(int(BODIES["saturn"]["target"]), departure_et)
    r2, _ = state(int(BODIES["earth"]["target"]), arrival_et)
    gooding_v1, gooding_v2 = gooding1990(
        SUN_GM_KM3_S2, r1, r2, SECONDS_PER_DAY, M=0, prograde=True
    )
    izzo_v1, izzo_v2 = izzo2015(
        SUN_GM_KM3_S2, r1, r2, SECONDS_PER_DAY, M=0, prograde=True
    )
    disagreements = {
        "departure": float(np.linalg.norm(gooding_v1 - izzo_v1)),
        "arrival": float(np.linalg.norm(gooding_v2 - izzo_v2)),
    }
    if max(disagreements.values()) > SOLVER_AGREEMENT_LIMIT_KM_S:
        raise RuntimeError("independent Lambert solvers disagree")
    minimum_radius = minimum_arc_radius_km(r1, gooding_v1, departure_et, arrival_et)
    if minimum_radius > IAU_NOMINAL_SOLAR_RADIUS_KM:
        raise RuntimeError("selected failure case unexpectedly clears the Sun")
    return {
        "id": "all-candidates-fail-solar-clearance",
        "status": "no-valid-transfer",
        "reason": "solar-intersection",
        "departureBody": "saturn",
        "arrivalBody": "earth",
        "departureDateTdb": departure_date,
        "configuredMaximumDays": 1,
        "candidateDurationDays": [1],
        "rejectedCandidate": {
            "minimumTransferArcRadiusKm": minimum_radius,
            "solarClearanceThresholdKm": IAU_NOMINAL_SOLAR_RADIUS_KM,
            "departureTransferVelocityKmS": vector(gooding_v1),
            "arrivalTransferVelocityKmS": vector(gooding_v2),
            "independentSolverAgreementKmS": disagreements,
        },
    }


def coverage_exhausted_case() -> dict[str, object]:
    departure_date = "2650-01-25"
    departure_et = date_et(departure_date)
    available_days = (DE442_END_ET - departure_et) / SECONDS_PER_DAY
    if abs(available_days) > 1e-12:
        raise RuntimeError("upper-boundary reference no longer has zero arrival coverage")
    return {
        "id": "arrival-coverage-exhausted",
        "status": "no-valid-transfer",
        "reason": "arrival-coverage-exhausted",
        "departureBody": "earth",
        "arrivalBody": "mars",
        "departureDateTdb": departure_date,
        "departureEtSeconds": departure_et,
        "configuredMaximumDays": 720,
        "effectiveMaximumDays": available_days,
        "minimumSupportedDurationDays": 1,
        "candidateDurationDays": [],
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
        cases = [solar_intersection_case(), coverage_exhausted_case()]
    finally:
        spice.kclear()
    result = {
        "schemaVersion": 1,
        "kind": "phase-0-no-valid-transfer-references",
        "generatedOn": "2026-08-08",
        "provenance": {
            "kernelSha256": sha256(args.kernel),
            "lskSha256": sha256(args.lsk),
            "generatorSha256": sha256(Path(__file__)),
            "packages": {
                name: importlib.metadata.version(name)
                for name in ("lamberthub", "numpy", "spiceypy")
            },
        },
        "summary": {
            "caseCount": len(cases),
            "reasons": [case["reason"] for case in cases],
        },
        "cases": cases,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result["summary"], indent=2))


if __name__ == "__main__":
    main()
