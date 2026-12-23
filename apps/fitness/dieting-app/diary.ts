/** One person's food diary, kept in their own storage. */

import { ShownError, type Storage } from "../../../sdk";
import { addDays, todayIn } from "../google-health/dates";
import { FOODS, type Food } from "./foods";

export const MEALS = ["breakfast", "lunch", "dinner", "snacks"] as const;
export const METRICS = ["weight", "calories", "protein", "carbs", "fat"] as const;
export type Meal = (typeof MEALS)[number];
export type Metric = (typeof METRICS)[number];

const CALORIE_GOAL = 2200;
const TREND_DAYS = 30;
const GRAMS: Record<string, number> = { g: 1, gram: 1, oz: 28.35, ounce: 28.35, lb: 453.6 };

/** Under eaten/<entry_id>. An entry_id starts with its day and time, so entries come
 * back in the order they were logged. */
interface Eaten {
  entry_id: string;
  day: string;
  meal: Meal;
  food_id: string;
  quantity: number;
  /** Removed entries stay, so they can be put back. */
  removed?: boolean;
}

const round = (value: number) => Math.round(value * 10) / 10;

export class Diary {
  constructor(
    private readonly storage: Storage,
    private readonly timeZone: string,
  ) {}

  /** The day asked for, or today where the person is. */
  day(day?: string): string {
    if (!day) return todayIn(this.timeZone);
    if (Number.isNaN(Date.parse(day)) || addDays(day, 0) !== day) {
      throw new ShownError(`${day} is not a date. Use YYYY-MM-DD.`);
    }
    return day;
  }

  async summary(day: string) {
    const [eaten, weight] = await Promise.all([
      this.storage.list<Eaten>(`eaten/${day}`),
      this.storage.get<number>(`weight/${day}`),
    ]);
    const diary = [...eaten.values()].filter(({ removed }) => !removed).map(view);
    const nutrition = add(diary);
    return {
      day,
      nutrition,
      goals: { calories: CALORIE_GOAL },
      remaining: { calories: round(CALORIE_GOAL - (nutrition?.calories ?? 0)) },
      weight: weight ?? null,
      diary,
    };
  }

  async log(
    food_id: string,
    meal: Meal,
    day: string,
    size: { amount?: string; quantity?: number },
  ) {
    const food = foodWith(food_id);
    const quantity = size.amount ? servings(food, size.amount) : (size.quantity ?? 1);
    checkQuantity(quantity);
    const entry_id = `${day}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
    const entry: Eaten = { entry_id, day, meal, food_id, quantity };
    await this.keep(entry);
    return view(entry);
  }

  /** Returns the entry as it was. */
  async change(entry_id: string, { quantity, meal }: { quantity?: number; meal?: Meal }) {
    const was = await this.entry(entry_id);
    if (quantity !== undefined) checkQuantity(quantity);
    await this.keep({ ...was, quantity: quantity ?? was.quantity, meal: meal ?? was.meal });
    return { ...view(was), day: was.day };
  }

  async remove(entry_id: string, removed: boolean) {
    const entry = await this.entry(entry_id, !removed);
    await this.keep({ ...entry, removed });
    return { ...view(entry), day: entry.day };
  }

  async setWeight(day: string, lb: number): Promise<void> {
    await this.storage.put(`weight/${day}`, lb);
  }

  async trend(metric: Metric, end: string) {
    const start = addDays(end, 1 - TREND_DAYS);
    const values = metric === "weight" ? await this.weights() : await this.totals(metric);
    return [...values]
      .filter(([day]) => day >= start && day <= end)
      .map(([day, value]) => ({ day, value }));
  }

  private async weights(): Promise<Map<string, number>> {
    const saved = await this.storage.list<number>("weight/");
    return new Map([...saved].map(([key, lb]) => [key.slice("weight/".length), lb]));
  }

  private async totals(metric: Exclude<Metric, "weight">): Promise<Map<string, number>> {
    const eaten = [...(await this.storage.list<Eaten>("eaten/")).values()];
    const days = Map.groupBy(
      eaten.filter(({ removed }) => !removed),
      ({ day }) => day,
    );
    return new Map([...days].map(([day, rows]) => [day, add(rows.map(view))![metric]]));
  }

  private async keep(entry: Eaten): Promise<void> {
    await this.storage.put(`eaten/${entry.entry_id}`, entry);
  }

  private async entry(entry_id: string, removed = false): Promise<Eaten> {
    const entry = await this.storage.get<Eaten>(`eaten/${entry_id}`);
    if (!entry || Boolean(entry.removed) !== removed) {
      throw new ShownError("There is no such entry. Read the day again.");
    }
    return entry;
  }
}

/** Nothing logged is unknown, not zero. */
function add(rows: ReturnType<typeof view>[]) {
  const total = (key: "calories" | "protein" | "carbs" | "fat") =>
    round(rows.reduce((sum, row) => sum + row[key], 0));
  if (!rows.length) return null;
  return {
    calories: total("calories"),
    protein: total("protein"),
    carbs: total("carbs"),
    fat: total("fat"),
  };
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

function view({ entry_id, meal, food_id, quantity }: Eaten) {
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
