import durationReferences from "../fixtures/phase-0-duration-searches.json";
import noValidReferences from "../fixtures/phase-0-no-valid-transfers.json";
import { describe, expect, it } from "vitest";

import type { CelestialBodyId } from "../../src/domain/bodies";
import {
  calculateTransferOptions,
  isBetterSearchValue,
  searchBestDepartureDay,
  searchTransferDuration,
} from "../../src/orbital/transfer-search";
import { productionEphemeris } from "../helpers/production-ephemeris";

describe("duration search", () => {
  it.each(durationReferences.cases)("matches primary and low-delta-v references for $id", (reference) => {
    const result = calculateTransferOptions(
      productionEphemeris,
      {
        departureBody: reference.departureBody as CelestialBodyId,
        arrivalBody: reference.arrivalBody as CelestialBodyId,
        departureEtSeconds: reference.departureEtSeconds,
        configuredMaximumDays: reference.configuredMaximumDays,
        planeMode: reference.planeChangeInclusive ? "plane-change-inclusive" : "best-case-alignment",
      },
      true,
    );
    expect(result.primary.status).toBe(reference.primary.status);
    expect(result.primary.horizonDays).toBeCloseTo(reference.primary.horizonDays, 8);
    expect(result.primary.best?.durationDays).toBeCloseTo(reference.primary.durationDays, 3);
    expect(result.primary.best?.objectiveKmS).toBeCloseTo(reference.primary.objectiveKmS, 4);
    expect(result.lowDeltaV?.horizonDays).toBeCloseTo(reference.lowDeltaV.horizonDays, 6);
    // Very flat outer-system minima can shift by minutes under the validated
    // sub-kilometre browser ephemeris residual while preserving delta-v.
    expect(result.lowDeltaV?.best?.durationDays).toBeCloseTo(reference.lowDeltaV.durationDays, 1);
    expect(result.lowDeltaV?.best?.objectiveKmS).toBeCloseTo(reference.lowDeltaV.objectiveKmS, 4);
  });

  it("returns typed no-transfer state when arrival coverage is exhausted", () => {
    const reference = noValidReferences.cases[1]!;
    const result = searchTransferDuration(productionEphemeris, {
      departureBody: reference.departureBody as CelestialBodyId,
      arrivalBody: reference.arrivalBody as CelestialBodyId,
      departureEtSeconds: reference.departureEtSeconds!,
      configuredMaximumDays: reference.configuredMaximumDays,
      planeMode: "plane-change-inclusive",
    });
    expect(result.status).toBe("no-valid-transfer");
    expect(result.best).toBeNull();
    expect(result.horizonDays).toBe(0);
  });

  it("honors a custom duration and shortens manual date candidates at coverage end", () => {
    const custom = searchTransferDuration(productionEphemeris, {
      departureBody: "earth",
      arrivalBody: "mars",
      departureEtSeconds: 947937600,
      configuredMaximumDays: 30,
      planeMode: "plane-change-inclusive",
    });
    expect(custom.horizonDays).toBe(30);
    expect(custom.coarseEvaluationCount).toBe(30);

    const end = productionEphemeris.manifest.coverage.endEtSeconds;
    const nearBoundary = searchBestDepartureDay(productionEphemeris, {
      departureBody: "earth",
      arrivalBody: "mars",
      departureEtSeconds: end - 2 * 86400,
      configuredMaximumDays: 1,
      planeMode: "plane-change-inclusive",
    });
    expect(nearBoundary.candidateCount).toBe(3);
  });

  it("breaks numerical ties by shorter duration and then earlier departure", () => {
    const incumbent = { objectiveKmS: 5, durationDays: 100, departureEtSeconds: 200 };
    expect(isBetterSearchValue({ objectiveKmS: 5 + 5e-10, durationDays: 99, departureEtSeconds: 300 }, incumbent)).toBe(true);
    expect(isBetterSearchValue({ objectiveKmS: 5, durationDays: 100, departureEtSeconds: 100 }, incumbent)).toBe(true);
    expect(isBetterSearchValue({ objectiveKmS: 5, durationDays: 100, departureEtSeconds: 300 }, incumbent)).toBe(false);
  });
});
