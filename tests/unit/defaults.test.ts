import { describe, expect, it } from "vitest";

import {
  CALCULATION_MODEL,
  createDefaultCalculationState,
} from "../../src/state/defaults";

describe("createDefaultCalculationState", () => {
  it("centralizes every approved calculation default", () => {
    const state = createDefaultCalculationState(
      new Date("2032-09-20T23:45:00.000Z"),
    );

    expect(state).toEqual({
      from: "earth",
      to: "mars",
      year: 2032,
      month: 9,
      day: 15,
      maxDays: 720,
      planeChange: true,
      lowDeltaV: false,
      precision: "standard",
      model: CALCULATION_MODEL,
    });
  });

  it("uses UTC rather than the host timezone", () => {
    const state = createDefaultCalculationState(
      new Date("2030-01-01T00:15:00.000+14:00"),
    );

    expect(state.year).toBe(2029);
    expect(state.month).toBe(12);
  });

  it("returns independent state objects", () => {
    const first = createDefaultCalculationState(new Date("2032-09-01Z"));
    const second = createDefaultCalculationState(new Date("2032-09-01Z"));

    expect(first).not.toBe(second);
  });
});
