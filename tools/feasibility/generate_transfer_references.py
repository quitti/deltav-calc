"""Generate independent Phase 0 fixed-transfer reference fixtures.

This feasibility tool intentionally uses direct DE442 SPICE states and two
Lambert implementations from LambertHub. It is not production calculator code.
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.metadata
import json
import math
from pathlib import Path
from typing import Any

import numpy as np
import spiceypy as spice
from lamberthub import gooding1990, izzo2015


SECONDS_PER_DAY = 86_400.0
SUN_GM_KM3_S2 = 132_712_440_041.253311
REFERENCE_ORBIT_RADIUS_KM = 100_000.0
IAU_NOMINAL_SOLAR_RADIUS_KM = 695_700.0
SOLVER_AGREEMENT_LIMIT_KM_S = 1e-9

BODIES: dict[str, dict[str, float | int]] = {
    "mercury": {"target": 1, "gm": 22_031.868551},
    "venus": {"target": 2, "gm": 324_858.592000},
    "earth": {"target": 3, "gm": 403_503.235648},
    "mars": {"target": 4, "gm": 42_828.375816},
    "jupiter": {"target": 5, "gm": 126_712_764.100000},
    "saturn": {"target": 6, "gm": 37_940_584.841800},
    "uranus": {"target": 7, "gm": 5_794_556.400000},
    "neptune": {"target": 8, "gm": 6_836_527.100580},
    "pluto": {"target": 9, "gm": 975.500000},
}

# Fixed epochs are deliberately diverse, not hand-picked minima. Later Task 3
# fixtures add the primary, low-delta-v, and 365-day departure searches.
CASES = [
    ("earth-mars-contemporary", "earth", "mars", "2030-01-15", 250),
    ("mars-earth-contemporary", "mars", "earth", "2031-05-15", 260),
    ("earth-venus-inward", "earth", "venus", "2028-02-15", 160),
    ("venus-earth-outward", "venus", "earth", "2029-07-15", 180),
    ("mercury-venus", "mercury", "venus", "2032-03-15", 120),
    ("venus-mercury", "venus", "mercury", "2033-09-15", 110),
    ("mercury-mars", "mercury", "mars", "2040-01-15", 300),
    ("mars-mercury", "mars", "mercury", "2041-06-15", 280),
    ("earth-jupiter", "earth", "jupiter", "2030-10-15", 600),
    ("jupiter-earth", "jupiter", "earth", "2034-04-15", 650),
    ("mars-jupiter", "mars", "jupiter", "2036-01-15", 620),
    ("jupiter-mars", "jupiter", "mars", "2038-08-15", 680),
    ("jupiter-saturn-720", "jupiter", "saturn", "2045-01-15", 720),
    ("saturn-jupiter-720", "saturn", "jupiter", "2050-01-15", 720),
    ("saturn-uranus-720", "saturn", "uranus", "2060-01-15", 720),
    ("uranus-saturn-720", "uranus", "saturn", "2070-01-15", 720),
    ("uranus-neptune-720", "uranus", "neptune", "2080-01-15", 720),
    ("neptune-uranus-720", "neptune", "uranus", "2090-01-15", 720),
    ("neptune-pluto-720", "neptune", "pluto", "2100-01-15", 720),
    ("pluto-neptune-720", "pluto", "neptune", "2110-01-15", 720),
    ("earth-pluto-fast", "earth", "pluto", "2035-01-15", 720),
    ("pluto-earth-fast", "pluto", "earth", "2045-01-15", 720),
    ("venus-jupiter", "venus", "jupiter", "2055-05-15", 700),
    ("saturn-pluto", "saturn", "pluto", "2120-07-15", 720),
    ("leap-day-earth-mars", "earth", "mars", "2000-02-29", 300),
    ("leap-century-venus-earth", "venus", "earth", "2400-02-29", 190),
    ("lower-coverage-boundary", "mercury", "pluto", "1549-12-31", 720),
    ("lower-era-reverse", "pluto", "venus", "1551-12-31", 720),
    ("upper-era-outward", "earth", "neptune", "2648-01-25", 720),
    ("upper-arrival-boundary", "mars", "jupiter", "2649-01-25", 365),
]


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def vector(values: np.ndarray) -> list[float]:
    return [float(value) for value in values]


def state(target: int, et: float) -> tuple[np.ndarray, np.ndarray]:
    body, _ = spice.spkgeo(target, et, "J2000", 0)
    sun, _ = spice.spkgeo(10, et, "J2000", 0)
    relative = np.asarray(body, dtype=np.float64) - np.asarray(sun, dtype=np.float64)
    return relative[:3], relative[3:]


def date_et(date: str) -> float:
    # The LSK parser is used only to turn this explicit TDB calendar label into ET.
    return float(spice.str2et(f"{date} 00:00:00 TDB"))


def burn(v_infinity_km_s: float, gm: float) -> float:
    circular = math.sqrt(gm / REFERENCE_ORBIT_RADIUS_KM)
    periapsis = math.sqrt(v_infinity_km_s**2 + 2.0 * gm / REFERENCE_ORBIT_RADIUS_KM)
    return periapsis - circular


def endpoint_metrics(
    r: np.ndarray,
    body_v: np.ndarray,
    transfer_v: np.ndarray,
    gm: float,
) -> dict[str, Any]:
    v_inf = transfer_v - body_v
    normal = np.cross(r, body_v)
    normal /= np.linalg.norm(normal)
    normal_component = float(np.dot(v_inf, normal))
    best_vector = v_inf - normal_component * normal
    full_speed = float(np.linalg.norm(v_inf))
    best_speed = float(np.linalg.norm(best_vector))
    full_burn = burn(full_speed, gm)
    best_burn = burn(best_speed, gm)
    return {
        "vInfinityVectorKmS": vector(v_inf),
        "vInfinityFullKmS": full_speed,
        "vInfinityBestCaseKmS": best_speed,
        "normalComponentKmS": normal_component,
        "fullBurnKmS": full_burn,
        "bestCaseBurnKmS": best_burn,
        "planeContributionKmS": full_burn - best_burn,
    }


def prograde_angle_degrees(r1: np.ndarray, r2: np.ndarray) -> float:
    cosine = float(np.dot(r1, r2) / (np.linalg.norm(r1) * np.linalg.norm(r2)))
    base = math.acos(max(-1.0, min(1.0, cosine)))
    if np.cross(r1, r2)[2] < 0.0:
        base = 2.0 * math.pi - base
    return math.degrees(base)


def conic_perihelion_km(r: np.ndarray, v: np.ndarray) -> float:
    radius = float(np.linalg.norm(r))
    h = np.cross(r, v)
    eccentricity = np.cross(v, h) / SUN_GM_KM3_S2 - r / radius
    semilatus_rectum = float(np.dot(h, h) / SUN_GM_KM3_S2)
    return semilatus_rectum / (1.0 + float(np.linalg.norm(eccentricity)))


def minimum_arc_radius_km(
    r: np.ndarray, v: np.ndarray, departure_et: float, arrival_et: float
) -> float:
    """Find minimum radius on the flown arc, not elsewhere on its conic."""
    elements = spice.oscelt(np.concatenate((r, v)), departure_et, SUN_GM_KM3_S2)

    def radius(epoch: float) -> float:
        return float(np.linalg.norm(spice.conics(elements, epoch)[:3]))

    epochs = np.linspace(departure_et, arrival_et, 1025)
    radii = np.asarray([radius(float(epoch)) for epoch in epochs])
    index = int(np.argmin(radii))
    if index in (0, len(epochs) - 1):
        return float(radii[index])

    # Golden-section refinement is deterministic and avoids making SciPy part
    # of the fixture generator's scientific dependency surface.
    left = float(epochs[index - 1])
    right = float(epochs[index + 1])
    ratio = (math.sqrt(5.0) - 1.0) / 2.0
    c = right - ratio * (right - left)
    d = left + ratio * (right - left)
    fc = radius(c)
    fd = radius(d)
    while right - left > 0.001:  # one millisecond of ephemeris time
        if fc < fd:
            right, d, fd = d, c, fc
            c = right - ratio * (right - left)
            fc = radius(c)
        else:
            left, c, fc = c, d, fd
            d = left + ratio * (right - left)
            fd = radius(d)
    return min(fc, fd)


def solve_case(case: tuple[str, str, str, str, int]) -> dict[str, Any]:
    case_id, departure_name, arrival_name, departure_date, duration_days = case
    departure_et = date_et(departure_date)
    arrival_et = departure_et + duration_days * SECONDS_PER_DAY
    departure = BODIES[departure_name]
    arrival = BODIES[arrival_name]
    r1, body_v1 = state(int(departure["target"]), departure_et)
    r2, body_v2 = state(int(arrival["target"]), arrival_et)
    time_of_flight = duration_days * SECONDS_PER_DAY

    gooding_v1, gooding_v2 = gooding1990(
        SUN_GM_KM3_S2, r1, r2, time_of_flight, M=0, prograde=True
    )
    izzo_v1, izzo_v2 = izzo2015(
        SUN_GM_KM3_S2, r1, r2, time_of_flight, M=0, prograde=True
    )
    departure_disagreement = float(np.linalg.norm(gooding_v1 - izzo_v1))
    arrival_disagreement = float(np.linalg.norm(gooding_v2 - izzo_v2))
    if max(departure_disagreement, arrival_disagreement) > SOLVER_AGREEMENT_LIMIT_KM_S:
        raise RuntimeError(f"{case_id}: independent Lambert solvers disagree")

    departure_metrics = endpoint_metrics(
        r1, body_v1, gooding_v1, float(departure["gm"])
    )
    arrival_metrics = endpoint_metrics(r2, body_v2, gooding_v2, float(arrival["gm"]))
    angle = prograde_angle_degrees(r1, r2)
    perihelion = conic_perihelion_km(r1, gooding_v1)
    minimum_arc_radius = minimum_arc_radius_km(
        r1, gooding_v1, departure_et, arrival_et
    )
    best_total = departure_metrics["bestCaseBurnKmS"] + arrival_metrics["bestCaseBurnKmS"]
    full_total = departure_metrics["fullBurnKmS"] + arrival_metrics["fullBurnKmS"]

    return {
        "id": case_id,
        "departureBody": departure_name,
        "arrivalBody": arrival_name,
        "departureDateTdb": departure_date,
        "departureEtSeconds": departure_et,
        "arrivalEtSeconds": arrival_et,
        "durationDays": duration_days,
        "transferAngleDegrees": angle,
        "transferAngleClass": "short" if angle <= 180.0 else "long",
        "departureState": {"positionKm": vector(r1), "velocityKmS": vector(body_v1)},
        "arrivalState": {"positionKm": vector(r2), "velocityKmS": vector(body_v2)},
        "transferVelocity": {
            "departureKmS": vector(gooding_v1),
            "arrivalKmS": vector(gooding_v2),
        },
        "independentSolverAgreementKmS": {
            "departure": departure_disagreement,
            "arrival": arrival_disagreement,
        },
        "departure": departure_metrics,
        "arrival": arrival_metrics,
        "totalsKmS": {
            "bestCaseAlignment": best_total,
            "planeChangeInclusive": full_total,
            "planeContribution": full_total - best_total,
        },
        "osculatingPerihelionKm": perihelion,
        "minimumTransferArcRadiusKm": minimum_arc_radius,
        "clearsNominalSolarRadius": minimum_arc_radius > IAU_NOMINAL_SOLAR_RADIUS_KM,
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("kernel", type=Path)
    parser.add_argument("lsk", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    for path in (args.kernel, args.lsk):
        if not path.is_file():
            parser.error(f"not a file: {path}")

    spice.furnsh(str(args.lsk))
    spice.furnsh(str(args.kernel))
    try:
        cases = [solve_case(case) for case in CASES]
    finally:
        spice.kclear()

    output = {
        "schemaVersion": 1,
        "kind": "phase-0-fixed-transfer-references",
        "generatedOn": "2026-08-08",
        "model": {
            "ephemeris": "DE442 direct SPICE states",
            "frame": "J2000 heliocentric geometric barycenter states",
            "timeConvention": "00:00 TDB, proleptic Gregorian calendar",
            "lambert": "zero-revolution prograde",
            "primarySolver": "LambertHub Gooding 1990",
            "crossCheckSolver": "LambertHub Izzo 2015",
            "sunGmKm3S2": SUN_GM_KM3_S2,
            "referenceOrbitRadiusKm": REFERENCE_ORBIT_RADIUS_KM,
            "solarClearanceThresholdKm": IAU_NOMINAL_SOLAR_RADIUS_KM,
            "solarClearanceSource": "IAU 2015 Resolution B3 nominal solar radius",
            "solarClearanceRule": "minimum radius along flown transfer arc must exceed threshold",
            "solverAgreementLimitKmS": SOLVER_AGREEMENT_LIMIT_KM_S,
        },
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
            "shortAngleCount": sum(case["transferAngleClass"] == "short" for case in cases),
            "longAngleCount": sum(case["transferAngleClass"] == "long" for case in cases),
            "solarClearanceFailures": sum(not case["clearsNominalSolarRadius"] for case in cases),
            "maximumSolverDisagreementKmS": max(
                max(case["independentSolverAgreementKmS"].values()) for case in cases
            ),
        },
        "cases": cases,
    }
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(output, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(output["summary"], indent=2))


if __name__ == "__main__":
    main()
