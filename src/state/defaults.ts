import type { CelestialBodyId } from "../domain/bodies";

export const CALCULATION_MODEL = "lambert-bary100k-v1" as const;
export const DE442_START_DATE = {
  year: 1549,
  month: 12,
  day: 31,
} as const;
export const DE442_END_DATE = {
  year: 2650,
  month: 1,
  day: 25,
} as const;

export type Precision = "standard" | "extended";

export interface CalculationState {
  from: CelestialBodyId;
  to: CelestialBodyId;
  year: number;
  month: number;
  day: number;
  maxDays: number;
  planeChange: boolean;
  lowDeltaV: boolean;
  precision: Precision;
  model: typeof CALCULATION_MODEL;
}
function calendarKey(year: number, month: number, day: number): number {
  return year * 10_000 + month * 100 + day;
}

export function createDefaultCalculationState(
  now: Date = new Date(),
): CalculationState {
  let year = now.getUTCFullYear();
  let month = now.getUTCMonth() + 1;
  let day = 15;

  const currentKey = calendarKey(year, month, day);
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

  if (currentKey < firstKey) {
    ({ year, month, day } = DE442_START_DATE);
  } else if (currentKey > lastKey) {
    ({ year, month, day } = DE442_END_DATE);
  }

  return {
    from: "earth",
    to: "mars",
    year,
    month,
    day,
    maxDays: 720,
    planeChange: true,
    lowDeltaV: false,
    precision: "standard",
    model: CALCULATION_MODEL,
  };
}
