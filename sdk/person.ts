/** One person's connections, and the tools they give Claude. */

import app from "#app";
import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";

import type { Access } from "./define";
import { ShownError } from "./errors";
import { GoogleSignInExpired, googleClient, refreshGoogleToken } from "./google";
import { type Box, type Settings, within } from "./host";
import { SERVICES, SERVICE_IDS, isGoogle, knownServices } from "./services";
import { registerSetupTools } from "./setup";
import { connectorInstructions } from "./setup/steps";

const FORGET_AFTER_DAYS = 90;
const RENEW_WITHIN_MS = 60_000;
const GOOGLE = "google_refresh_token";
const GOOGLE_ACCESS = "google_access_token";

const keyFor = (service: string) => (isGoogle(service) ? GOOGLE : `sign_in:${service}`);

/** Where a service's tools keep what they store, and the app's own tools. */
const kept = (service: string) => `service:${service}:`;
const KEPT_BY_APP = "app:";

export type PersonApi = Pick<
  Person,
  | "services"
  | "isConnected"
  | "pick"
  | "keepSignIn"
  | "keepGoogle"
  | "setTimeZone"
  | "fetch"
  | "forget"
>;

export class Person {
  constructor(
    private readonly box: Box,
    private readonly settings: Settings,
  ) {}

  /** The services this person picked. */
  async services(): Promise<string[]> {
    return knownServices((await this.box.get<string[]>("services")) ?? []);
  }

  async isConnected(service: string): Promise<boolean> {
    return (await this.box.get(keyFor(service))) !== undefined;
  }

  /** Services that were left out are signed out. */
  async pick(services: string[]): Promise<void> {
    await this.box.put("services", services);
    await this.box.keepFor(FORGET_AFTER_DAYS);
    for (const service of SERVICE_IDS) {
      if (services.includes(service)) continue;
      // Google services share one sign-in, which stays while any of them is picked.
      if (!isGoogle(service) || !services.some(isGoogle)) await this.box.delete(keyFor(service));
      await this.clear(service);
    }
    if (!services.some(isGoogle)) await this.box.delete(GOOGLE_ACCESS);
  }

  /** It may be another account, so what was read with the old one goes. */
  async keepSignIn(service: string, value: unknown): Promise<void> {
    await this.box.put(keyFor(service), value);
    await this.clear(service);
  }

  async keepGoogle(refreshToken: string): Promise<void> {
    await this.box.delete(GOOGLE_ACCESS);
    for (const service of (await this.services()).filter(isGoogle)) {
      await this.keepSignIn(service, refreshToken);
    }
  }

  async setTimeZone(timeZone: string): Promise<void> {
    await this.box.put("time_zone", timeZone);
  }

  async fetch(request: Request): Promise<Response> {
    const [services, timeZone] = await Promise.all([
      this.services(),
      this.box.get<string>("time_zone"),
      this.box.keepFor(FORGET_AFTER_DAYS),
    ]);
    const link = `${new URL(request.url).origin}/connect?services=${services.join(",")}`;
    const make = () => this.server(services, timeZone ?? "UTC", link);
    return createMcpHandler(make).fetch(request);
  }

  async forget(): Promise<void> {
    await this.box.clear();
  }

  private async clear(service: string): Promise<void> {
    const stored = await this.box.list(kept(service));
    await Promise.all([...stored.keys()].map((key) => this.box.delete(key)));
  }

  private server(services: string[], timeZone: string, link: string): McpServer {
    const { name } = app.about;
    const server = new McpServer(
      { name: "one-link-app", title: name, version: String(app.release.version) },
      { instructions: connectorInstructions(services, link) },
    );
    const env = this.settings;
    app.tools?.(server, { env, timeZone, storage: within(this.box, KEPT_BY_APP) });
    for (const service of services) {
      SERVICES[service].tools(server, {
        env,
        timeZone,
        storage: within(this.box, kept(service)),
        link,
        ...this.signIn(service, link),
      });
    }
    registerSetupTools(server, { services, link });
    return server;
  }

  private signIn(
    service: string,
    link: string,
  ): Pick<Access, "saved" | "save" | "expired" | "googleToken"> {
    const { name } = SERVICES[service];
    const key = keyFor(service);
    const expired = async (): Promise<never> => {
      await this.box.delete(key);
      throw new ShownError(`The ${name} sign-in has expired. To sign in again, open ${link}`);
    };
    const saved = async <T>(): Promise<T> => {
      const value = await this.box.get<T>(key);
      if (value === undefined) {
        throw new ShownError(`${name} isn't connected. To connect it, open ${link}`);
      }
      return value;
    };
    return {
      saved,
      save: (value) => this.box.put(key, value),
      expired,
      googleToken: async (rejected) => {
        const refreshToken = await saved<string>();
        const held = await this.box.get<{ token: string; expiresAt: number }>(GOOGLE_ACCESS);
        if (held && held.token !== rejected && held.expiresAt - Date.now() > RENEW_WITHIN_MS) {
          return held.token;
        }
        try {
          const renewed = await refreshGoogleToken(googleClient(this.settings), refreshToken);
          const expiresAt = Date.now() + renewed.expiresIn * 1000;
          await this.box.put(GOOGLE_ACCESS, { token: renewed.accessToken, expiresAt });
          return renewed.accessToken;
        } catch (error) {
          if (error instanceof GoogleSignInExpired) return expired();
          throw error;
        }
      },
    };
  }
}
