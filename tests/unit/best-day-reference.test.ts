import bestDayReferences from "../fixtures/phase-0-best-day-searches.json";
import { describe, expect, it } from "vitest";

import type { CelestialBodyId } from "../../src/domain/bodies";
import { searchBestDepartureDay } from "../../src/orbital/transfer-search";
import { productionEphemeris } from "../helpers/production-ephemeris";

describe("manual 365-day departure search", () => {
  it.each(bestDayReferences.cases)("matches independent winner for $id", (reference) => {
    const progress: number[] = [];
    const result = searchBestDepartureDay(
      productionEphemeris,
      {
        departureBody: reference.departureBody as CelestialBodyId,
        arrivalBody: reference.arrivalBody as CelestialBodyId,
        departureEtSeconds: reference.candidates[0]!.departureEtSeconds,
        configuredMaximumDays: reference.configuredMaximumDays,
        planeMode: reference.planeChangeInclusive ? "plane-change-inclusive" : "best-case-alignment",
      },
      (completed) => progress.push(completed),
    );
    expect(result.candidateCount).toBe(365);
    expect(progress).toHaveLength(365);
    expect(result.winner?.offsetDays).toBe(reference.winner.offsetDays);
    expect(result.winner?.durationDays).toBeCloseTo(reference.winner.durationDays, 3);
    expect(result.winner?.objectiveKmS).toBeCloseTo(reference.winner.objectiveKmS, 4);
  });
});
