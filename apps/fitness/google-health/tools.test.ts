import { Client } from "@modelcontextprotocol/client";
import { InMemoryTransport, McpServer } from "@modelcontextprotocol/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { addDays } from "./dates";
import { registerHealthTools, type HealthOptions } from "./tools";
import { type Call, civil, fakeGoogle, refusal, sleepEnding } from "./fake-google";

const TODAY = "2026-12-22";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-23T05:00:00Z") });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function connect(options: Partial<HealthOptions> = {}): Promise<Client> {
  const server = new McpServer({ name: "test", version: "1" });
  registerHealthTools(server, {
    googleToken: async () => "token",
    link: "https://app.test/connect",
    timeZone: "America/Denver",
    wait: async () => {},
    ...options,
  });
  const [ours, theirs] = InMemoryTransport.createLinkedPair();
  await server.connect(theirs);
  const client = new Client({ name: "test", version: "1" });
  await client.connect(ours);
  return client;
}

async function call(name: string, args = {}, options: Partial<HealthOptions> = {}) {
  const client = await connect(options);
  const result: any = await client.callTool({ name, arguments: args });
  const { text } = result.content[0];
  return result.isError ? { error: text } : JSON.parse(text);
}

const typeOf = ({ url }: Call) => url.pathname.match(/dataTypes\/([^/]+)/)?.[1] ?? "";

test("every tool is read-only", async () => {
  const { tools } = await (await connect()).listTools();
  expect(tools.map((tool) => tool.name)).toEqual([
    "health_readiness",
    "health_sleep",
    "health_hrv",
    "health_resting_heart_rate",
    "health_activity",
    "health_workouts",
  ]);
  expect(tools.every((tool) => tool.annotations?.readOnlyHint)).toBe(true);
});

test("nights are on the wearer's clock, and naps are not the main sleep", async () => {
  const calls = fakeGoogle(({ url }) =>
    url.searchParams.has("pageToken")
      ? { dataPoints: [sleepEnding("2026-12-21", 400, {})] }
      : {
          dataPoints: [sleepEnding(TODAY, 420), sleepEnding(TODAY, 60, { nap: true })],
          nextPageToken: "more",
        },
  );
  const { nights, start, end } = await call("health_sleep");
  expect([start, end]).toEqual(["2026-12-16", TODAY]);
  expect(nights.map((n: any) => [n.night_ending, n.main_sleep])).toEqual([
    ["2026-12-21", true],
    [TODAY, true],
    [TODAY, false],
  ]);
  expect(nights[1]).toEqual({
    night_ending: TODAY,
    start: "2026-12-21 23:00",
    end: "2026-12-22 07:00",
    main_sleep: true,
    asleep_min: 420,
    in_bed_min: 480,
    efficiency_pct: 88,
    stages_min: { deep: 80, awake: 30 },
  });
  expect(calls[0].url.searchParams.get("filter")).toBe(
    'sleep.interval.civil_end_time >= "2026-12-16" AND ' +
      'sleep.interval.civil_end_time < "2026-12-23"',
  );
});

test("activity joins daily totals, within Google's limits on range", async () => {
  const totals: Record<string, object> = {
    steps: { steps: { countSum: "8000" } },
    distance: { distance: { millimetersSum: "6123456" } },
    "active-minutes": {
      activeMinutes: {
        activeMinutesRollupByActivityLevel: [{ activityLevel: "VIGOROUS", activeMinutesSum: "25" }],
      },
    },
    "active-energy-burned": { activeEnergyBurned: { kcalSum: 510.4 } },
  };
  const calls = fakeGoogle((request) => {
    const total = totals[typeOf(request)];
    return total
      ? { rollupDataPoints: [{ civilStartTime: { date: civil(TODAY) }, ...total }] }
      : {};
  });
  const { days } = await call("health_activity", { start_date: "2026-12-01" });
  expect(days).toEqual([
    {
      date: TODAY,
      steps: { countSum: 8000 },
      distance: { KmSum: 6.12 },
      active_min: { vigorous: 25 },
      active_calories: 510,
      total_calories: null,
    },
  ]);
  const ranges = (type: string) => calls.filter((c) => typeOf(c) === type).map((c) => c.body.range);
  expect(ranges("steps")).toEqual([
    { start: { date: civil("2026-12-01") }, end: { date: civil("2026-12-23") } },
  ]);
  expect(ranges("total-calories")).toEqual([
    { start: { date: civil("2026-12-01") }, end: { date: civil("2026-12-15") } },
    { start: { date: civil("2026-12-15") }, end: { date: civil("2026-12-23") } },
  ]);
});

test("workouts carry distance, heart rate and zones", async () => {
  fakeGoogle(() => ({
    dataPoints: [
      {
        exercise: {
          exerciseType: "RUNNING",
          displayName: "Run",
          activeDuration: "1800s",
          interval: {
            startTime: "2026-12-22T14:00:00Z",
            endTime: "2026-12-22T14:35:00Z",
            startUtcOffset: "-25200s",
            endUtcOffset: "-25200s",
          },
          metricsSummary: {
            distanceMillimeters: 5000000,
            averageHeartRateBeatsPerMinute: "150",
            caloriesKcal: 401.6,
            heartRateZoneDurations: { lightTime: "300s", vigorousTime: "1500s" },
          },
        },
      },
    ],
  }));
  const { workouts } = await call("health_workouts");
  expect(workouts).toEqual([
    {
      start: "2026-12-22 07:00",
      end: "2026-12-22 07:35",
      type: "RUNNING",
      name: "Run",
      active_min: 30,
      distance_km: 5,
      avg_hr_bpm: 150,
      calories_kcal: 402,
      hr_zone_min: { light: 5, moderate: 0, vigorous: 25, peak: 0 },
    },
  ]);
});

/** Ten ordinary days, then today's readings. */
function history(today: { hrv?: number; resting?: number; asleep?: number }) {
  const days = Array.from({ length: 10 }, (_, i) => addDays(TODAY, i - 10));
  const rows = (usual: number, last: number | undefined) => [
    ...days.map((day): [string, number] => [day, usual]),
    ...(last === undefined ? [] : [[TODAY, last] as [string, number]]),
  ];
  fakeGoogle((request) => {
    const type = typeOf(request);
    if (type === "sleep") {
      return { dataPoints: rows(450, today.asleep).map(([day, min]) => sleepEnding(day, min)) };
    }
    if (type === "daily-resting-heart-rate") {
      return {
        dataPoints: rows(55, today.resting).map(([day, bpm]) => ({
          dailyRestingHeartRate: { date: civil(day), beatsPerMinute: String(bpm) },
        })),
      };
    }
    return {
      dataPoints: rows(50, today.hrv).map(([day, ms]) => ({
        dailyHeartRateVariability: {
          date: civil(day),
          averageHeartRateVariabilityMilliseconds: ms,
        },
      })),
    };
  });
}

test.each([
  [{ hrv: 50, resting: 55, asleep: 450 }, "hard_ok", "high"],
  [{ hrv: 40, resting: 55, asleep: 450 }, "easy", "high"],
  [{ hrv: 40, resting: 60, asleep: 450 }, "rest", "high"],
  [{ hrv: 50, resting: 55, asleep: 300 }, "easy", "high"],
  [{ hrv: 50, resting: 55 }, "unknown", "medium"],
  [{}, "unknown", "low"],
])("readiness for %o is %s", async (today, verdict, confidence) => {
  history(today);
  expect(await call("health_readiness")).toMatchObject({ date: TODAY, verdict, confidence });
});

test("a refused token is replaced once", async () => {
  fakeGoogle(({ token }) => (token === "Bearer old" ? refusal(401) : {}));
  const googleToken = async (rejected?: string) => (rejected === "old" ? "new" : "old");
  expect((await call("health_hrv", {}, { googleToken })).days).toEqual([]);
});

test("errors say what to do, with the link that fixes them", async () => {
  for (const answer of [
    () => refusal(401),
    () => refusal(400, "ACCOUNT_NOT_LINKED"),
    () => refusal(403, "ACCESS_TOKEN_SCOPE_INSUFFICIENT"),
  ]) {
    fakeGoogle(answer);
    expect((await call("health_hrv", {})).error).toMatch(/sign in.*https:\/\/app\.test\/connect$/i);
  }
  fakeGoogle(() => refusal(403, "SERVICE_DISABLED", "The API is off."));
  expect((await call("health_hrv", {})).error).toBe("Google Health: The API is off.");
});

test("an error from getting a token reaches Claude unchanged", async () => {
  const googleToken = async () => {
    throw new Error("Sign in at https://app.test/connect");
  };
  expect((await call("health_hrv", {}, { googleToken })).error).toBe(
    "Sign in at https://app.test/connect",
  );
});

test("a busy Google is retried", async () => {
  let failures = 2;
  fakeGoogle(() => (failures-- > 0 ? refusal(503) : {}));
  expect((await call("health_hrv")).days).toEqual([]);
});

test("bad dates are refused", async () => {
  for (const args of [
    { start_date: "2026-02-30" },
    { start_date: "yesterday" },
    { start_date: "2026-12-23" },
    { start_date: "2026-01-01" },
  ]) {
    expect(await call("health_sleep", args)).toHaveProperty("error");
  }
});
