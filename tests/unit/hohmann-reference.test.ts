import hohmannReferences from "../fixtures/phase-0-hohmann-opportunities.json";
import { describe, expect, it } from "vitest";

import type { CelestialBodyId } from "../../src/domain/bodies";
import { findNextHohmannOpportunity } from "../../src/orbital/hohmann-opportunity";
import { productionEphemeris } from "../helpers/production-ephemeris";

describe("next idealized Hohmann opportunity", () => {
  it.each(hohmannReferences.cases)("matches independent search for $id", (reference) => {
    const result = findNextHohmannOpportunity(productionEphemeris, {
      departureBody: reference.departureBody as CelestialBodyId,
      arrivalBody: reference.arrivalBody as CelestialBodyId,
      selectedEtSeconds: reference.selectedEtSeconds,
    });
    expect(result.status).toBe(reference.status);
    expect(result.searchWasCoverageClipped).toBe(reference.searchWasCoverageClipped);
    expect(result.nominalTransferDays).toBeCloseTo(reference.nominalTransferDays, 4);
    expect(result.daysFromSelectedDate).toBeCloseTo(reference.daysFromSelectedDate, 3);
    expect(result.coarseEvaluationCount).toBe(reference.coarseEvaluationCount);
  });
});
