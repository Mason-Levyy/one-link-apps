/** Google Health has no readiness score. This compares today's HRV, resting
 * heart rate and sleep with the person's own usual. */

const FEWEST_DAYS = 7;
const SMALLEST_HRV_SWING = 0.07;
const RAISED_BPM = 3;
const SHORT_SLEEP_MIN = 6 * 60;
const LESS_THAN_USUAL_MIN = 60;

export interface Measure {
  today: number | null;
  /** Earlier days, without today. */
  before: number[];
}

type Verdict = "hard_ok" | "easy" | "rest" | "unknown";

const ADVICE: Record<Verdict, string> = {
  hard_ok: "Recovered. A hard or long session is fine today.",
  easy: "Partly recovered. Keep today easy or moderate.",
  rest: "Not recovered. Rest or move gently today, and get to bed early.",
  unknown: "Not enough synced data for a call today. Go by how you feel.",
};

const mean = (values: number[]) => values.reduce((sum, v) => sum + v, 0) / values.length;
const tenth = (value: number) => Math.round(value * 10) / 10;

function deviation(values: number[]): number {
  const middle = mean(values);
  return Math.sqrt(mean(values.map((v) => (v - middle) ** 2)));
}

const hours = (min: number) => `${Math.floor(min / 60)} h ${Math.round(min % 60)} min`;

function hrvSignal({ today, before }: Measure) {
  if (today === null || before.length < FEWEST_DAYS) return null;
  const usual = mean(before);
  const swing = Math.max(deviation(before), usual * SMALLEST_HRV_SWING);
  const low = today < usual - swing;
  return {
    today_ms: tenth(today),
    baseline_ms: tenth(usual),
    change_pct: Math.round((100 * (today - usual)) / usual),
    status: low ? "low" : today > usual + swing ? "high" : "normal",
  };
}

function restingSignal({ today, before }: Measure) {
  if (today === null || before.length < FEWEST_DAYS) return null;
  const change = today - mean(before);
  return {
    today_bpm: today,
    baseline_bpm: tenth(mean(before)),
    change_bpm: tenth(change),
    status: change >= RAISED_BPM ? "elevated" : "normal",
  };
}

function sleepSignal({ today, before }: Measure) {
  if (today === null) return null;
  const usual = before.length >= FEWEST_DAYS ? Math.round(mean(before)) : null;
  const short = today < SHORT_SLEEP_MIN || (usual !== null && today < usual - LESS_THAN_USUAL_MIN);
  return { asleep_min: today, usual_min: usual, status: short ? "short" : "ok" };
}

export function assess(measures: { hrv: Measure; restingHr: Measure; sleep: Measure }) {
  const hrv = hrvSignal(measures.hrv);
  const resting = restingSignal(measures.restingHr);
  const sleep = sleepSignal(measures.sleep);
  const reasons: string[] = [];
  if (hrv) {
    reasons.push(`HRV ${hrv.today_ms} ms is ${hrv.status} against a usual ${hrv.baseline_ms}.`);
  }
  if (resting) {
    reasons.push(
      `Resting heart rate ${resting.today_bpm} is ${resting.status} against a usual ${resting.baseline_bpm}.`,
    );
  }
  if (sleep) {
    const usual = sleep.usual_min === null ? "" : `, usually ${hours(sleep.usual_min)}`;
    reasons.push(`Slept ${hours(sleep.asleep_min)}${usual}.`);
  }
  const missing = [
    !hrv && "HRV",
    !resting && "resting heart rate",
    !sleep && "last night's sleep",
  ].filter(Boolean);
  if (missing.length > 0) reasons.push(`Missing: ${missing.join(", ")}.`);

  const warnings = [
    hrv?.status === "low",
    resting?.status === "elevated",
    sleep?.status === "short",
  ].filter(Boolean).length;
  let verdict: Verdict = "hard_ok";
  if (warnings >= 2) verdict = "rest";
  else if (warnings === 1) verdict = "easy";
  else if (missing.length > 0) verdict = "unknown";

  return {
    verdict,
    advice: ADVICE[verdict],
    reasons,
    signals: { hrv, resting_hr: resting, sleep },
    confidence: ["low", "low", "medium", "high"][3 - missing.length],
  };
}
