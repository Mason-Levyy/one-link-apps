/** As much of Redis as redis.ts uses. */

import type { Send } from "../../hosts/vercel/redis";

type Value = string | Map<string, string>;

export function fakeRedis(): Send {
  const values = new Map<string, { value: Value; expires: number }>();
  const live = (key: string) => {
    const held = values.get(key);
    if (held && held.expires <= Date.now()) values.delete(key);
    return values.get(key);
  };
  const hash = (key: string) => (live(key)?.value ?? new Map()) as Map<string, string>;
  const hashToWrite = (key: string) => {
    if (!live(key)) values.set(key, { value: new Map(), expires: Infinity });
    return hash(key);
  };

  const run = ([name, key, ...rest]: string[]): unknown => {
    switch (name) {
      case "GET":
        return live(key)?.value ?? null;
      case "SET": {
        const [value, unit, time] = rest;
        const expires =
          unit === "EX"
            ? Date.now() + Number(time) * 1000
            : unit === "EXAT"
              ? Number(time) * 1000
              : Infinity;
        values.set(key, { value, expires });
        return "OK";
      }
      case "DEL":
        return Number(values.delete(key));
      case "INCR": {
        const held = live(key) ?? { value: "0", expires: Infinity };
        values.set(key, { ...held, value: String(Number(held.value) + 1) });
        return Number(values.get(key)!.value);
      }
      case "EXPIRE": {
        const held = live(key);
        if (held) held.expires = Date.now() + Number(rest[0]) * 1000;
        return Number(Boolean(held));
      }
      case "SCAN": {
        // Two pages, to check that the cursor is followed.
        const pattern = rest[rest.indexOf("MATCH") + 1];
        const prefix = pattern.slice(0, -1).replace(/\\(.)/g, "$1");
        const all = [...values.keys()].filter((each) => live(each));
        const half = Math.ceil(all.length / 2);
        const page = key === "0" ? all.slice(0, half) : all.slice(half);
        return [key === "0" ? "7" : "0", page.filter((each) => each.startsWith(prefix))];
      }
      case "HGET":
        return hash(key).get(rest[0]) ?? null;
      case "HSET":
        hashToWrite(key).set(rest[0], rest[1]);
        return 1;
      case "HSETNX":
        if (hash(key).has(rest[0])) return 0;
        hashToWrite(key).set(rest[0], rest[1]);
        return 1;
      case "HDEL":
        return Number(hash(key).delete(rest[0]));
      case "HGETALL":
        return [...hash(key)].flat();
      default:
        throw new Error(`The stand-in for Redis doesn't know ${name}`);
    }
  };
  return async (commands) => commands.map((command) => run(command.map(String)));
}
