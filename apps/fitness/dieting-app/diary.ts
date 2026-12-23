/** One person's food diary, kept in their own storage. */

import { ShownError } from "../../../sdk";
import { addDays, todayIn } from "../google-health/dates";
import { FOODS, type Food } from "./foods";

export const MEALS = ["breakfast", "lunch", "dinner", "snacks"] as const;
export const METRICS = ["weight", "calories", "protein", "carbs", "fat"] as const;
export type Meal = (typeof MEALS)[number];
export type Metric = (typeof METRICS)[number];

const CALORIE_GOAL = 2200;
const TREND_DAYS = 30;
const GRAMS: Record<string, number> = { g: 1, gram: 1, oz: 28.35, ounce: 28.35, lb: 453.6 };

type Row = Record<string, SqlStorageValue> & {
  entry_id: string;
  day: string;
  meal: Meal;
  food_id: string;
  quantity: number;
};

const round = (value: number) => Math.round(value * 10) / 10;

/** Removed entries stay until the diary is cleared, so they can be put back. */
const TABLES = `
CREATE TABLE IF NOT EXISTS eaten (entry_id TEXT PRIMARY KEY, day TEXT, meal TEXT, food_id TEXT, quantity REAL, removed INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS weights (day TEXT PRIMARY KEY, lb REAL);`;

export function clearDiary(storage: DurableObjectStorage): void {
  storage.sql.exec("DROP TABLE IF EXISTS eaten; DROP TABLE IF EXISTS weights;");
}

export class Diary {
  private readonly sql: SqlStorage;

  constructor(
    storage: DurableObjectStorage,
    private readonly timeZone: string,
  ) {
    this.sql = storage.sql;
    this.sql.exec(TABLES);
  }

  /** The day asked for, or today where the person is. */
  day(day?: string): string {
    if (!day) return todayIn(this.timeZone);
    if (Number.isNaN(Date.parse(day)) || addDays(day, 0) !== day) {
      throw new ShownError(`${day} is not a date. Use YYYY-MM-DD.`);
    }
    return day;
  }

  summary(day: string) {
    const diary = this.sql
      .exec<Row>("SELECT * FROM eaten WHERE day = ? AND removed = 0 ORDER BY rowid", day)
      .toArray()
      .map(view);
    const total = (key: "calories" | "protein" | "carbs" | "fat") =>
      round(diary.reduce((sum, row) => sum + row[key], 0));
    const calories = total("calories");
    return {
      day,
      // Nothing logged is unknown, not zero.
      nutrition: diary.length
        ? { calories, protein: total("protein"), carbs: total("carbs"), fat: total("fat") }
        : null,
      goals: { calories: CALORIE_GOAL },
      remaining: { calories: round(CALORIE_GOAL - calories) },
      weight: this.weight(day),
      diary,
    };
  }

  log(food_id: string, meal: Meal, day: string, size: { amount?: string; quantity?: number }) {
    const quantity = size.amount ? servings(foodWith(food_id), size.amount) : (size.quantity ?? 1);
    checkQuantity(quantity);
    foodWith(food_id);
    const entry_id = crypto.randomUUID();
    this.sql.exec(
      "INSERT INTO eaten (entry_id, day, meal, food_id, quantity) VALUES (?, ?, ?, ?, ?)",
      ...[entry_id, day, meal, food_id, quantity],
    );
    return view(this.entry(entry_id));
  }

  /** Returns the entry as it was. */
  change(entry_id: string, { quantity, meal }: { quantity?: number; meal?: Meal }) {
    const was = this.entry(entry_id);
    if (quantity !== undefined) checkQuantity(quantity);
    this.sql.exec(
      "UPDATE eaten SET quantity = ?, meal = ? WHERE entry_id = ?",
      ...[quantity ?? was.quantity, meal ?? was.meal, entry_id],
    );
    return { ...view(was), day: was.day };
  }

  remove(entry_id: string, removed: boolean) {
    const entry = this.entry(entry_id, !removed);
    this.sql.exec("UPDATE eaten SET removed = ? WHERE entry_id = ?", Number(removed), entry_id);
    return { ...view(entry), day: entry.day };
  }

  setWeight(day: string, lb: number): void {
    this.sql.exec("INSERT OR REPLACE INTO weights (day, lb) VALUES (?, ?)", day, lb);
  }

  trend(metric: Metric, end: string) {
    const start = addDays(end, 1 - TREND_DAYS);
    const table = metric === "weight" ? "weights" : "eaten WHERE removed = 0";
    const days = this.sql
      .exec<{ day: string }>(`SELECT DISTINCT day FROM ${table} ORDER BY day`)
      .toArray()
      .map(({ day }) => day)
      .filter((day) => day >= start && day <= end);
    return days.map((day) => ({
      day,
      value: metric === "weight" ? this.weight(day) : this.summary(day).nutrition![metric],
    }));
  }

  private weight(day: string): number | null {
    const [row] = this.sql.exec<{ lb: number }>("SELECT lb FROM weights WHERE day = ?", day);
    return row?.lb ?? null;
  }

  private entry(entry_id: string, removed = false): Row {
    const [row] = this.sql.exec<Row>(
      "SELECT * FROM eaten WHERE entry_id = ? AND removed = ?",
      entry_id,
      Number(removed),
    );
    if (!row) throw new ShownError("There is no such entry. Read the day again.");
    return row;
  }
}

function foodWith(id: string): Food {
  const food = FOODS.find((one) => one.id === id);
  if (!food) throw new ShownError("There is no such food_id. Search again.");
  return food;
}

function checkQuantity(quantity: number): void {
  if (!(quantity > 0 && quantity <= 100)) {
    throw new ShownError("The amount must be more than 0 and at most 100 servings.");
  }
}

/** How many servings an amount like "6 oz" or "150 g" is. */
function servings(food: Food, amount: string): number {
  const [, count, unit] = /^\s*([\d.]+)\s*([a-z]+?)s?\s*$/i.exec(amount) ?? [];
  const grams = GRAMS[unit?.toLowerCase()];
  if (!grams || !(Number(count) > 0)) {
    throw new ShownError(`"${amount}" isn't a weight. Use g, oz or lb, or quantity for servings.`);
  }
  return (Number(count) * grams) / food.grams;
}

function view({ entry_id, meal, food_id, quantity }: Row) {
  const food = foodWith(food_id);
  return {
    entry_id,
    meal,
    name: food.name,
    quantity: Math.round(quantity * 100) / 100,
    unit: food.serving,
    calories: Math.round(food.calories * quantity),
    protein: round(food.protein * quantity),
    carbs: round(food.carbs * quantity),
    fat: round(food.fat * quantity),
  };
}
