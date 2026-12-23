/** A stand-in for Google's servers. */

import { vi } from "vitest";

type Json = Record<string, any>;

export interface Call {
  url: URL;
  method: string;
  token: string | null;
  body: any;
}

/** Answers every fetch with `answer` and returns the calls made. */
export function fakeGoogle(answer: (call: Call) => Json | Response): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const body = init.body;
    const call: Call = {
      url: new URL(input),
      method: init.method ?? "GET",
      token: new Headers(init.headers).get("authorization"),
      body:
        typeof body === "string"
          ? JSON.parse(body)
          : Object.fromEntries((body as URLSearchParams) ?? []),
    };
    calls.push(call);
    const result = answer(call);
    return result instanceof Response ? result : Response.json(result);
  });
  return calls;
}

export function refusal(status: number, reason?: string, message = "refused"): Response {
  const error = { message, details: reason ? [{ reason }] : [] };
  return Response.json({ error }, { status });
}

export const civil = (day: string) => {
  const [year, month, date] = day.split("-").map(Number);
  return { year, month, day: date };
};

/** An eight-hour sleep ending at 7 AM, on a clock seven hours behind UTC. */
export function sleepEnding(
  day: string,
  minutesAsleep: number,
  metadata: Json = { mainSleep: true },
) {
  return {
    sleep: {
      interval: {
        startTime: new Date(Date.parse(`${day}T14:00:00Z`) - 8 * 3_600_000).toISOString(),
        endTime: `${day}T14:00:00Z`,
        startUtcOffset: "-25200s",
        endUtcOffset: "-25200s",
      },
      metadata,
      summary: {
        minutesAsleep: String(minutesAsleep),
        stagesSummary: [
          { type: "DEEP", minutes: "80" },
          { type: "AWAKE", minutes: "30" },
        ],
      },
    },
  };
}
