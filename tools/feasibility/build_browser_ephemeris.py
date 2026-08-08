"""Build and validate a compact heliocentric DE442 browser-data candidate.

This is a Phase 0 feasibility tool, not the production data pipeline.

Usage:
    python build_browser_ephemeris.py de442.bsp output-directory

Requirements: NumPy and SpiceyPy 7.0.0.
"""

from __future__ import annotations

import hashlib
import json
import math
import random
import struct
import sys
import time
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import spiceypy as spice
from numpy.polynomial import chebyshev


START_ET = -14200747200.0
END_ET = 20514081600.0
SECONDS_PER_DAY = 86400.0
EXPECTED_SOURCE_SHA256 = "8d5001fab315eeff222cc51f7cf7ffcdb43fb38fb9ac73ff09e09a5b361fd388"
MAGIC = b"DVEPH001"


@dataclass(frozen=True)
class BodyConfig:
    target: int
    name: str
    segment_days: int
    degree: int


BODY_CONFIGS = (
    BodyConfig(1, "mercury", 16, 14),
    BodyConfig(2, "venus", 64, 12),
    BodyConfig(3, "earth", 32, 12),
    BodyConfig(4, "mars", 64, 12),
    BodyConfig(5, "jupiter", 128, 12),
    BodyConfig(6, "saturn", 256, 12),
    BodyConfig(7, "uranus", 1024, 12),
    BodyConfig(8, "neptune", 1024, 12),
    BodyConfig(9, "pluto", 1024, 12),
    BodyConfig(10, "sun", 64, 12),
)


def sha256(path: Path) -> str:
    hasher = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            hasher.update(block)
    return hasher.hexdigest()


def geometric_state(target: int, epoch: float) -> np.ndarray:
    state, _light_time = spice.spkgeo(target, epoch, "J2000", 0)
    return np.asarray(state, dtype=np.float64)


def evaluate(coefficients: np.ndarray, x: float, half_span: float) -> np.ndarray:
    position = np.empty(3, dtype=np.float64)
    velocity = np.empty(3, dtype=np.float64)
    for axis in range(3):
        axis_coefficients = coefficients[axis]
        position[axis] = chebyshev.chebval(x, axis_coefficients)
        derivative = chebyshev.chebder(axis_coefficients)
        velocity[axis] = chebyshev.chebval(x, derivative) / half_span
    return np.concatenate((position, velocity))


def build_body(config: BodyConfig, validation_points: int, seed: int) -> tuple[np.ndarray, dict[str, object]]:
    total_span = END_ET - START_ET
    requested_span = config.segment_days * SECONDS_PER_DAY
    segment_count = math.ceil(total_span / requested_span)
    segment_span = total_span / segment_count
    half_span = segment_span / 2.0
    coefficient_count = config.degree + 1
    node_x = np.cos(np.pi * (np.arange(coefficient_count) + 0.5) / coefficient_count)
    coefficients = np.empty((segment_count, 3, coefficient_count), dtype="<f8")

    generation_started = time.perf_counter()
    for segment_index in range(segment_count):
        start = START_ET + segment_index * segment_span
        midpoint = start + half_span
        samples = np.empty((coefficient_count, 3), dtype=np.float64)
        for node_index, x in enumerate(node_x):
            samples[node_index] = geometric_state(config.target, midpoint + half_span * x)[:3]
        for axis in range(3):
            coefficients[segment_index, axis] = chebyshev.chebfit(
                node_x, samples[:, axis], config.degree
            )

    # Preserve the dominant constant, linear, and quadratic coefficients as
    # float64. Quantize smaller terms to the exact float32 representation used
    # by the candidate file before validating any errors.
    coefficients[:, :, 3:] = coefficients[:, :, 3:].astype(np.float32).astype(np.float64)

    generation_seconds = time.perf_counter() - generation_started
    rng = random.Random(seed + config.target)
    max_position_error_km = 0.0
    max_velocity_error_km_s = 0.0
    worst_position_epoch = START_ET
    worst_velocity_epoch = START_ET
    validation_count = 0
    validation_started = time.perf_counter()

    for segment_index in range(segment_count):
        start = START_ET + segment_index * segment_span
        midpoint = start + half_span
        test_x = [-1.0, 1.0] if segment_index in (0, segment_count - 1) else []
        test_x.extend(rng.uniform(-1.0, 1.0) for _ in range(validation_points))
        for x in test_x:
            epoch = min(END_ET, max(START_ET, midpoint + half_span * x))
            reference = geometric_state(config.target, epoch)
            candidate = evaluate(coefficients[segment_index], x, half_span)
            position_error = float(np.linalg.norm(candidate[:3] - reference[:3]))
            velocity_error = float(np.linalg.norm(candidate[3:] - reference[3:]))
            validation_count += 1
            if position_error > max_position_error_km:
                max_position_error_km = position_error
                worst_position_epoch = epoch
            if velocity_error > max_velocity_error_km_s:
                max_velocity_error_km_s = velocity_error
                worst_velocity_epoch = epoch

    validation_seconds = time.perf_counter() - validation_started
    report = {
        "target": config.target,
        "name": config.name,
        "degree": config.degree,
        "requestedSegmentDays": config.segment_days,
        "actualSegmentDays": segment_span / SECONDS_PER_DAY,
        "segmentCount": segment_count,
        "coefficientCount": int(coefficients.size),
        "coefficientBytes": int(
            segment_count
            * 3
            * (3 * np.dtype("<f8").itemsize + (config.degree - 2) * np.dtype("<f4").itemsize)
        ),
        "generationSeconds": generation_seconds,
        "validationPoints": validation_count,
        "validationSeconds": validation_seconds,
        "maxPositionErrorKm": max_position_error_km,
        "maxVelocityErrorKmPerSecond": max_velocity_error_km_s,
        "worstPositionEpochEt": worst_position_epoch,
        "worstVelocityEpochEt": worst_velocity_epoch,
    }
    return coefficients, report


def evaluate_body(config: BodyConfig, coefficients: np.ndarray, epoch: float) -> np.ndarray:
    segment_count = coefficients.shape[0]
    segment_span = (END_ET - START_ET) / segment_count
    relative = min(END_ET - START_ET, max(0.0, epoch - START_ET))
    segment_index = min(segment_count - 1, int(relative / segment_span))
    segment_start = START_ET + segment_index * segment_span
    half_span = segment_span / 2.0
    midpoint = segment_start + half_span
    x = (epoch - midpoint) / half_span
    return evaluate(coefficients[segment_index], x, half_span)


def validate_heliocentric(
    bodies: list[tuple[BodyConfig, np.ndarray]], samples_per_body: int, seed: int
) -> dict[str, object]:
    by_target = {config.target: (config, coefficients) for config, coefficients in bodies}
    sun_config, sun_coefficients = by_target[10]
    rng = random.Random(seed)
    body_reports: list[dict[str, object]] = []
    for target in range(1, 10):
        config, coefficients = by_target[target]
        epochs = [START_ET, END_ET]
        epochs.extend(rng.uniform(START_ET, END_ET) for _ in range(samples_per_body))
        max_position_error = 0.0
        max_velocity_error = 0.0
        worst_position_epoch = START_ET
        worst_velocity_epoch = START_ET
        for epoch in epochs:
            candidate = evaluate_body(config, coefficients, epoch) - evaluate_body(
                sun_config, sun_coefficients, epoch
            )
            reference, _light_time = spice.spkgeo(target, epoch, "J2000", 10)
            reference_array = np.asarray(reference, dtype=np.float64)
            position_error = float(np.linalg.norm(candidate[:3] - reference_array[:3]))
            velocity_error = float(np.linalg.norm(candidate[3:] - reference_array[3:]))
            if position_error > max_position_error:
                max_position_error = position_error
                worst_position_epoch = epoch
            if velocity_error > max_velocity_error:
                max_velocity_error = velocity_error
                worst_velocity_epoch = epoch
        body_reports.append(
            {
                "target": target,
                "name": config.name,
                "validationPoints": len(epochs),
                "maxPositionErrorKm": max_position_error,
                "maxVelocityErrorKmPerSecond": max_velocity_error,
                "worstPositionEpochEt": worst_position_epoch,
                "worstVelocityEpochEt": worst_velocity_epoch,
            }
        )
    return {
        "samplesPerBody": samples_per_body,
        "passesPositionGate": all(item["maxPositionErrorKm"] <= 1.0 for item in body_reports),
        "passesVelocityGate": all(
            item["maxVelocityErrorKmPerSecond"] <= 0.000001 for item in body_reports
        ),
        "bodies": body_reports,
    }


def write_candidate(output_path: Path, bodies: list[tuple[BodyConfig, np.ndarray]]) -> dict[str, object]:
    body_headers: list[dict[str, object]] = []
    payload_parts: list[bytes] = []
    offset_bytes = 0
    total_span = END_ET - START_ET

    for config, coefficients in bodies:
        segment_count = coefficients.shape[0]
        leading_coefficients = np.ascontiguousarray(coefficients[:, :, :3], dtype="<f8")
        remaining_coefficients = np.ascontiguousarray(coefficients[:, :, 3:], dtype="<f4")
        leading_bytes = leading_coefficients.tobytes(order="C")
        remaining_bytes = remaining_coefficients.tobytes(order="C")
        body_headers.append(
            {
                "target": config.target,
                "name": config.name,
                "degree": config.degree,
                "segmentCount": segment_count,
                "segmentSpanSeconds": total_span / segment_count,
                "leadingOffsetBytes": offset_bytes,
                "leadingCount": int(leading_coefficients.size),
                "remainingOffsetBytes": offset_bytes + len(leading_bytes),
                "remainingCount": int(remaining_coefficients.size),
            }
        )
        payload_parts.extend((leading_bytes, remaining_bytes))
        offset_bytes += len(leading_bytes) + len(remaining_bytes)

    payload = b"".join(payload_parts)
    header = {
        "format": "deltav-chebyshev-position-v1",
        "source": "de442.bsp",
        "sourceSha256": EXPECTED_SOURCE_SHA256,
        "frame": "J2000",
        "center": "SOLAR SYSTEM BARYCENTER",
        "timeScale": "TDB",
        "startEtSeconds": START_ET,
        "endEtSeconds": END_ET,
        "positionUnit": "km",
        "velocityUnit": "km/s",
        "coefficientEncoding": "per-axis-float64-c0-through-c2-then-float32-c3-and-higher-little-endian",
        "payloadSha256": hashlib.sha256(payload).hexdigest(),
        "bodies": body_headers,
    }
    header_bytes = json.dumps(header, separators=(",", ":"), sort_keys=True).encode("utf-8")
    prefix = MAGIC + struct.pack("<I", len(header_bytes)) + header_bytes
    padding = b"\0" * ((8 - len(prefix) % 8) % 8)
    output_path.write_bytes(prefix + padding + payload)
    return {
        "path": output_path.name,
        "bytes": output_path.stat().st_size,
        "sha256": sha256(output_path),
        "headerBytes": len(header_bytes),
        "paddingBytes": len(padding),
        "payloadBytes": len(payload),
        "payloadOffset": len(prefix) + len(padding),
        "payloadSha256": header["payloadSha256"],
    }


def main() -> int:
    if len(sys.argv) not in (3, 4):
        print(
            "Usage: python build_browser_ephemeris.py de442.bsp output-directory [validation-points-per-segment]",
            file=sys.stderr,
        )
        return 2

    kernel = Path(sys.argv[1]).resolve()
    output_directory = Path(sys.argv[2]).resolve()
    validation_points = int(sys.argv[3]) if len(sys.argv) == 4 else 2
    if validation_points < 1:
        raise ValueError("validation-points-per-segment must be at least 1")
    if sha256(kernel) != EXPECTED_SOURCE_SHA256:
        raise ValueError("Source kernel SHA-256 does not match the Phase 0 inventory")

    output_directory.mkdir(parents=True, exist_ok=True)
    spice.furnsh(str(kernel))
    started = time.perf_counter()
    built_bodies: list[tuple[BodyConfig, np.ndarray]] = []
    body_reports: list[dict[str, object]] = []
    heliocentric_validation: dict[str, object]
    try:
        for config in BODY_CONFIGS:
            print(f"Building {config.name}...", flush=True)
            coefficients, report = build_body(config, validation_points, seed=442)
            built_bodies.append((config, coefficients))
            body_reports.append(report)
            print(
                f"  {report['coefficientBytes']} bytes; "
                f"position {report['maxPositionErrorKm']:.6g} km; "
                f"velocity {report['maxVelocityErrorKmPerSecond']:.6g} km/s",
                flush=True,
            )
        print("Validating heliocentric states...", flush=True)
        heliocentric_validation = validate_heliocentric(
            built_bodies, samples_per_body=5000, seed=442
        )
    finally:
        spice.kclear()

    candidate_path = output_directory / "de442-browser-candidate-v1.bin"
    file_report = write_candidate(candidate_path, built_bodies)
    report = {
        "formatVersion": 1,
        "sourceSha256": EXPECTED_SOURCE_SHA256,
        "validationPointsPerSegment": validation_points,
        "positionGateKm": 1.0,
        "velocityGateKmPerSecond": 0.000001,
        "heliocentricValidation": heliocentric_validation,
        "file": file_report,
        "bodies": body_reports,
    }
    report["passesPositionGate"] = report["heliocentricValidation"]["passesPositionGate"]
    report["passesVelocityGate"] = report["heliocentricValidation"]["passesVelocityGate"]
    report["totalSeconds"] = time.perf_counter() - started
    report_path = output_directory / "de442-browser-candidate-v1-report.json"
    report_path.write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2, sort_keys=True))
    return 0 if report["passesPositionGate"] and report["passesVelocityGate"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
