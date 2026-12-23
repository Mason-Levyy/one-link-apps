/** Storage in one SQLite file, for a server that keeps its disk. */

import { DatabaseSync } from "node:sqlite";

import type { Box, Keys, Parts } from "../../sdk/host";

const DAY = 86_400;
const now = () => Math.floor(Date.now() / 1000);

export function sqliteStorage(file: string): Pick<Parts, "keys" | "box" | "count"> {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;
CREATE TABLE IF NOT EXISTS keys (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires INTEGER) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS boxes (box TEXT, key TEXT, value TEXT NOT NULL, PRIMARY KEY (box, key)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS kept (box TEXT PRIMARY KEY, expires INTEGER NOT NULL) WITHOUT ROWID;`);

  const prepared = new Map<string, ReturnType<typeof db.prepare>>();
  const sql = (text: string) => {
    if (!prepared.has(text)) prepared.set(text, db.prepare(text));
    return prepared.get(text)!;
  };
  /** Deletes what has expired. Reads check for themselves, so this can be rare. */
  let swept = 0;
  const sweep = () => {
    if (now() - swept < 3600) return;
    swept = now();
    sql("DELETE FROM keys WHERE expires <= ?").run(now());
    sql("DELETE FROM boxes WHERE box IN (SELECT box FROM kept WHERE expires <= ?)").run(now());
    sql("DELETE FROM kept WHERE expires <= ?").run(now());
  };

  const keys: Keys = {
    async get(key: string, type?: unknown) {
      const row = sql(
        "SELECT value FROM keys WHERE key = ? AND (expires IS NULL OR expires > ?)",
      ).get(key, now()) as { value: string } | undefined;
      if (!row) return null;
      return type ? JSON.parse(row.value) : row.value;
    },
    async put(key, value, { expirationTtl, expiration } = {}) {
      sweep();
      const expires = expirationTtl ? now() + expirationTtl : (expiration ?? null);
      sql("INSERT OR REPLACE INTO keys (key, value, expires) VALUES (?, ?, ?)").run(
        ...[key, value, expires],
      );
    },
    async delete(key) {
      sql("DELETE FROM keys WHERE key = ?").run(key);
    },
    async list({ prefix }) {
      const rows = sql(
        "SELECT key AS name FROM keys WHERE substr(key, 1, ?) = ? AND (expires IS NULL OR expires > ?)",
      ).all(prefix.length, prefix, now()) as { name: string }[];
      return { keys: rows.map(({ name }) => ({ name })), list_complete: true };
    },
  };

  const box = (name: string): Box => {
    /** Someone who comes back after the 90 days starts again, swept or not. */
    const clearIfOld = () => {
      if (sql("SELECT 1 FROM kept WHERE box = ? AND expires <= ?").get(name, now())) clear();
    };
    const clear = () => {
      sql("DELETE FROM boxes WHERE box = ?").run(name);
      sql("DELETE FROM kept WHERE box = ?").run(name);
    };
    return {
      async get<T>(key: string) {
        clearIfOld();
        const row = sql("SELECT value FROM boxes WHERE box = ? AND key = ?").get(name, key) as
          { value: string } | undefined;
        return row && (JSON.parse(row.value) as T);
      },
      async put(key, value) {
        clearIfOld();
        sql("INSERT OR REPLACE INTO boxes (box, key, value) VALUES (?, ?, ?)").run(
          ...[name, key, JSON.stringify(value)],
        );
      },
      async putNew(key, value) {
        clearIfOld();
        const { changes } = sql(
          "INSERT OR IGNORE INTO boxes (box, key, value) VALUES (?, ?, ?)",
        ).run(name, key, JSON.stringify(value));
        return changes > 0;
      },
      async delete(key) {
        sql("DELETE FROM boxes WHERE box = ? AND key = ?").run(name, key);
      },
      async list<T>(prefix: string) {
        clearIfOld();
        const rows = sql(
          "SELECT key, value FROM boxes WHERE box = ? AND substr(key, 1, ?) = ? ORDER BY key",
        ).all(name, prefix.length, prefix) as { key: string; value: string }[];
        return new Map(rows.map(({ key, value }) => [key, JSON.parse(value) as T]));
      },
      async clear() {
        clear();
      },
      async keepFor(days) {
        clearIfOld();
        sql("INSERT OR REPLACE INTO kept (box, expires) VALUES (?, ?)").run(
          name,
          now() + days * DAY,
        );
      },
    };
  };

  /** Counts can be lost in a restart, so they stay in memory. */
  let counts = new Map<string, number>();
  let minute = 0;
  const count = async (key: string) => {
    const current = Math.floor(Date.now() / 60_000);
    if (current !== minute) [counts, minute] = [new Map(), current];
    const total = (counts.get(key) ?? 0) + 1;
    counts.set(key, total);
    return total;
  };

  return { keys, box, count };
}
