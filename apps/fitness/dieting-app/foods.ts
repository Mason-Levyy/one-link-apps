/** A few foods to search, with rough numbers for one serving. */

export interface Food {
  id: string;
  name: string;
  serving: string;
  /** What one serving weighs. */
  grams: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
}

const ROWS: [string, string, number, number, number, number, number][] = [
  ["Apple", "1 medium", 182, 95, 0.5, 25, 0.3],
  ["Avocado", "1 half", 100, 160, 2, 9, 15],
  ["Bagel", "1 bagel", 100, 265, 10, 52, 1.5],
  ["Banana", "1 medium", 118, 105, 1.3, 27, 0.4],
  ["Black beans", "1 cup", 172, 227, 15, 41, 0.9],
  ["Broccoli", "1 cup", 91, 31, 2.5, 6, 0.3],
  ["Cheese pizza", "1 slice", 107, 285, 12, 36, 10],
  ["Chicken breast, cooked", "1 piece", 120, 198, 37, 0, 4.3],
  ["Chicken burrito", "1 burrito", 400, 760, 42, 85, 28],
  ["Coffee with milk", "1 cup", 240, 25, 1.5, 2.5, 1],
  ["Egg", "1 large", 50, 72, 6.3, 0.4, 4.8],
  ["Greek yogurt, plain", "1 cup", 200, 146, 20, 8, 4],
  ["Hamburger", "1 burger", 220, 540, 30, 41, 27],
  ["Oatmeal, cooked", "1 cup", 234, 158, 6, 27, 3.2],
  ["Olive oil", "1 tablespoon", 14, 119, 0, 0, 13.5],
  ["Pasta, cooked", "1 cup", 140, 220, 8, 43, 1.3],
  ["Peanut butter", "2 tablespoons", 32, 190, 7, 7, 16],
  ["Protein shake", "1 scoop", 32, 120, 24, 3, 1.5],
  ["Salmon, cooked", "1 fillet", 150, 309, 33, 0, 18.5],
  ["Tofu", "1 block", 150, 216, 26, 5, 13],
  ["White rice, cooked", "1 cup", 158, 205, 4.3, 45, 0.4],
  ["Whole wheat bread", "1 slice", 32, 81, 4, 14, 1.1],
];

export const FOODS: Food[] = ROWS.map(
  ([name, serving, grams, calories, protein, carbs, fat], index) => ({
    id: `food-${index + 1}`,
    name,
    serving,
    grams,
    calories,
    protein,
    carbs,
    fat,
  }),
);

/** Foods with every word of the query, best matches first. */
export function searchFoods(query: string): Food[] {
  const words = query.toLowerCase().match(/\p{L}+/gu) ?? [];
  const matches = (food: Food) => words.filter((word) => food.name.toLowerCase().includes(word));
  return FOODS.map((food) => ({ food, score: matches(food).length }))
    .filter(({ score }) => score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ food }) => food);
}
