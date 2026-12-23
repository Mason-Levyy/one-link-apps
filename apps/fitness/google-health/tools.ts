/** The health_* tools: read-only Fitbit data, through Google Health. */

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import { HealthClient, type HealthClientOptions } from "./client";
import { addDays, resolveRange, todayIn, type Range } from "./dates";
import { assess } from "./readiness";
import { activityDay, daily, nights, number, workout } from "./records";

const BASELINE_DAYS = 28;
const ACTIVITY_TYPES = [
  "steps",
  "distance",
  "active-minutes",
  "active-energy-burned",
  "total-calories",
];
const RANGE = {
  start_date: z.string().optional().describe("First day, YYYY-MM-DD"),
  end_date: z.string().optional().describe("Last day, YYYY-MM-DD. Default: today"),
};

type Json = Record<string, any>;

export interface HealthOptions extends HealthClientOptions {
  /** IANA name, such as America/Denver. It decides which day "today" is. */
  timeZone: string;
}

/** Errors thrown while a tool runs reach Claude as the tool's error text. */
export function registerHealthTools(server: McpServer, options: HealthOptions): void {
  for (const tool of healthTools(new HealthClient(options), options.timeZone)) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: z.object(tool.shape),
        annotations: { readOnlyHint: true },
      },
      async (args) => ({
        content: [{ type: "text", text: JSON.stringify(await tool.run(args)) }],
      }),
    );
  }
}

interface HealthTool {
  name: string;
  title: string;
  description: string;
  shape: z.ZodRawShape;
  run(args: Json): Promise<Json>;
}

function healthTools(client: HealthClient, timeZone: string): HealthTool[] {
  const today = () => todayIn(timeZone);

  const sleep = async (range: Range) => nights(await client.points("sleep", range));
  const hrv = async (range: Range) =>
    daily(await client.points("daily-heart-rate-variability", range), "rmssd_ms", (r) =>
      number(r.averageHeartRateVariabilityMilliseconds, 1),
    );
  const restingHr = async (range: Range) =>
    daily(await client.points("daily-resting-heart-rate", range), "resting_hr_bpm", (r) =>
      number(r.beatsPerMinute),
    );

  function ranged(
    tool: Omit<HealthTool, "shape" | "run">,
    limits: { days: number; most: number },
    read: (range: Range) => Promise<Json>,
  ): HealthTool {
    return {
      ...tool,
      description: `${tool.description} Default: the last ${limits.days} days.`,
      shape: RANGE,
      async run(args) {
        const range = resolveRange(args, today(), limits);
        return { ...range, ...(await read(range)) };
      },
    };
  }

  return [
    {
      name: "health_readiness",
      title: "Readiness",
      description:
        "Whether to train hard today: hard_ok, easy, rest or unknown, with reasons. " +
        "Compares HRV and resting heart rate with the last 28 days and last night's " +
        "sleep with the usual. Needs a week of history. Not medical advice.",
      shape: { date: z.string().optional().describe("YYYY-MM-DD. Default: today") },
      async run(args) {
        const { end: date } = resolveRange({ end_date: args.date }, today(), {
          days: 1,
          most: 1,
        });
        const range = { start: addDays(date, -BASELINE_DAYS), end: date };
        const [variability, resting, slept] = await Promise.all([
          hrv(range),
          restingHr(range),
          sleep(range),
        ]);
        const measure = (rows: Array<{ date: string; value: number | null }>) => ({
          today: rows.find((row) => row.date === date)?.value ?? null,
          before: rows.flatMap((row) => (row.date < date && row.value !== null ? [row.value] : [])),
        });
        return {
          date,
          ...assess({
            hrv: measure(variability.map((d) => ({ date: d.date, value: d.rmssd_ms }))),
            restingHr: measure(resting.map((d) => ({ date: d.date, value: d.resting_hr_bpm }))),
            sleep: measure(
              slept
                .filter((n) => n.main_sleep)
                .map((n) => ({ date: n.night_ending, value: n.asleep_min })),
            ),
          }),
        };
      },
    },
    ranged(
      {
        name: "health_sleep",
        title: "Sleep",
        description:
          "Each sleep: bed and wake times, minutes asleep, efficiency and stages. A " +
          "night is dated by the morning it ended. main_sleep is false for naps.",
      },
      { days: 7, most: 90 },
      async (range) => ({ nights: await sleep(range) }),
    ),
    ranged(
      {
        name: "health_hrv",
        title: "Heart rate variability",
        description: "Nightly heart rate variability (RMSSD, in milliseconds).",
      },
      { days: 14, most: 90 },
      async (range) => ({ days: await hrv(range) }),
    ),
    ranged(
      {
        name: "health_resting_heart_rate",
        title: "Resting heart rate",
        description: "Daily resting heart rate.",
      },
      { days: 14, most: 90 },
      async (range) => ({ days: await restingHr(range) }),
    ),
    ranged(
      {
        name: "health_activity",
        title: "Activity",
        description:
          "Daily steps, distance, active minutes by intensity, and active and total " +
          "calories. Today's totals run up to the last sync.",
      },
      { days: 7, most: 31 },
      async (range) => {
        const totals = await Promise.all(
          ACTIVITY_TYPES.map((type) => client.dailyTotals(type, range)),
        );
        const dates = new Set(totals.flatMap((byDay) => [...byDay.keys()]));
        return {
          days: [...dates]
            .sort()
            .map((date) =>
              activityDay(
                date,
                Object.fromEntries(
                  ACTIVITY_TYPES.map((type, index) => [type, totals[index].get(date)]),
                ),
              ),
            ),
        };
      },
    ),
    ranged(
      {
        name: "health_workouts",
        title: "Workouts",
        description:
          "Workouts, with duration, distance, average heart rate, calories and minutes " +
          "in each heart rate zone. Fitbit also logs longer walks by itself, so a " +
          "WALKING entry may not be a workout.",
      },
      { days: 14, most: 90 },
      async (range) => ({
        workouts: (await client.points("exercise", range))
          .map(workout)
          .sort((a, b) => a.start.localeCompare(b.start)),
      }),
    ),
  ];
}
