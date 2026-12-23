import { env } from "cloudflare:workers";
import { beforeEach, expect, test } from "vitest";

import { callTool, rpc } from "../../../test/mcp";
import { dietingApp } from ".";

const PICKED = ["google-health", "dieting-app"];
let person: ReturnType<typeof env.PERSON.get>;
const call = (name: string, args = {}) => callTool((request) => person.fetch(request), name, args);

const signIn = (password: string) => {
  const form = new FormData();
  form.set("email", "someone@example.com");
  form.set("password", password);
  return dietingApp.signIn!.submit(form);
};

beforeEach(async () => {
  person = env.PERSON.get(env.PERSON.idFromName(crypto.randomUUID()));
  await person.pick(PICKED);
  await person.keepSignIn("dieting-app", await signIn("demo"));
});

const find = async (query: string) =>
  (await call("diet_search_food", { query })).results[0].food_id as string;

test("only the sample's password works, and nothing they typed is stored", async () => {
  await expect(signIn("hunter2")).rejects.toThrow("didn't work");
  expect(JSON.stringify(await signIn("demo"))).not.toContain("someone@example.com");
});

test("without the sign-in, every tool gives the link to it", async () => {
  await person.pick(["google-health"]);
  await person.pick(PICKED);
  const { tools } = await rpc((request) => person.fetch(request), "tools/list", {});
  const names = tools.map(({ name }: { name: string }) => name);
  expect(names.filter((name: string) => name.startsWith("diet_"))).toHaveLength(8);
  for (const [name, args] of [
    ["diet_get_day", {}],
    ["diet_search_food", { query: "egg" }],
  ] as const) {
    expect((await call(name, args)).error).toContain("isn't connected. To connect it, open");
  }
});

test("a day with nothing logged is unknown, not zero", async () => {
  expect(await call("diet_get_day")).toMatchObject({ nutrition: null, weight: null, diary: [] });
});

test("food is logged by servings or by weight, and adds up", async () => {
  const egg = await find("egg");
  const { logged } = await call("diet_log_food", { food_id: egg, meal: "breakfast", quantity: 2 });
  expect(logged).toMatchObject({ name: "Egg", calories: 144, meal: "breakfast" });
  const chicken = await find("chicken breast");
  const { day } = await call("diet_log_food", { food_id: chicken, meal: "lunch", amount: "240 g" });
  expect(day.nutrition.calories).toBe(144 + 396);
  expect(day.remaining.calories).toBe(day.goals.calories - 540);
  expect((await call("diet_get_trends", { metric: "calories" })).points).toEqual([
    { day: day.day, value: 540 },
  ]);
});

test("entries can be changed, removed and put back", async () => {
  const { logged } = await call("diet_log_food", { food_id: await find("bagel"), meal: "lunch" });
  const { entry_id } = logged;
  const changed = await call("diet_modify_food", { entry_id, quantity: 2, new_meal: "snacks" });
  expect(changed.before).toMatchObject({ quantity: 1, meal: "lunch" });
  expect(changed.day.diary).toMatchObject([{ quantity: 2, meal: "snacks", calories: 530 }]);
  expect((await call("diet_delete_food", { entry_id })).day.diary).toEqual([]);
  expect(await call("diet_delete_food", { entry_id })).toHaveProperty("error");
  expect((await call("diet_restore_food", { entry_id })).day.diary).toHaveLength(1);
});

test("a second weigh-in replaces the first", async () => {
  await call("diet_log_weight", { weight: 180 });
  await call("diet_log_weight", { weight: 179.5 });
  const { points } = await call("diet_get_trends", { metric: "weight" });
  expect(points.map(({ value }: { value: number }) => value)).toEqual([179.5]);
});

test("mistakes are refused with a reason", async () => {
  const food_id = await find("tofu");
  for (const args of [
    { food_id: "food-0", meal: "lunch" },
    { food_id, meal: "lunch", quantity: -1 },
    { food_id, meal: "lunch", amount: "a bit" },
    { food_id, meal: "lunch", date: "2026-02-30" },
  ]) {
    expect(await call("diet_log_food", args)).toHaveProperty("error");
  }
  expect(await call("diet_get_day")).toMatchObject({ diary: [] });
});

test("disconnecting deletes the diary", async () => {
  await call("diet_log_weight", { weight: 180 });
  await person.pick(["google-health"]);
  await person.pick(PICKED);
  await person.keepSignIn("dieting-app", await signIn("demo"));
  expect((await call("diet_get_day")).weight).toBeNull();
});
