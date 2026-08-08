import { describe, expect, it } from "vitest";

import {
  calendarDateFromEtSeconds,
  calendarDateTdbToEtSeconds,
  isValidProlepticGregorianDate,
} from "../../src/domain/time";

describe("proleptic Gregorian TDB dates", () => {
  it("maps the J2000 civil date around the noon epoch", () => {
    expect(calendarDateTdbToEtSeconds({ year: 2000, month: 1, day: 1 })).toBe(
      -43200,
    );
    expect(calendarDateTdbToEtSeconds({ year: 2000, month: 1, day: 2 })).toBe(
      43200,
    );
  });

  it("matches both exact DE442 coverage boundaries", () => {
    expect(calendarDateTdbToEtSeconds({ year: 1549, month: 12, day: 31 })).toBe(
      -14200747200,
    );
    expect(calendarDateTdbToEtSeconds({ year: 2650, month: 1, day: 25 })).toBe(
      20514081600,
    );
  });

  it("uses Gregorian leap-year rules without browser Date", () => {
    expect(isValidProlepticGregorianDate({ year: 2000, month: 2, day: 29 })).toBe(
      true,
    );
    expect(isValidProlepticGregorianDate({ year: 1900, month: 2, day: 29 })).toBe(
      false,
    );
    expect(isValidProlepticGregorianDate({ year: 2004, month: 2, day: 29 })).toBe(
      true,
    );
  });

  it("rejects impossible integer dates", () => {
    expect(() =>
      calendarDateTdbToEtSeconds({ year: 2030, month: 4, day: 31 }),
    ).toThrow("Invalid proleptic Gregorian date");
    expect(() =>
      calendarDateTdbToEtSeconds({ year: 2030, month: 1.5, day: 1 }),
    ).toThrow("Invalid proleptic Gregorian date");
  });
});

describe("calendarDateFromEtSeconds", () => {
  it("round-trips supported historical, leap-day, J2000, and future dates", () => {
    for (const date of [
      { year: 1549, month: 12, day: 31 },
      { year: 2000, month: 1, day: 1 },
      { year: 2028, month: 2, day: 29 },
      { year: 2650, month: 1, day: 25 },
    ]) {
      expect(calendarDateFromEtSeconds(calendarDateTdbToEtSeconds(date))).toEqual(date);
    }
  });
});
