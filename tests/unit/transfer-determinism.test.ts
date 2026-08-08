import durationReferences from "../fixtures/phase-0-duration-searches.json";
import fixedTransfers from "../fixtures/phase-0-fixed-transfers.json";
import { describe, expect, it } from "vitest";

import type { CelestialBodyId } from "../../src/domain/bodies";
import { SECONDS_PER_DAY } from "../../src/orbital/constants";
import { solveLambertIzzo } from "../../src/orbital/lambert";
import { calculateTransferOptions } from "../../src/orbital/transfer-search";
import type { Vector3 } from "../../src/orbital/vector";
import { productionEphemeris } from "../helpers/production-ephemeris";

describe("transfer accuracy and determinism", () => {
  it("keeps every independent fixed-case Lambert velocity within 1e-9 km/s", () => {
    let maximumError = 0;
    for (const reference of fixedTransfers.cases) {
      const solution = solveLambertIzzo(
        asVector3(reference.departureState.positionKm),
        asVector3(reference.arrivalState.positionKm),
        reference.durationDays * SECONDS_PER_DAY,
      );
      for (let axis = 0; axis < 3; axis += 1) {
        maximumError = Math.max(
          maximumError,
          Math.abs(solution.departureVelocityKmS[axis]! - reference.transferVelocity.departureKmS[axis]!),
          Math.abs(solution.arrivalVelocityKmS[axis]! - reference.transferVelocity.arrivalKmS[axis]!),
        );
      }
    }
    expect(maximumError).toBeLessThan(1e-9);
  });

  it("serializes repeated optimized searches identically", () => {
    const reference = durationReferences.cases[0]!;
    const input = {
      departureBody: reference.departureBody as CelestialBodyId,
      arrivalBody: reference.arrivalBody as CelestialBodyId,
      departureEtSeconds: reference.departureEtSeconds,
      configuredMaximumDays: reference.configuredMaximumDays,
      planeMode: "plane-change-inclusive" as const,
    };
    const first = JSON.stringify(calculateTransferOptions(productionEphemeris, input, true));
    const second = JSON.stringify(calculateTransferOptions(productionEphemeris, input, true));
    expect(second).toBe(first);
  });
});

function asVector3(values: number[]): Vector3 {
  const [x, y, z] = values;
  if (x === undefined || y === undefined || z === undefined || values.length !== 3) {
    throw new TypeError("Reference fixture vector must have exactly three components");
  }
  return [x, y, z];
}
