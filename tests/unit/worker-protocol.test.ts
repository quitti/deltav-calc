import { describe, expect, it } from "vitest";

import { TransferFailure } from "../../src/orbital/failures";
import { searchBestDepartureDayAsync } from "../../src/orbital/transfer-search";
import { isCalculationWorkerRequest } from "../../src/worker/protocol";
import { productionEphemeris } from "../helpers/production-ephemeris";

describe("calculation worker contract", () => {
  it("accepts versioned calculation, best-day, and cancellation messages", () => {
    const input = {
      departureBody: "earth",
      arrivalBody: "mars",
      departureEtSeconds: 947937600,
      configuredMaximumDays: 720,
      planeMode: "plane-change-inclusive",
    };
    expect(isCalculationWorkerRequest({ type: "calculate", requestId: "1", input, includeLowDeltaV: false })).toBe(true);
    expect(isCalculationWorkerRequest({ type: "best-day", requestId: "2", input })).toBe(true);
    expect(isCalculationWorkerRequest({ type: "cancel", requestId: "3", targetRequestId: "2" })).toBe(true);
    expect(isCalculationWorkerRequest({ type: "calculate", requestId: 1, input })).toBe(false);
  });

  it("reports progress and yields so a best-day search can be cancelled", async () => {
    let cancelled = false;
    const progress: number[] = [];
    const promise = searchBestDepartureDayAsync(
      productionEphemeris,
      {
        departureBody: "earth",
        arrivalBody: "mars",
        departureEtSeconds: 947937600,
        configuredMaximumDays: 720,
        planeMode: "plane-change-inclusive",
      },
      (completed) => progress.push(completed),
      () => cancelled,
      async () => { cancelled = true; },
    );
    await expect(promise).rejects.toEqual(
      expect.objectContaining<Partial<TransferFailure>>({ code: "cancelled" }),
    );
    expect(progress).toEqual([1]);
  });
});
