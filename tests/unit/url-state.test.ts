import { describe, expect, it } from "vitest";

import {
  CALCULATION_MODEL,
  createDefaultCalculationState,
} from "../../src/state/defaults";
import {
  parseCalculationState,
  serializeCalculationState,
} from "../../src/state/url-state";

const now = new Date("2032-09-20T12:00:00.000Z");

describe("parseCalculationState", () => {
  it("loads approved defaults from an empty query", () => {
    expect(parseCalculationState("", now)).toEqual({
      state: createDefaultCalculationState(now),
      hadInvalidValues: false,
    });
  });

  it("normalizes an omitted day to 15 without starting derived work", () => {
    const parsed = parseCalculationState(
      "?from=venus&to=pluto&year=2040&month=2",
      now,
    );

    expect(parsed.state.day).toBe(15);
    expect(parsed.state.from).toBe("venus");
    expect(parsed.state.to).toBe("pluto");
    expect(parsed).not.toHaveProperty("bestDayResult");
  });

  it("parses every canonical result-affecting setting", () => {
    const parsed = parseCalculationState(
      `?from=venus&to=pluto&year=2040&month=2&day=29&maxDays=1440&planeChange=0&lowDeltaV=1&precision=extended&model=${CALCULATION_MODEL}`,
      now,
    );

    expect(parsed).toEqual({
      state: {
        from: "venus",
        to: "pluto",
        year: 2040,
        month: 2,
        day: 29,
        maxDays: 1440,
        planeChange: false,
        lowDeltaV: true,
        precision: "extended",
        model: CALCULATION_MODEL,
      },
      hadInvalidValues: false,
    });
  });

  it("replaces invalid recognized values and reports a notice flag", () => {
    const parsed = parseCalculationState(
      "?from=ceres&to=mars&year=nope&month=13&day=0&maxDays=0&planeChange=yes&lowDeltaV=2&precision=exact&model=future-v9",
      now,
    );

    expect(parsed).toEqual({
      state: createDefaultCalculationState(now),
      hadInvalidValues: true,
    });
  });

  it("rejects impossible dates and dates outside exact DE442 coverage", () => {
    expect(parseCalculationState("?year=2031&month=2&day=29", now)).toMatchObject({
      state: { year: 2031, month: 2, day: 15 },
      hadInvalidValues: true,
    });
    expect(
      parseCalculationState("?year=1549&month=12&day=30", now),
    ).toMatchObject({
      state: { year: 2032, month: 9, day: 15 },
      hadInvalidValues: true,
    });
    expect(
      parseCalculationState("?year=2650&month=1&day=26", now),
    ).toMatchObject({
      state: { year: 2032, month: 9, day: 15 },
      hadInvalidValues: true,
    });
  });

  it("accepts both exact DE442 boundary dates", () => {
    expect(
      parseCalculationState("?year=1549&month=12&day=31", now).state,
    ).toMatchObject({ year: 1549, month: 12, day: 31 });
    expect(
      parseCalculationState("?year=2650&month=1&day=25", now).state,
    ).toMatchObject({ year: 2650, month: 1, day: 25 });
  });

  it("ignores unknown and derived-session parameters", () => {
    expect(
      parseCalculationState("?futureOption=1&bestDayOffset=12", now),
    ).toEqual({
      state: createDefaultCalculationState(now),
      hadInvalidValues: false,
    });
  });

  it("falls back to the default route when both endpoints are equal", () => {
    expect(parseCalculationState("?from=venus&to=venus", now)).toEqual({
      state: createDefaultCalculationState(now),
      hadInvalidValues: true,
    });
  });
});

describe("serializeCalculationState", () => {
  it("always preserves calendar and model meaning while omitting stable defaults", () => {
    const state = createDefaultCalculationState(now);

    expect(serializeCalculationState(state, now)).toBe(
      `?year=2032&month=9&model=${CALCULATION_MODEL}`,
    );
  });

  it("uses a stable parameter order and round-trips custom state", () => {
    const state = {
      from: "venus" as const,
      to: "pluto" as const,
      year: 2040,
      month: 2,
      day: 29,
      maxDays: 1440,
      planeChange: false,
      lowDeltaV: true,
      precision: "extended" as const,
      model: CALCULATION_MODEL,
    };

    const search = serializeCalculationState(state, now);

    expect(search).toBe(
      `?from=venus&to=pluto&year=2040&month=2&day=29&maxDays=1440&planeChange=0&lowDeltaV=1&precision=extended&model=${CALCULATION_MODEL}`,
    );
    expect(parseCalculationState(search, now).state).toEqual(state);
  });
});
