/** What the tests in test/sdk need from a host. Import it from "#host": the same
 * tests run once for each host in vitest.config.ts. */

import type { Settings } from "../../sdk/host";
import type { PersonApi } from "../../sdk/person";

export interface Harness {
  /** Each one is a getter, so a test can replace it with vi.spyOn. */
  settings: Settings;
  /** The header that says who is visiting. */
  VISITOR: string;
  send(request: Request): Promise<Response>;
  personOf(id: string): PersonApi;
  /** A value in someone's storage, or undefined. */
  stored(person: string, key: string): Promise<unknown>;
}

export const testSettings: Settings = {
  get OWNER_EMAIL() {
    return "Owner@example.com";
  },
  get GOOGLE_CLIENT_ID() {
    return "google-client";
  },
  get GOOGLE_CLIENT_SECRET() {
    return "google-secret";
  },
};
