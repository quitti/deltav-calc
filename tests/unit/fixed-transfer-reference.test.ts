import fixedTransfers from "../fixtures/phase-0-fixed-transfers.json";
import { describe, expect, it } from "vitest";

import { TransferFailure } from "../../src/orbital/failures";
import { calculateFixedTransfer } from "../../src/orbital/transfer";
import type { Vector3 } from "../../src/orbital/vector";

const gmByBody = {
  mercury: 22031.868551,
  venus: 324858.592,
  earth: 403503.235648,
  mars: 42828.375816,
  jupiter: 126712764.1,
  saturn: 37940584.8418,
  uranus: 5794556.4,
  neptune: 6836527.10058,
  pluto: 975.5,
} as const;

describe("fixed patched-conic transfer", () => {
  it.each(fixedTransfers.cases)("matches independent burn breakdown for $id", (reference) => {
    const calculate = (planeMode: "plane-change-inclusive" | "best-case-alignment") =>
      calculateFixedTransfer({
        departure: {
          positionKm: asVector3(reference.departureState.positionKm),
          velocityKmS: asVector3(reference.departureState.velocityKmS),
          gmKm3S2: gmByBody[reference.departureBody as keyof typeof gmByBody],
        },
        arrival: {
          positionKm: asVector3(reference.arrivalState.positionKm),
          velocityKmS: asVector3(reference.arrivalState.velocityKmS),
          gmKm3S2: gmByBody[reference.arrivalBody as keyof typeof gmByBody],
        },
        departureEtSeconds: reference.departureEtSeconds,
        arrivalEtSeconds: reference.arrivalEtSeconds,
        planeMode,
      });

    if (!reference.clearsNominalSolarRadius) {
      expect(calculate).toThrowError(
        expect.objectContaining<Partial<TransferFailure>>({ code: "solar-intersection" }),
      );
      return;
    }
    const inclusive = calculate("plane-change-inclusive");
    const bestCase = calculate("best-case-alignment");
    expect(inclusive.minimumTransferArcRadiusKm).toBeCloseTo(reference.minimumTransferArcRadiusKm, 4);
    expect(inclusive.departureBurn.burnKmS).toBeCloseTo(reference.departure.fullBurnKmS, 9);
    expect(inclusive.arrivalBurn.burnKmS).toBeCloseTo(reference.arrival.fullBurnKmS, 9);
    expect(inclusive.totalDeltaVKmS).toBeCloseTo(reference.totalsKmS.planeChangeInclusive, 9);
    expect(bestCase.totalDeltaVKmS).toBeCloseTo(reference.totalsKmS.bestCaseAlignment, 9);
  });
});

function asVector3(values: number[]): Vector3 {
  const [x, y, z] = values;
  if (x === undefined || y === undefined || z === undefined || values.length !== 3) {
    throw new TypeError("Reference fixture vector must have exactly three components");
  }
  return [x, y, z];
}
