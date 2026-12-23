/** The diet_* tools: reading and changing the food diary. */

import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

import { reply } from "../../../sdk";
import { type Diary, MEALS, METRICS } from "./diary";
import { searchFoods } from "./foods";

const READS = { readOnlyHint: true };
const ADDS = { readOnlyHint: false, destructiveHint: false };
const CHANGES = { readOnlyHint: false, destructiveHint: true };

const date = z.string().optional().describe("YYYY-MM-DD. Default: today");
const entry_id = z.string().describe("From diet_get_day");
const meal = z.enum(MEALS);

/** `open` returns the person's diary, or throws when they aren't signed in. */
export function registerDietTools(server: McpServer, open: () => Promise<Diary>): void {
  server.registerTool(
    "diet_get_day",
    {
      title: "Food diary for a day",
      description:
        "A day's calories, protein, carbs and fat, the calorie goal and what is left, every food logged, and the weigh-in in pounds. nutrition is null when nothing is logged.",
      inputSchema: z.object({ date }),
      annotations: READS,
    },
    async ({ date }) => {
      const diary = await open();
      return reply(await diary.summary(diary.day(date)));
    },
  );

  server.registerTool(
    "diet_get_trends",
    {
      title: "Food or weight over time",
      description: "One number per day for the last 30 days. Weight is in pounds.",
      inputSchema: z.object({ metric: z.enum(METRICS) }),
      annotations: READS,
    },
    async ({ metric }) => {
      const diary = await open();
      return reply({ metric, points: await diary.trend(metric, diary.day()) });
    },
  );

  server.registerTool(
    "diet_search_food",
    {
      title: "Search foods",
      description: "Foods with their food_id, serving size and what one serving has.",
      inputSchema: z.object({ query: z.string(), limit: z.int().min(1).max(25).default(5) }),
      annotations: READS,
    },
    async ({ query, limit }) => {
      await open();
      const results = searchFoods(query)
        .slice(0, limit)
        .map(({ id, serving, grams, name, ...macros }) => ({
          food_id: id,
          name,
          servings: [{ serving: 0, size: `${serving} (${grams} g)`, ...macros }],
        }));
      return reply({ query, results });
    },
  );

  server.registerTool(
    "diet_log_food",
    {
      title: "Log food",
      description:
        'Logs a food from diet_search_food. Say how much with amount, a weight like "6 oz", or with quantity, a number of servings. Check in the answer that it saved what was meant.',
      inputSchema: z.object({
        food_id: z.string(),
        meal,
        amount: z.string().optional(),
        serving: z.int().optional().describe("The serving's number in the result"),
        quantity: z.number().optional(),
        date,
      }),
      annotations: ADDS,
    },
    async ({ food_id, meal, date, amount, quantity }) => {
      const diary = await open();
      const day = diary.day(date);
      const logged = await diary.log(food_id, meal, day, { amount, quantity });
      return reply({ logged, day: await diary.summary(day) });
    },
  );

  server.registerTool(
    "diet_modify_food",
    {
      title: "Change a food entry",
      description: "Changes how many servings of a logged food were eaten, or its meal.",
      inputSchema: z.object({
        entry_id,
        quantity: z.number().optional().describe("Servings"),
        new_meal: meal.optional(),
      }),
      annotations: CHANGES,
    },
    async ({ entry_id, quantity, new_meal }) => {
      const diary = await open();
      const before = await diary.change(entry_id, { quantity, meal: new_meal });
      return reply({ before, day: await diary.summary(before.day) });
    },
  );

  server.registerTool(
    "diet_delete_food",
    {
      title: "Remove a food entry",
      description: "Removes one entry. diet_restore_food puts it back.",
      inputSchema: z.object({ entry_id }),
      annotations: CHANGES,
    },
    async ({ entry_id }) => {
      const diary = await open();
      const deleted = await diary.remove(entry_id, true);
      return reply({ deleted, day: await diary.summary(deleted.day) });
    },
  );

  server.registerTool(
    "diet_restore_food",
    {
      title: "Put a food entry back",
      description: "Puts back an entry that diet_delete_food removed.",
      inputSchema: z.object({ entry_id }),
      annotations: ADDS,
    },
    async ({ entry_id }) => {
      const diary = await open();
      const restored = await diary.remove(entry_id, false);
      return reply({ restored, day: await diary.summary(restored.day) });
    },
  );

  server.registerTool(
    "diet_log_weight",
    {
      title: "Log weight",
      description: "Saves a weigh-in in pounds. It replaces an earlier one on the same day.",
      inputSchema: z.object({ weight: z.number().min(50).max(1000), date }),
      annotations: CHANGES,
    },
    async ({ weight, date }) => {
      const diary = await open();
      const day = diary.day(date);
      await diary.setWeight(day, weight);
      return reply({ day, weight });
    },
  );
}
