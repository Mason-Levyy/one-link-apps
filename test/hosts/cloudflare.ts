import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";

import type { Harness } from "./harness";

const person = (id: string) => env.PERSON.get(env.PERSON.idFromName(id));

const harness: Harness = {
  settings: env as Env & Harness["settings"],
  VISITOR: "cf-connecting-ip",
  send: (request) => exports.default.fetch(request),
  personOf: person,
  stored: (id, key) => runInDurableObject(person(id), (_, state) => state.storage.kv.get(key)),
};
export const { settings, VISITOR, send, personOf, stored } = harness;
