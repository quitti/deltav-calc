import type { EphemerisRuntimeManifest } from "../../src/ephemeris/manifest";

const MAGIC = "DVEPH001";
const HASH = "a".repeat(64);

const bodies = [
  {
    id: "earth" as const,
    targetId: 3,
    gmKm3S2: 403503.235648,
    degree: 4,
    segmentCount: 1,
    segmentSpanSeconds: 86400,
    leadingOffsetBytes: 0,
    leadingCount: 9,
    remainingOffsetBytes: 72,
    remainingCount: 6,
  },
  {
    id: "sun" as const,
    targetId: 10,
    gmKm3S2: 132712440041.25331,
    degree: 4,
    segmentCount: 1,
    segmentSpanSeconds: 86400,
    leadingOffsetBytes: 96,
    leadingCount: 9,
    remainingOffsetBytes: 168,
    remainingCount: 6,
  },
] as const;

export function createSyntheticEphemeris(): {
  buffer: ArrayBuffer;
  manifest: EphemerisRuntimeManifest;
} {
  const header = {
    format: "deltav-chebyshev-position-v1",
    source: "synthetic-test.bsp",
    sourceSha256: HASH,
    frame: "J2000",
    center: "SOLAR SYSTEM BARYCENTER",
    timeScale: "TDB",
    startEtSeconds: -43200,
    endEtSeconds: 43200,
    positionUnit: "km",
    velocityUnit: "km/s",
    coefficientEncoding:
      "per-axis-float64-c0-through-c2-then-float32-c3-and-higher-little-endian",
    payloadSha256: HASH,
    bodies: bodies.map(({ id: _id, gmKm3S2: _gm, ...body }) => ({
      ...body,
      target: body.targetId,
      name: body.targetId === 3 ? "Earth barycenter" : "Sun",
    })),
  };
  const headerBytes = new TextEncoder().encode(JSON.stringify(header));
  const payloadOffset = Math.ceil((12 + headerBytes.length) / 8) * 8;
  const buffer = new ArrayBuffer(payloadOffset + 192);
  const bytes = new Uint8Array(buffer);
  bytes.set(new TextEncoder().encode(MAGIC), 0);
  new DataView(buffer).setUint32(8, headerBytes.length, true);
  bytes.set(headerBytes, 12);

  const earthLeading = new Float64Array(buffer, payloadOffset, 9);
  earthLeading.set([100, 10, 0, 200, 20, 0, 300, 30, 0]);
  const sunLeading = new Float64Array(buffer, payloadOffset + 96, 9);
  sunLeading.set([5, 0, 0, 10, 0, 0, 15, 0, 0]);

  const manifest: EphemerisRuntimeManifest = {
    schemaVersion: 1,
    datasetId: "synthetic-reader-test-v1",
    format: "deltav-chebyshev-position-v1",
    asset: {
      url: "/ephemeris/synthetic.bin",
      bytes: buffer.byteLength,
      sha256: HASH,
      payloadSha256: HASH,
    },
    source: {
      name: "synthetic-test.bsp",
      sha256: HASH,
    },
    coverage: {
      startEtSeconds: -43200,
      endEtSeconds: 43200,
      startCalendarTdb: "2000-01-01T00:00:00 TDB",
      endCalendarTdb: "2000-01-02T00:00:00 TDB",
    },
    frame: {
      name: "J2000",
      center: "SOLAR SYSTEM BARYCENTER",
      timeScale: "TDB",
      positionUnit: "km",
      velocityUnit: "km/s",
    },
    bodies: bodies.map((body) => ({ ...body })),
  };

  return { buffer, manifest };
}
