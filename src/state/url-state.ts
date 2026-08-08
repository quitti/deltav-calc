import { isCelestialBodyId } from "../domain/bodies";
import {
  CALCULATION_MODEL,
  DE442_END_DATE,
  DE442_START_DATE,
  createDefaultCalculationState,
  type CalculationState,
  type Precision,
} from "./defaults";

export interface ParsedCalculationState {
  state: CalculationState;
  hadInvalidValues: boolean;
}

const MILLISECONDS_PER_DAY = 86_400_000;
const MAX_TRANSFER_DAYS = Math.floor(
  (Date.UTC(
    DE442_END_DATE.year,
    DE442_END_DATE.month - 1,
    DE442_END_DATE.day,
  ) -
    Date.UTC(
      DE442_START_DATE.year,
      DE442_START_DATE.month - 1,
      DE442_START_DATE.day,
    )) /
    MILLISECONDS_PER_DAY,
);

function calendarKey(year: number, month: number, day: number): number {
  return year * 10_000 + month * 100 + day;
}

function isIntegerText(value: string): boolean {
  return /^\d+$/.test(value);
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return leapYear ? 29 : 28;
  }

  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

function isWithinCoverage(year: number, month: number, day: number): boolean {
  const key = calendarKey(year, month, day);
  const firstKey = calendarKey(
    DE442_START_DATE.year,
    DE442_START_DATE.month,
    DE442_START_DATE.day,
  );
  const lastKey = calendarKey(
    DE442_END_DATE.year,
    DE442_END_DATE.month,
    DE442_END_DATE.day,
  );

  return key >= firstKey && key <= lastKey;
}

export function parseCalculationState(
  search: string,
  now: Date = new Date(),
): ParsedCalculationState {
  const defaults = createDefaultCalculationState(now);
  const state: CalculationState = { ...defaults };
  const params = new URLSearchParams(search);
  let hadInvalidValues = false;

  const from = params.get("from");
  if (from !== null) {
    if (isCelestialBodyId(from)) {
      state.from = from;
    } else {
      hadInvalidValues = true;
    }
  }

  const to = params.get("to");
  if (to !== null) {
    if (isCelestialBodyId(to)) {
      state.to = to;
    } else {
      hadInvalidValues = true;
    }
  }

  const parseInteger = (
    key: string,
    fallback: number,
    minimum: number,
    maximum: number,
  ): number => {
    const value = params.get(key);
    if (value === null) {
      return fallback;
    }

    if (!isIntegerText(value)) {
      hadInvalidValues = true;
      return fallback;
    }

    const parsed = Number(value);
    if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > maximum) {
      hadInvalidValues = true;
      return fallback;
    }

    return parsed;
  };

  state.year = parseInteger(
    "year",
    defaults.year,
    DE442_START_DATE.year,
    DE442_END_DATE.year,
  );
  state.month = parseInteger("month", defaults.month, 1, 12);
  state.day = parseInteger("day", defaults.day, 1, 31);

  if (state.day > daysInMonth(state.year, state.month)) {
    state.day = defaults.day;
    hadInvalidValues = true;
  }

  if (!isWithinCoverage(state.year, state.month, state.day)) {
    state.year = defaults.year;
    state.month = defaults.month;
    state.day = defaults.day;
    hadInvalidValues = true;
  }

  state.maxDays = parseInteger(
    "maxDays",
    defaults.maxDays,
    1,
    MAX_TRANSFER_DAYS,
  );

  const parseBoolean = (key: string, fallback: boolean): boolean => {
    const value = params.get(key);
    if (value === null) {
      return fallback;
    }
    if (value === "1") {
      return true;
    }
    if (value === "0") {
      return false;
    }

    hadInvalidValues = true;
    return fallback;
  };

  state.planeChange = parseBoolean("planeChange", defaults.planeChange);
  state.lowDeltaV = parseBoolean("lowDeltaV", defaults.lowDeltaV);

  const precision = params.get("precision");
  if (precision !== null) {
    if (precision === "standard" || precision === "extended") {
      state.precision = precision satisfies Precision;
    } else {
      hadInvalidValues = true;
    }
  }

  const model = params.get("model");
  if (model !== null && model !== CALCULATION_MODEL) {
    hadInvalidValues = true;
  }

  if (state.from === state.to) {
    state.from = defaults.from;
    state.to = defaults.to;
    hadInvalidValues = true;
  }

  return { state, hadInvalidValues };
}

export function serializeCalculationState(
  state: CalculationState,
  now: Date = new Date(),
): string {
  const defaults = createDefaultCalculationState(now);
  const params = new URLSearchParams();

  if (state.from !== defaults.from) {
    params.set("from", state.from);
  }
  if (state.to !== defaults.to) {
    params.set("to", state.to);
  }

  params.set("year", String(state.year));
  params.set("month", String(state.month));

  if (state.day !== defaults.day) {
    params.set("day", String(state.day));
  }
  if (state.maxDays !== defaults.maxDays) {
    params.set("maxDays", String(state.maxDays));
  }
  if (state.planeChange !== defaults.planeChange) {
    params.set("planeChange", state.planeChange ? "1" : "0");
  }
  if (state.lowDeltaV !== defaults.lowDeltaV) {
    params.set("lowDeltaV", state.lowDeltaV ? "1" : "0");
  }
  if (state.precision !== defaults.precision) {
    params.set("precision", state.precision);
  }

  params.set("model", state.model);

  return `?${params.toString()}`;
}
