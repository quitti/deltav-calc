import {
  CELESTIAL_BODY_IDS,
  type CelestialBodyId,
} from "../domain/bodies";

export type EphemerisBodyId = CelestialBodyId | "sun";

export interface EphemerisBodyManifest {
  id: EphemerisBodyId;
  targetId: number;
  gmKm3S2: number;
  degree: number;
  segmentCount: number;
  segmentSpanSeconds: number;
  leadingOffsetBytes: number;
  leadingCount: number;
  remainingOffsetBytes: number;
  remainingCount: number;
}

export interface EphemerisRuntimeManifest {
  schemaVersion: 1;
  datasetId: string;
  format: "deltav-chebyshev-position-v1";
  asset: {
    url: string;
    bytes: number;
    sha256: string;
    payloadSha256: string;
  };
  source: {
    name: string;
    sha256: string;
  };
  coverage: {
    startEtSeconds: number;
    endEtSeconds: number;
    startCalendarTdb: string;
    endCalendarTdb: string;
  };
  frame: {
    name: "J2000";
    center: "SOLAR SYSTEM BARYCENTER";
    timeScale: "TDB";
    positionUnit: "km";
    velocityUnit: "km/s";
  };
  bodies: EphemerisBodyManifest[];
}

const bodyIds = new Set<string>([...CELESTIAL_BODY_IDS, "sun"]);
const sha256Pattern = /^[a-f0-9]{64}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireRecord(
  value: unknown,
  path: string,
): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new TypeError(`${path} must be an object`);
  }
  return value;
}

function requireString(value: unknown, path: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError(`${path} must be a non-empty string`);
  }
  return value;
}

function requireFiniteNumber(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new TypeError(`${path} must be a finite number`);
  }
  return value;
}

function requireInteger(
  value: unknown,
  path: string,
  minimum: number,
): number {
  const number = requireFiniteNumber(value, path);
  if (!Number.isInteger(number) || number < minimum) {
    throw new TypeError(`${path} must be an integer greater than or equal to ${minimum}`);
  }
  return number;
}

function requireHash(value: unknown, path: string): string {
  const hash = requireString(value, path);
  if (!sha256Pattern.test(hash)) {
    throw new TypeError(`${path} must be a lowercase SHA-256 hash`);
  }
  return hash;
}

export function parseEphemerisRuntimeManifest(
  value: unknown,
): EphemerisRuntimeManifest {
  const root = requireRecord(value, "manifest");
  if (root.schemaVersion !== 1) {
    throw new TypeError("Unsupported ephemeris manifest schema");
  }
  requireString(root.datasetId, "datasetId");
  if (root.format !== "deltav-chebyshev-position-v1") {
    throw new TypeError("Unsupported ephemeris format");
  }

  const asset = requireRecord(root.asset, "asset");
  requireString(asset.url, "asset.url");
  requireInteger(asset.bytes, "asset.bytes", 1);
  requireHash(asset.sha256, "asset.sha256");
  requireHash(asset.payloadSha256, "asset.payloadSha256");

  const source = requireRecord(root.source, "source");
  requireString(source.name, "source.name");
  requireHash(source.sha256, "source.sha256");

  const coverage = requireRecord(root.coverage, "coverage");
  const startEtSeconds = requireFiniteNumber(
    coverage.startEtSeconds,
    "coverage.startEtSeconds",
  );
  const endEtSeconds = requireFiniteNumber(
    coverage.endEtSeconds,
    "coverage.endEtSeconds",
  );
  if (startEtSeconds >= endEtSeconds) {
    throw new TypeError("Ephemeris coverage must have an ordered finite range");
  }
  requireString(coverage.startCalendarTdb, "coverage.startCalendarTdb");
  requireString(coverage.endCalendarTdb, "coverage.endCalendarTdb");

  const frame = requireRecord(root.frame, "frame");
  if (
    frame.name !== "J2000" ||
    frame.center !== "SOLAR SYSTEM BARYCENTER" ||
    frame.timeScale !== "TDB" ||
    frame.positionUnit !== "km" ||
    frame.velocityUnit !== "km/s"
  ) {
    throw new TypeError("Unsupported ephemeris frame, center, time scale, or units");
  }

  if (!Array.isArray(root.bodies) || root.bodies.length === 0) {
    throw new TypeError("Ephemeris manifest bodies must be a non-empty array");
  }

  const seenBodyIds = new Set<string>();
  const seenTargetIds = new Set<number>();
  for (const [index, rawBody] of root.bodies.entries()) {
    const path = `bodies[${index}]`;
    const body = requireRecord(rawBody, path);
    const id = requireString(body.id, `${path}.id`);
    if (!bodyIds.has(id)) {
      throw new TypeError(`${path}.id is not supported`);
    }
    if (seenBodyIds.has(id)) {
      throw new TypeError(`Duplicate ephemeris body id: ${id}`);
    }
    seenBodyIds.add(id);

    const targetId = requireInteger(body.targetId, `${path}.targetId`, 1);
    if (seenTargetIds.has(targetId)) {
      throw new TypeError(`Duplicate ephemeris target id: ${targetId}`);
    }
    seenTargetIds.add(targetId);

    const gm = requireFiniteNumber(body.gmKm3S2, `${path}.gmKm3S2`);
    if (gm <= 0) {
      throw new TypeError(`${path}.gmKm3S2 must be positive`);
    }
    requireInteger(body.degree, `${path}.degree`, 3);
    requireInteger(body.segmentCount, `${path}.segmentCount`, 1);
    const span = requireFiniteNumber(
      body.segmentSpanSeconds,
      `${path}.segmentSpanSeconds`,
    );
    if (span <= 0) {
      throw new TypeError(`${path}.segmentSpanSeconds must be positive`);
    }
    requireInteger(body.leadingOffsetBytes, `${path}.leadingOffsetBytes`, 0);
    requireInteger(body.leadingCount, `${path}.leadingCount`, 1);
    requireInteger(body.remainingOffsetBytes, `${path}.remainingOffsetBytes`, 0);
    requireInteger(body.remainingCount, `${path}.remainingCount`, 1);
  }

  if (!seenBodyIds.has("sun")) {
    throw new TypeError("Ephemeris manifest must contain a Sun record");
  }

  return value as EphemerisRuntimeManifest;
}
