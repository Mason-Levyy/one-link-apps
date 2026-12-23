/** Days are YYYY-MM-DD strings throughout, as Google and the tools use them. */

const DAY_MS = 24 * 60 * 60 * 1000;

export interface CivilDate {
  year: number;
  month: number;
  day: number;
}

export function addDays(day: string, count: number): string {
  return new Date(Date.parse(day) + count * DAY_MS).toISOString().slice(0, 10);
}

export function daysBetween(first: string, last: string): number {
  return Math.round((Date.parse(last) - Date.parse(first)) / DAY_MS);
}

export function todayIn(timeZone: string, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(now);
}

export function toCivil(day: string): CivilDate {
  const [year, month, dayOfMonth] = day.split("-").map(Number);
  return { year, month, day: dayOfMonth };
}

export function fromCivil({ year, month, day }: CivilDate): string {
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
}

/** Google writes durations as "1800s". */
export function seconds(duration: string | undefined): number {
  return Number.parseFloat(duration ?? "0");
}

/** "YYYY-MM-DD HH:MM" on the wearer's own clock at the time. */
export function wallClock(instant: string, utcOffset: string | undefined): string {
  const local = new Date(Date.parse(instant) + seconds(utcOffset) * 1000);
  return local.toISOString().slice(0, 16).replace("T", " ");
}

export interface Range {
  start: string;
  end: string;
}

export function resolveRange(
  { start_date, end_date }: { start_date?: string; end_date?: string },
  today: string,
  { days, most }: { days: number; most: number },
): Range {
  const end = end_date ?? today;
  const start = start_date ?? addDays(end, 1 - days);
  for (const day of [start, end]) {
    if (Number.isNaN(Date.parse(day)) || addDays(day, 0) !== day) {
      throw new Error(`${day} is not a date. Use YYYY-MM-DD.`);
    }
  }
  const length = daysBetween(start, end) + 1;
  if (length < 1) throw new Error("start_date must not be after end_date.");
  if (length > most) throw new Error(`Ask for at most ${most} days at once.`);
  return { start, end };
}
