import { describe, expect, it } from "vitest";

import { endpointBurn, circularOrbitSpeedKmS } from "../../src/orbital/endpoint-orbit";
import { TransferFailure } from "../../src/orbital/failures";
import { cross, dot, norm, unit } from "../../src/orbital/vector";

describe("orbital primitives", () => {
  it("keeps vector operations explicit and deterministic", () => {
    expect(dot([1, 2, 3], [4, 5, 6])).toBe(32);
    expect(cross([1, 0, 0], [0, 1, 0])).toEqual([0, 0, 1]);
    expect(norm([3, 4, 0])).toBe(5);
    expect(unit([0, 3, 0])).toEqual([0, 1, 0]);
  });

  it("converts GM to the 100,000 km circular reference-orbit speed", () => {
    expect(circularOrbitSpeedKmS(403503.235648)).toBeCloseTo(2.0087389966, 9);
  });

  it("makes best-case alignment optimistic and reports the omitted component", () => {
    const inclusive = endpointBurn(
      [100_000_000, 0, 0],
      [0, 30, 0],
      [1, 32, 4],
      403503.235648,
      "plane-change-inclusive",
    );
    const bestCase = endpointBurn(
      [100_000_000, 0, 0],
      [0, 30, 0],
      [1, 32, 4],
      403503.235648,
      "best-case-alignment",
    );
    expect(inclusive.normalComponentKmS).toBe(4);
    expect(bestCase.vInfinityKmS).toBeCloseTo(Math.sqrt(5), 12);
    expect(inclusive.burnKmS).toBeGreaterThan(bestCase.burnKmS);
  });

  it("uses typed failures for invalid orbit inputs", () => {
    expect(() => circularOrbitSpeedKmS(0)).toThrow(TransferFailure);
    expect(() => endpointBurn([1, 0, 0], [1, 0, 0], [2, 0, 0], 1, "plane-change-inclusive")).toThrow(TransferFailure);
  });
});
