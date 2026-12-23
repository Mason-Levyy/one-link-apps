/** Storage in a Redis database that is reached over HTTPS, which is what Upstash
 * offers and what Vercel's marketplace adds to a project. */

import type { Box, Keys, Parts } from "../../sdk/host";

export type Command = [name: string, ...rest: (string | number)[]];

/** Runs the commands in order and returns what each one answered. */
export type Send = (commands: Command[]) => Promise<any[]>;

export function redisOver(url: string, token: string): Send {
  return async (commands) => {
    const response = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify(commands),
    });
    if (!response.ok) throw new Error(`The database answered ${response.status}`);
    const answers = (await response.json()) as { result?: unknown; error?: string }[];
    const failed = answers.find(({ error }) => error);
    if (failed) throw new Error(`The database refused: ${failed.error}`);
    return answers.map(({ result }) => result);
  };
}

const DAY = 86_400;

/** Characters that mean something in a Redis pattern. */
const literally = (text: string) => text.replace(/[\\*?[\]^]/g, "\\$&");

export function redisStorage(send: Send): Pick<Parts, "keys" | "box" | "count"> {
  const one = async (...command: Command) => (await send([command]))[0];

  const keys: Keys = {
    async get(key: string, type?: unknown) {
      const value = await one("GET", `key:${key}`);
      return type && value !== null ? JSON.parse(value) : value;
    },
    async put(key, value, { expirationTtl, expiration } = {}) {
      const until = expirationTtl ? ["EX", expirationTtl] : expiration ? ["EXAT", expiration] : [];
      await one("SET", `key:${key}`, value, ...until);
    },
    async delete(key) {
      await one("DEL", `key:${key}`);
    },
    /** Looks through the whole database, so only rare steps use it. */
    async list({ prefix }) {
      const names = new Set<string>();
      let cursor = "0";
      do {
        const match = `key:${literally(prefix)}*`;
        const [next, found] = await one("SCAN", cursor, "MATCH", match, "COUNT", 1000);
        for (const name of found) names.add(name.slice("key:".length));
        cursor = String(next);
      } while (cursor !== "0");
      return { keys: [...names].map((name) => ({ name })), list_complete: true };
    },
  };

  /** Each box is one hash, so it expires and is deleted as a whole. */
  const box = (name: string): Box => {
    const hash = `box:${name}`;
    return {
      async get<T>(key: string) {
        const value = await one("HGET", hash, key);
        return value === null ? undefined : (JSON.parse(value) as T);
      },
      async put(key, value) {
        await one("HSET", hash, key, JSON.stringify(value));
      },
      async putNew(key, value) {
        return (await one("HSETNX", hash, key, JSON.stringify(value))) === 1;
      },
      async delete(key) {
        await one("HDEL", hash, key);
      },
      async list<T>(prefix: string) {
        const flat: string[] = await one("HGETALL", hash);
        const found: [string, T][] = [];
        for (let i = 0; i < flat.length; i += 2) {
          if (flat[i].startsWith(prefix)) found.push([flat[i], JSON.parse(flat[i + 1])]);
        }
        return new Map(found.sort(([a], [b]) => (a < b ? -1 : 1)));
      },
      async clear() {
        await one("DEL", hash);
      },
      async keepFor(days) {
        await one("EXPIRE", hash, days * DAY);
      },
    };
  };

  const count = async (key: string) => {
    const name = `count:${key}:${Math.floor(Date.now() / 60_000)}`;
    const [total] = await send([
      ["INCR", name],
      ["EXPIRE", name, 60],
    ]);
    return total;
  };

  return { keys, box, count };
}
