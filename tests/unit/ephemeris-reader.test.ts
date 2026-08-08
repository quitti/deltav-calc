import { describe, expect, it } from "vitest";

import {
  EphemerisFormatError,
  EphemerisRangeError,
  parseEphemerisAsset,
} from "../../src/ephemeris/reader";
import { createSyntheticEphemeris } from "../helpers/synthetic-ephemeris";

describe("parseEphemerisAsset", () => {
  it("evaluates known heliocentric midpoint position and velocity", () => {
    const { buffer, manifest } = createSyntheticEphemeris();
    const reader = parseEphemerisAsset(buffer, manifest);

    expect(reader.stateAt("earth", 0).positionKm).toEqual([95, 190, 285]);
    expect(reader.stateAt("earth", 0).velocityKmS).toEqual([
      10 / 43200,
      20 / 43200,
      30 / 43200,
    ]);
  });

  it("evaluates both inclusive coverage boundaries", () => {
    const { buffer, manifest } = createSyntheticEphemeris();
    const reader = parseEphemerisAsset(buffer, manifest);

    expect(reader.stateAt("earth", -43200).positionKm).toEqual([85, 170, 255]);
    expect(reader.stateAt("earth", 43200).positionKm).toEqual([105, 210, 315]);
  });

  it("returns an independent state object for every lookup", () => {
    const { buffer, manifest } = createSyntheticEphemeris();
    const reader = parseEphemerisAsset(buffer, manifest);
    const first = reader.stateAt("earth", 0);
    const second = reader.stateAt("earth", 0);

    expect(first).not.toBe(second);
    expect(first.positionKm).not.toBe(second.positionKm);
  });

  it("uses typed errors for range, body, magic, and length failures", () => {
    const { buffer, manifest } = createSyntheticEphemeris();
    const reader = parseEphemerisAsset(buffer, manifest);

    expect(() => reader.stateAt("earth", 43201)).toThrow(EphemerisRangeError);
    expect(() => reader.stateAt("pluto", 0)).toThrow(EphemerisRangeError);

    const badMagic = buffer.slice(0);
    new Uint8Array(badMagic)[0] = 0;
    expect(() => parseEphemerisAsset(badMagic, manifest)).toThrow(
      EphemerisFormatError,
    );
    expect(() => parseEphemerisAsset(buffer.slice(0, 11), manifest)).toThrow(
      EphemerisFormatError,
    );
  });
});
