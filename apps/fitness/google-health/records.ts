/** Google Health's records as the compact ones the tools return. */

import { fromCivil, seconds, wallClock } from "./dates";

type Json = Record<string, any>;

const MM_PER_KM = 1_000_000;

/** int64 values arrive as strings. */
export function number(value: unknown, digits = 0): number | null {
  if (value === undefined || value === null) return null;
  const scale = 10 ** digits;
  return Math.round(Number(value) * scale) / scale;
}

const minutes = (duration: string | undefined) => Math.round(seconds(duration) / 60);

function span(interval: Json): { start: string; end: string } {
  return {
    start: wallClock(interval.startTime, interval.startUtcOffset),
    end: wallClock(interval.endTime, interval.endUtcOffset),
  };
}

export interface Night {
  night_ending: string;
  start: string;
  end: string;
  main_sleep: boolean;
  asleep_min: number;
  in_bed_min: number;
  efficiency_pct: number | null;
  stages_min: { deep?: number; rem?: number; light?: number; awake?: number };
}

function night(sleep: Json): Night {
  const { start, end } = span(sleep.interval);
  const inBed = Math.round(
    (Date.parse(sleep.interval.endTime) - Date.parse(sleep.interval.startTime)) / 60_000,
  );
  const asleep = Number(sleep.summary.minutesAsleep ?? 0);
  const stages = (sleep.summary.stagesSummary ?? []).map((stage: Json) => [
    stage.type.toLowerCase(),
    Number(stage.minutes ?? 0),
  ]);
  return {
    night_ending: end.slice(0, 10),
    start,
    end,
    main_sleep: sleep.metadata?.mainSleep === true,
    asleep_min: asleep,
    in_bed_min: inBed,
    efficiency_pct: inBed > 0 ? Math.round((100 * asleep) / inBed) : null,
    stages_min: Object.fromEntries(stages),
  };
}

/** Oldest first. Where Google marked no main sleep for a day, the longest one
 * that isn't a nap stands in. */
export function nights(sleeps: Json[]): Night[] {
  const read = sleeps
    .filter((sleep) => sleep.summary)
    .map((sleep) => ({ record: night(sleep), nap: sleep.metadata?.nap === true }));
  const marked = new Set(
    read.filter(({ record }) => record.main_sleep).map(({ record }) => record.night_ending),
  );
  const longest = new Map<string, Night>();
  for (const { record, nap } of read) {
    if (nap || marked.has(record.night_ending)) continue;
    const best = longest.get(record.night_ending);
    if (!best || record.asleep_min > best.asleep_min) {
      longest.set(record.night_ending, record);
    }
  }
  for (const record of longest.values()) record.main_sleep = true;
  return read.map(({ record }) => record).sort((a, b) => a.end.localeCompare(b.end));
}

export function workout(exercise: Json) {
  const metrics = exercise.metricsSummary ?? {};
  const zones = metrics.heartRateZoneDurations;
  const { startTime, endTime } = exercise.interval;
  const elapsed = (Date.parse(endTime) - Date.parse(startTime)) / 1000;
  const distance = metrics.distanceMillimeters;
  return {
    ...span(exercise.interval),
    type: exercise.exerciseType as string,
    name: (exercise.displayName ?? null) as string | null,
    active_min: Math.round((seconds(exercise.activeDuration) || elapsed) / 60),
    distance_km: distance ? number(distance / MM_PER_KM, 2) : null,
    avg_hr_bpm: number(metrics.averageHeartRateBeatsPerMinute),
    calories_kcal: number(metrics.caloriesKcal),
    hr_zone_min: zones
      ? {
          light: minutes(zones.lightTime),
          moderate: minutes(zones.moderateTime),
          vigorous: minutes(zones.vigorousTime),
          peak: minutes(zones.peakTime),
        }
      : null,
  };
}

/** Daily records of one number each, oldest first. */
export function daily<Name extends string>(
  records: Json[],
  name: Name,
  value: (record: Json) => number | null,
) {
  return records
    .map((record) => ({ date: fromCivil(record.date), [name]: value(record) }))
    .sort((a, b) => String(a.date).localeCompare(String(b.date))) as Array<
    { date: string } & Record<Name, number | null>
  >;
}

export function activityDay(date: string, totals: Record<string, Json | undefined>) {
  const levels = totals["active-minutes"]?.activeMinutesRollupByActivityLevel ?? [];
  const distance = totals.distance?.millimetersSum;
  return {
    date,
    steps: { countSum: number(totals.steps?.countSum) },
    distance: { KmSum: distance === undefined ? null : number(distance / MM_PER_KM, 2) },
    active_min: Object.fromEntries(
      levels.map((level: Json) => [
        level.activityLevel.toLowerCase(),
        Number(level.activeMinutesSum ?? 0),
      ]),
    ) as { light?: number; moderate?: number; vigorous?: number },
    active_calories: number(totals["active-energy-burned"]?.kcalSum),
    total_calories: number(totals["total-calories"]?.kcalSum),
  };
}
