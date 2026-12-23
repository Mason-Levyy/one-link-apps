/** The kit on Cloudflare: a Durable Object for each person and one for the guest
 * list, Workers KV for what expires, and a rate limit for strangers. */

import { DurableObject } from "cloudflare:workers";

import { GuestList as Guests } from "../../sdk/guest-list";
import type { Box, Host, Keys, Settings } from "../../sdk/host";
import { Person as OnePerson } from "../../sdk/person";
import { serve } from "../../sdk/server";

const DAY_MS = 86_400_000;

const settingsOf = (env: Env) => env as Env & Settings;

/** A Durable Object does one thing at a time, so reading and then writing is safe. */
function boxIn(storage: DurableObjectStorage): Box {
  return {
    get: async <T>(key: string) => storage.kv.get<T>(key),
    put: async (key, value) => storage.kv.put(key, value),
    delete: async (key) => void storage.kv.delete(key),
    list: async <T>(prefix: string) => new Map(storage.kv.list<T>({ prefix })),
    async putNew(key, value) {
      if (storage.kv.get(key) !== undefined) return false;
      storage.kv.put(key, value);
      return true;
    },
    clear: () => storage.deleteAll(),
    async keepFor(days) {
      const alarm = await storage.getAlarm();
      const next = Date.now() + days * DAY_MS;
      if (!alarm || next - alarm > DAY_MS) await storage.setAlarm(next);
    },
  };
}

/** Tools run in here too: on the free plan a Worker gets 10 ms of CPU for a request
 * and a Durable Object gets 30 seconds. */
export class Person extends DurableObject<Env> {
  private readonly one = new OnePerson(boxIn(this.ctx.storage), settingsOf(this.env));

  services() {
    return this.one.services();
  }
  isConnected(service: string) {
    return this.one.isConnected(service);
  }
  pick(services: string[]) {
    return this.one.pick(services);
  }
  keepSignIn(service: string, value: unknown) {
    return this.one.keepSignIn(service, value);
  }
  keepGoogle(refreshToken: string) {
    return this.one.keepGoogle(refreshToken);
  }
  setTimeZone(timeZone: string) {
    return this.one.setTimeZone(timeZone);
  }
  forget() {
    return this.one.forget();
  }
  override fetch(request: Request) {
    return this.one.fetch(request);
  }
  /** Set by keepFor: nobody has used this for that long. */
  override alarm() {
    return this.one.forget();
  }
}

export class GuestList extends DurableObject<Env> {
  private readonly guests = new Guests(boxIn(this.ctx.storage));

  invite(name: string) {
    return this.guests.invite(name);
  }
  invites() {
    return this.guests.invites();
  }
  has(code: string) {
    return this.guests.has(code);
  }
  admit(person: string, email: string, code: string | null) {
    return this.guests.admit(person, email, code);
  }
  cancel(code: string) {
    return this.guests.cancel(code);
  }
}

const hostOf = (env: Env): Host => ({
  settings: settingsOf(env),
  keeper: "Cloudflare, which runs this service",
  keys: env.OAUTH_KV as Keys,
  person: (id) => env.PERSON.get(env.PERSON.idFromName(id)),
  guests: env.GUEST_LIST.get(env.GUEST_LIST.idFromName("guests")),
  async tooMany(request) {
    const visitor = request.headers.get("cf-connecting-ip");
    return visitor !== null && !(await env.STRANGERS.limit({ key: visitor })).success;
  },
});

export default {
  fetch: (request, env) => serve(request, hostOf(env)),
} satisfies ExportedHandler<Env>;
