export interface CalendarDate {
  year: number;
  month: number;
  day: number;
}

const SECONDS_PER_DAY = 86400;
const UNIX_DAYS_AT_J2000_MIDNIGHT = 10957;

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

export function isValidProlepticGregorianDate(date: CalendarDate): boolean {
  return (
    Number.isInteger(date.year) &&
    Number.isInteger(date.month) &&
    Number.isInteger(date.day) &&
    date.month >= 1 &&
    date.month <= 12 &&
    date.day >= 1 &&
    date.day <= daysInMonth(date.year, date.month)
  );
}

function daysSinceUnixEpoch(date: CalendarDate): number {
  let year = date.year;
  const month = date.month;
  year -= month <= 2 ? 1 : 0;
  const era = Math.floor(year / 400);
  const yearOfEra = year - era * 400;
  const shiftedMonth = month + (month > 2 ? -3 : 9);
  const dayOfYear = Math.floor((153 * shiftedMonth + 2) / 5) + date.day - 1;
  const dayOfEra =
    yearOfEra * 365 +
    Math.floor(yearOfEra / 4) -
    Math.floor(yearOfEra / 100) +
    dayOfYear;
  return era * 146097 + dayOfEra - 719468;
}

export function calendarDateTdbToEtSeconds(date: CalendarDate): number {
  if (!isValidProlepticGregorianDate(date)) {
    throw new RangeError("Invalid proleptic Gregorian date");
  }

  const daysFromJ2000Midnight =
    daysSinceUnixEpoch(date) - UNIX_DAYS_AT_J2000_MIDNIGHT;
  return daysFromJ2000Midnight * SECONDS_PER_DAY - SECONDS_PER_DAY / 2;
}
