/** Reads the Google Health API (https://developers.google.com/health). */

import { addDays, daysBetween, fromCivil, toCivil, type Range } from "./dates";

const API_URL = "https://health.googleapis.com/v4/users/me";
const TRIES = 3;
const RETRY_MS = 500;
const RETRY_STATUSES = new Set([429, 503, 504]);
const LONGEST_ROLLUP = 90;
const SHORT_ROLLUPS = new Set(["active-minutes", "total-calories"]);
const LONGEST_SHORT_ROLLUP = 14;

/** What each data type is filtered by. A night belongs to the day it ends. */
const TIME_FIELDS = {
  sleep: "interval.civil_end_time",
  exercise: "interval.civil_start_time",
  "daily-heart-rate-variability": "date",
  "daily-resting-heart-rate": "date",
} as const;

export type PointType = keyof typeof TIME_FIELDS;
type Json = Record<string, any>;

/** "daily-resting-heart-rate" is dailyRestingHeartRate in a response. */
function fieldOf(type: string): string {
  return type.replace(/-(\w)/g, (_, letter) => letter.toUpperCase());
}

export interface HealthClientOptions {
  /** `rejected` is a token Google has just refused. */
  googleToken: (rejected?: string) => Promise<string>;
  /** Where the person signs in with Google again, added to errors that fixes. */
  link: string;
  wait?: (ms: number) => Promise<void>;
}

/** What to do about an error that signing in again fixes. */
function signInAdvice(status: number, reasons: string[]): string | undefined {
  if (reasons.includes("ACCOUNT_NOT_LINKED")) {
    return (
      "This Google account has no Google Health profile. Set up the Google Health " +
      "app with the account the Fitbit uses, then sign in here with that account."
    );
  }
  if (reasons.includes("ACCESS_TOKEN_SCOPE_INSUFFICIENT")) {
    return "Google was not given permission to share this data. Sign in again and tick every box.";
  }
  if (status === 401) return "Google Health access has ended. Sign in with Google again.";
  return undefined;
}

export class HealthClient {
  private readonly options: HealthClientOptions;
  private readonly wait: (ms: number) => Promise<void>;

  constructor(options: HealthClientOptions) {
    this.options = options;
    this.wait = options.wait ?? ((ms) => new Promise((done) => setTimeout(done, ms)));
  }

  private failure(status: number, body: Json): Error {
    const reasons = (body.error?.details ?? []).map((detail: Json) => detail.reason);
    const advice = signInAdvice(status, reasons);
    if (!advice) {
      return new Error(`Google Health: ${body.error?.message ?? `HTTP ${status}`}`);
    }
    return new Error(`${advice} ${this.options.link}`);
  }

  private async request(path: string, body?: Json): Promise<Json> {
    let rejected: string | undefined;
    for (let attempt = 1; ; attempt++) {
      const token = await this.options.googleToken(rejected);
      const response = await fetch(`${API_URL}${path}`, {
        method: body ? "POST" : "GET",
        headers: {
          authorization: `Bearer ${token}`,
          ...(body && { "content-type": "application/json" }),
        },
        body: body && JSON.stringify(body),
      });
      if (response.ok) return response.json();
      const error: Json = await response.json<Json>().catch((): Json => ({}));
      if (response.status === 401 && rejected === undefined) {
        rejected = token;
      } else if (RETRY_STATUSES.has(response.status) && attempt < TRIES) {
        await this.wait(RETRY_MS * 2 ** (attempt - 1));
      } else {
        throw this.failure(response.status, error);
      }
    }
  }

  /** Every record of a type in the range, merged by Google across the
   * wearer's devices and apps. */
  async points(type: PointType, { start, end }: Range): Promise<Json[]> {
    const member = `${type.replaceAll("-", "_")}.${TIME_FIELDS[type]}`;
    const query = new URLSearchParams({
      filter: `${member} >= "${start}" AND ${member} < "${addDays(end, 1)}"`,
    });
    const found: Json[] = [];
    for (;;) {
      const page = await this.request(`/dataTypes/${type}/dataPoints:reconcile?${query}`);
      for (const point of page.dataPoints ?? []) {
        const record = point[fieldOf(type)];
        if (record) found.push(record);
      }
      if (!page.nextPageToken) return found;
      query.set("pageToken", page.nextPageToken);
    }
  }

  /** One total per day that has any, by day. */
  async dailyTotals(type: string, { start, end }: Range): Promise<Map<string, Json>> {
    const longest = SHORT_ROLLUPS.has(type) ? LONGEST_SHORT_ROLLUP : LONGEST_ROLLUP;
    const totals = new Map<string, Json>();
    for (let first = start; daysBetween(first, end) >= 0; first = addDays(first, longest)) {
      const after = addDays(first, Math.min(longest, daysBetween(first, end) + 1));
      const body: Json = {
        range: { start: { date: toCivil(first) }, end: { date: toCivil(after) } },
        windowSizeDays: 1,
      };
      do {
        const page = await this.request(`/dataTypes/${type}/dataPoints:dailyRollUp`, body);
        for (const point of page.rollupDataPoints ?? []) {
          const total = point[fieldOf(type)];
          if (total) totals.set(fromCivil(point.civilStartTime.date), total);
        }
        body.pageToken = page.nextPageToken;
      } while (body.pageToken);
    }
    return totals;
  }
}
