/** What the kit needs from the place it runs. hosts/README.md says how to add one. */

import { GuestList, type Guests } from "./guest-list";
import { Person, type PersonApi } from "./person";

export interface Host {
  settings: Settings;
  /** Who keeps the data, for the privacy page, like "Cloudflare". */
  keeper: string;
  keys: Keys;
  person(id: string): PersonApi;
  guests: Guests;
  /** Whether this visitor has opened too many pages in the last minute. */
  tooMany(request: Request): Promise<boolean>;
}

/** Secrets and anything else that is set where the app is deployed. */
export interface Settings {
  /** The Google address that may make invites. */
  OWNER_EMAIL?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  [name: string]: unknown;
}

/** Short-lived text by key: sign-ins that are under way, and Claude's tokens. It has
 * the shape of Workers KV, because the OAuth library expects that. */
export interface Keys {
  get(key: string): Promise<string | null>;
  get<T>(key: string, type: "json" | { type: "json" }): Promise<T | null>;
  /** expirationTtl is in seconds, and expiration is a time in seconds. */
  put(
    key: string,
    value: string,
    options?: { expirationTtl?: number; expiration?: number },
  ): Promise<void>;
  delete(key: string): Promise<void>;
  /** Every key that starts with prefix, or a page of them and a cursor. */
  list(options: { prefix: string; limit?: number; cursor?: string }): Promise<{
    keys: { name: string }[];
    list_complete: boolean;
    cursor?: string;
  }>;
}

/** Values that JSON can hold, by key. */
export interface Storage {
  get<T>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  /** What has a key that starts with prefix, in the order of the keys. */
  list<T>(prefix: string): Promise<Map<string, T>>;
}

/** Storage for one person, or for the guest list. */
export interface Box extends Storage {
  /** Saves it only if the key is free, and says whether it was. Two calls at the
   * same moment can't both get true. */
  putNew(key: string, value: unknown): Promise<boolean>;
  /** Deletes everything in the box. */
  clear(): Promise<void>;
  /** Deletes everything if this isn't called again within that many days. */
  keepFor(days: number): Promise<void>;
}

/** A part of the storage, so that a service can't touch what isn't its own. */
export function within(storage: Storage, prefix: string): Storage {
  return {
    get: (key) => storage.get(prefix + key),
    put: (key, value) => storage.put(prefix + key, value),
    delete: (key) => storage.delete(prefix + key),
    async list<T>(start: string) {
      const found = await storage.list<T>(prefix + start);
      return new Map([...found].map(([key, value]) => [key.slice(prefix.length), value]));
    },
  };
}

const VISITS_A_MINUTE = 20;

export interface Parts {
  settings: Settings;
  keeper: string;
  keys: Keys;
  box(name: string): Box;
  /** Adds one to a count that starts again after a minute, and returns it. */
  count(key: string): Promise<number>;
  /** The visitor's address, from something that a visitor can't make up. */
  visitor(request: Request): string | null;
}

/** A host made of a database. */
export function hostFrom({ box, count, visitor, ...rest }: Parts): Host {
  return {
    ...rest,
    person: (id) => new Person(box(`person:${id}`), rest.settings),
    guests: new GuestList(box("guests")),
    async tooMany(request) {
      const address = visitor(request);
      return address !== null && (await count(`visits:${address}`)) > VISITS_A_MINUTE;
    },
  };
}
