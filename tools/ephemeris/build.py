"""Build the deterministic production DE442 browser asset.

The pinned build manifest is authoritative. The validated Phase 0 fitting core
is imported as an implementation module, run twice, and accepted only when the
binary output hashes match.
"""

from __future__ import annotations

import argparse
import hashlib
import importlib.util
import json
import shutil
import sys
import tempfile
from pathlib import Path
from types import ModuleType
from typing import Any


REPOSITORY_ROOT = Path(__file__).resolve().parents[2]
BUILD_MANIFEST_PATH = Path(__file__).with_name("build-manifest.json")
FITTING_CORE_PATH = REPOSITORY_ROOT / "tools" / "feasibility" / "build_browser_ephemeris.py"


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as source:
        for block in iter(lambda: source.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def load_json(path: Path) -> dict[str, Any]:
    value = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(value, dict):
        raise TypeError(f"Expected JSON object: {path}")
    return value


def load_fitting_core() -> ModuleType:
    module_name = "deltav_ephemeris_fitting_core"
    specification = importlib.util.spec_from_file_location(module_name, FITTING_CORE_PATH)
    if specification is None or specification.loader is None:
        raise RuntimeError(f"Cannot load fitting core: {FITTING_CORE_PATH}")
    module = importlib.util.module_from_spec(specification)
    sys.modules[module_name] = module
    specification.loader.exec_module(module)
    return module


def assert_pinned_contract(manifest: dict[str, Any], core: ModuleType, kernel: Path) -> None:
    sources = {source["name"]: source for source in manifest["sources"]}
    source = sources["de442.bsp"]
    if kernel.stat().st_size != source["bytes"] or sha256(kernel) != source["sha256"]:
        raise ValueError("Source kernel does not match the pinned bytes and SHA-256")
    if core.EXPECTED_SOURCE_SHA256 != source["sha256"]:
        raise ValueError("Fitting core source hash does not match build manifest")

    coverage = manifest["coverage"]
    if (
        core.START_ET != coverage["startEtSeconds"]
        or core.END_ET != coverage["endEtSeconds"]
    ):
        raise ValueError("Fitting core coverage does not match build manifest")

    expected_bodies = [
        (body["targetId"], body["id"], body["segmentDays"], body["degree"])
        for body in manifest["bodies"]
    ]
    actual_bodies = [
        (body.target, body.name, body.segment_days, body.degree)
        for body in core.BODY_CONFIGS
    ]
    if actual_bodies != expected_bodies:
        raise ValueError("Fitting core body configuration does not match build manifest")


def deterministic_body_report(report: dict[str, Any]) -> dict[str, Any]:
    keys = (
        "target",
        "name",
        "degree",
        "requestedSegmentDays",
        "actualSegmentDays",
        "segmentCount",
        "coefficientCount",
        "coefficientBytes",
        "validationPoints",
        "maxPositionErrorKm",
        "maxVelocityErrorKmPerSecond",
        "worstPositionEpochEt",
        "worstVelocityEpochEt",
    )
    return {key: report[key] for key in keys}


def build_once(
    core: ModuleType,
    kernel: Path,
    output_directory: Path,
    validation_points_per_segment: int,
    random_samples_per_body: int,
) -> dict[str, Any]:
    output_directory.mkdir(parents=True, exist_ok=True)
    core.spice.furnsh(str(kernel))
    built_bodies: list[Any] = []
    body_reports: list[dict[str, Any]] = []
    try:
        for configuration in core.BODY_CONFIGS:
            coefficients, report = core.build_body(
                configuration,
                validation_points_per_segment,
                seed=442,
            )
            built_bodies.append((configuration, coefficients))
            body_reports.append(deterministic_body_report(report))
        heliocentric = core.validate_heliocentric(
            built_bodies,
            samples_per_body=random_samples_per_body,
            seed=442,
        )
    finally:
        core.spice.kclear()

    asset_path = output_directory / "candidate.bin"
    file_report = core.write_candidate(asset_path, built_bodies)
    return {
        "assetPath": asset_path,
        "assetBytes": file_report["bytes"],
        "assetSha256": file_report["sha256"],
        "payloadBytes": file_report["payloadBytes"],
        "payloadOffset": file_report["payloadOffset"],
        "payloadSha256": file_report["payloadSha256"],
        "bodies": body_reports,
        "heliocentricValidation": heliocentric,
    }


def read_binary_header(asset: Path) -> dict[str, Any]:
    with asset.open("rb") as source:
        if source.read(8) != b"DVEPH001":
            raise ValueError("Generated asset has unexpected magic")
        header_length = int.from_bytes(source.read(4), byteorder="little")
        header = json.loads(source.read(header_length).decode("utf-8"))
    if not isinstance(header, dict):
        raise TypeError("Generated binary header is not an object")
    return header


def make_runtime_manifest(
    build_manifest: dict[str, Any],
    binary_header: dict[str, Any],
    build: dict[str, Any],
    filename: str,
) -> dict[str, Any]:
    body_by_target = {body["targetId"]: body for body in build_manifest["bodies"]}
    bodies = []
    for header_body in binary_header["bodies"]:
        pinned = body_by_target[header_body["target"]]
        bodies.append(
            {
                "id": pinned["id"],
                "targetId": pinned["targetId"],
                "gmKm3S2": pinned["gmKm3S2"],
                "degree": header_body["degree"],
                "segmentCount": header_body["segmentCount"],
                "segmentSpanSeconds": header_body["segmentSpanSeconds"],
                "leadingOffsetBytes": header_body["leadingOffsetBytes"],
                "leadingCount": header_body["leadingCount"],
                "remainingOffsetBytes": header_body["remainingOffsetBytes"],
                "remainingCount": header_body["remainingCount"],
            }
        )

    source = next(
        source for source in build_manifest["sources"] if source["name"] == "de442.bsp"
    )
    coverage = build_manifest["coverage"]
    return {
        "schemaVersion": 1,
        "datasetId": build_manifest["datasetId"],
        "format": binary_header["format"],
        "asset": {
            "url": f"/ephemeris/{filename}",
            "bytes": build["assetBytes"],
            "sha256": build["assetSha256"],
            "payloadSha256": build["payloadSha256"],
        },
        "source": {"name": source["name"], "sha256": source["sha256"]},
        "coverage": {
            "startEtSeconds": coverage["startEtSeconds"],
            "endEtSeconds": coverage["endEtSeconds"],
            "startCalendarTdb": coverage["startCalendarTdb"],
            "endCalendarTdb": coverage["endCalendarTdb"],
        },
        "frame": {
            "name": "J2000",
            "center": "SOLAR SYSTEM BARYCENTER",
            "timeScale": "TDB",
            "positionUnit": "km",
            "velocityUnit": "km/s",
        },
        "bodies": bodies,
    }


def make_residual_report(
    build_manifest: dict[str, Any],
    build: dict[str, Any],
    validation_points_per_segment: int,
    random_samples_per_body: int,
) -> dict[str, Any]:
    validation = build_manifest["validation"]
    return {
        "schemaVersion": 1,
        "datasetId": build_manifest["datasetId"],
        "sourceSha256": next(
            source["sha256"]
            for source in build_manifest["sources"]
            if source["name"] == "de442.bsp"
        ),
        "assetSha256": build["assetSha256"],
        "payloadSha256": build["payloadSha256"],
        "validationSeed": validation["randomSeed"],
        "validationPointsPerSegment": validation_points_per_segment,
        "randomHeliocentricEpochsPerBody": random_samples_per_body,
        "positionGateKm": validation["maximumPositionErrorKm"],
        "velocityGateKmS": validation["maximumVelocityErrorKmS"],
        "passesPositionGate": build["heliocentricValidation"]["passesPositionGate"],
        "passesVelocityGate": build["heliocentricValidation"]["passesVelocityGate"],
        "barycentricBodies": build["bodies"],
        "heliocentric": build["heliocentricValidation"],
    }


def render_residual_markdown(report: dict[str, Any], runtime: dict[str, Any]) -> str:
    heliocentric = report["heliocentric"]["bodies"]
    worst_position = max(body["maxPositionErrorKm"] for body in heliocentric)
    worst_velocity = max(body["maxVelocityErrorKmPerSecond"] for body in heliocentric)
    lines = [
        "# DE442 browser asset residuals",
        "",
        f"Dataset: `{report['datasetId']}`",
        "",
        f"Asset: `{runtime['asset']['url']}` ({runtime['asset']['bytes']:,} bytes)",
        "",
        f"Asset SHA-256: `{runtime['asset']['sha256']}`",
        "",
        "## Validation outcome",
        "",
        f"- Worst heliocentric position error: `{worst_position:.9f} km` (gate `{report['positionGateKm']} km`)",
        f"- Worst heliocentric velocity error: `{worst_velocity:.12f} km/s` (gate `{report['velocityGateKmS']} km/s`)",
        f"- Position gate: `{'pass' if report['passesPositionGate'] else 'fail'}`",
        f"- Velocity gate: `{'pass' if report['passesVelocityGate'] else 'fail'}`",
        f"- Random seed: `{report['validationSeed']}`",
        f"- Random heliocentric epochs per endpoint: `{report['randomHeliocentricEpochsPerBody']}` plus both coverage boundaries",
        "",
        "## Endpoint residuals",
        "",
        "| Target | Position error (km) | Velocity error (km/s) |",
        "| ---: | ---: | ---: |",
    ]
    lines.extend(
        f"| {body['target']} | {body['maxPositionErrorKm']:.9f} | {body['maxVelocityErrorKmPerSecond']:.12f} |"
        for body in heliocentric
    )
    lines.extend(
        [
            "",
            "The report compares the quantized browser coefficients against direct geometric DE442 SPICE states in J2000. Timings are deliberately excluded so identical builds produce identical reports.",
            "",
        ]
    )
    return "\n".join(lines)


def write_json(path: Path, value: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(value, indent=2, sort_keys=True) + "\n",
        encoding="utf-8",
        newline="\n",
    )


def parse_arguments() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--kernel", required=True, type=Path)
    parser.add_argument("--output-root", type=Path, default=REPOSITORY_ROOT)
    parser.add_argument("--validation-points-per-segment", type=int, default=2)
    parser.add_argument("--random-samples-per-body", type=int, default=5000)
    return parser.parse_args()


def main() -> int:
    arguments = parse_arguments()
    kernel = arguments.kernel.resolve()
    output_root = arguments.output_root.resolve()
    if arguments.validation_points_per_segment < 1:
        raise ValueError("validation-points-per-segment must be positive")
    if arguments.random_samples_per_body < 1:
        raise ValueError("random-samples-per-body must be positive")

    build_manifest = load_json(BUILD_MANIFEST_PATH)
    core = load_fitting_core()
    assert_pinned_contract(build_manifest, core, kernel)

    with tempfile.TemporaryDirectory(prefix="deltav-ephemeris-build-a-") as first_temp:
        with tempfile.TemporaryDirectory(prefix="deltav-ephemeris-build-b-") as second_temp:
            first = build_once(
                core,
                kernel,
                Path(first_temp),
                arguments.validation_points_per_segment,
                arguments.random_samples_per_body,
            )
            second = build_once(
                core,
                kernel,
                Path(second_temp),
                arguments.validation_points_per_segment,
                arguments.random_samples_per_body,
            )
            if first["assetSha256"] != second["assetSha256"]:
                raise RuntimeError("Independent production builds produced different hashes")
            if first["payloadSha256"] != second["payloadSha256"]:
                raise RuntimeError("Independent production payloads produced different hashes")

            outputs = build_manifest["outputs"]
            if first["assetBytes"] > outputs["maximumAssetBytes"]:
                raise RuntimeError("Generated asset exceeds the pinned per-file byte ceiling")
            validation = build_manifest["validation"]
            heliocentric = first["heliocentricValidation"]
            if not heliocentric["passesPositionGate"] or not heliocentric["passesVelocityGate"]:
                raise RuntimeError("Generated asset fails the pinned residual gates")

            filename = f"{build_manifest['datasetId']}.{first['assetSha256']}.bin"
            public_directory = output_root / "public" / "ephemeris"
            public_directory.mkdir(parents=True, exist_ok=True)
            asset_path = public_directory / filename
            shutil.copyfile(first["assetPath"], asset_path)
            binary_header = read_binary_header(asset_path)
            runtime_manifest = make_runtime_manifest(
                build_manifest, binary_header, first, filename
            )
            residual_report = make_residual_report(
                build_manifest,
                first,
                arguments.validation_points_per_segment,
                arguments.random_samples_per_body,
            )
            write_json(public_directory / "manifest.json", runtime_manifest)
            write_json(
                output_root / "data" / "generated" / f"{build_manifest['datasetId']}.residuals.json",
                residual_report,
            )
            markdown_path = (
                output_root
                / "docs"
                / "data"
                / f"{build_manifest['datasetId']}-residuals.md"
            )
            markdown_path.parent.mkdir(parents=True, exist_ok=True)
            markdown_path.write_text(
                render_residual_markdown(residual_report, runtime_manifest),
                encoding="utf-8",
                newline="\n",
            )

    summary = {
        "asset": str(asset_path.relative_to(output_root)),
        "bytes": first["assetBytes"],
        "sha256": first["assetSha256"],
        "deterministicBuilds": 2,
        "positionGate": "pass",
        "velocityGate": "pass",
    }
    print(json.dumps(summary, indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
