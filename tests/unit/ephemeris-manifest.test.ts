import { describe, expect, it } from "vitest";

import { parseEphemerisRuntimeManifest } from "../../src/ephemeris/manifest";
import { createSyntheticEphemeris } from "../helpers/synthetic-ephemeris";

describe("parseEphemerisRuntimeManifest", () => {
  it("accepts the complete versioned runtime contract", () => {
    const { manifest } = createSyntheticEphemeris();
    expect(parseEphemerisRuntimeManifest(manifest)).toEqual(manifest);
  });

  it("rejects unknown schemas and malformed hashes", () => {
    const { manifest } = createSyntheticEphemeris();
    expect(() =>
      parseEphemerisRuntimeManifest({ ...manifest, schemaVersion: 2 }),
    ).toThrow("Unsupported ephemeris manifest schema");
    expect(() =>
      parseEphemerisRuntimeManifest({
        ...manifest,
        asset: { ...manifest.asset, sha256: "not-a-hash" },
      }),
    ).toThrow("asset.sha256");
  });

  it("rejects duplicate body and target identifiers", () => {
    const { manifest } = createSyntheticEphemeris();
    expect(() =>
      parseEphemerisRuntimeManifest({
        ...manifest,
        bodies: [manifest.bodies[0]!, manifest.bodies[0]!],
      }),
    ).toThrow("Duplicate ephemeris body id");
    expect(() =>
      parseEphemerisRuntimeManifest({
        ...manifest,
        bodies: [
          manifest.bodies[0]!,
          { ...manifest.bodies[1]!, targetId: manifest.bodies[0]!.targetId },
        ],
      }),
    ).toThrow("Duplicate ephemeris target id");
  });

  it("requires a Sun record and ordered finite coverage", () => {
    const { manifest } = createSyntheticEphemeris();
    expect(() =>
      parseEphemerisRuntimeManifest({
        ...manifest,
        bodies: manifest.bodies.filter((body) => body.id !== "sun"),
      }),
    ).toThrow("Sun record");
    expect(() =>
      parseEphemerisRuntimeManifest({
        ...manifest,
        coverage: {
          ...manifest.coverage,
          startEtSeconds: manifest.coverage.endEtSeconds,
        },
      }),
    ).toThrow("coverage");
  });
});
