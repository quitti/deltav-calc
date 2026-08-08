import fixedTransfers from "../fixtures/phase-0-fixed-transfers.json";
import { describe, expect, it } from "vitest";

import { SECONDS_PER_DAY } from "../../src/orbital/constants";
import { TransferFailure } from "../../src/orbital/failures";
import { solveLambertIzzo } from "../../src/orbital/lambert";
import type { Vector3 } from "../../src/orbital/vector";

describe("zero-revolution prograde Izzo Lambert solver", () => {
  it.each(fixedTransfers.cases)("matches independent velocities for $id", (reference) => {
    if (!reference.clearsNominalSolarRadius) return;
    const solution = solveLambertIzzo(
      asVector3(reference.departureState.positionKm),
      asVector3(reference.arrivalState.positionKm),
      reference.durationDays * SECONDS_PER_DAY,
    );
    expect(solution.transferAngleClass).toBe(reference.transferAngleClass);
    for (let axis = 0; axis < 3; axis += 1) {
      expect(solution.departureVelocityKmS[axis]).toBeCloseTo(
        reference.transferVelocity.departureKmS[axis]!,
        9,
      );
      expect(solution.arrivalVelocityKmS[axis]).toBeCloseTo(
        reference.transferVelocity.arrivalKmS[axis]!,
        9,
      );
    }
  });

  it("rejects invalid time and collinear endpoint geometry with typed failures", () => {
    expect(() => solveLambertIzzo([1, 0, 0], [0, 1, 0], 0)).toThrow(TransferFailure);
    expect(() => solveLambertIzzo([1, 0, 0], [2, 0, 0], 1)).toThrow(TransferFailure);
  });
});

function asVector3(values: number[]): Vector3 {
  const [x, y, z] = values;
  if (x === undefined || y === undefined || z === undefined || values.length !== 3) {
    throw new TypeError("Reference fixture vector must have exactly three components");
  }
  return [x, y, z];
}
