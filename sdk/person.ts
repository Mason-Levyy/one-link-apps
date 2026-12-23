/** One person's connections. Their MCP requests run in here too: on Cloudflare's
 * free plan a Worker gets 10 ms of CPU for a request and a Durable Object gets 30
 * seconds. */

import app from "#app";
import { DurableObject } from "cloudflare:workers";
import { McpServer, createMcpHandler } from "@modelcontextprotocol/server";

import type { Access } from "./define";
import { ShownError } from "./errors";
import { GoogleSignInExpired, googleClient, refreshGoogleToken } from "./google";
import { SERVICES, SERVICE_IDS, isGoogle, knownServices } from "./services";
import { registerSetupTools } from "./setup";
import { connectorInstructions } from "./setup/steps";

const DAY_MS = 86_400_000;
const FORGET_AFTER_DAYS = 90;
const RENEW_WITHIN_MS = 60_000;
const GOOGLE = "google_refresh_token";

const keyFor = (service: string) => (isGoogle(service) ? GOOGLE : `sign_in:${service}`);

export class Person extends DurableObject<Env> {
  private google: { token: string; expiresAt: number } | null = null;

  private get kv() {
    return this.ctx.storage.kv;
  }

  /** The services this person picked. */
  services(): string[] {
    return knownServices(this.kv.get<string[]>("services") ?? []);
  }

  isConnected(service: string): boolean {
    return this.kv.get(keyFor(service)) !== undefined;
  }

  /** Services that were left out are signed out. */
  pick(services: string[]): void {
    this.kv.put("services", services);
    for (const service of SERVICE_IDS) {
      if (services.includes(service)) continue;
      // Google services share one sign-in, which stays while any of them is picked.
      if (!isGoogle(service) || !services.some(isGoogle)) this.kv.delete(keyFor(service));
      SERVICES[service].clear?.(this.ctx.storage);
    }
    if (!services.some(isGoogle)) this.google = null;
  }

  /** It may be another account, so what was read with the old one goes. */
  keepSignIn(service: string, value: unknown): void {
    this.kv.put(keyFor(service), value);
    SERVICES[service].clear?.(this.ctx.storage);
  }

  keepGoogle(refreshToken: string): void {
    this.google = null;
    for (const service of this.services().filter(isGoogle)) this.keepSignIn(service, refreshToken);
  }

  setTimeZone(timeZone: string): void {
    this.kv.put("time_zone", timeZone);
  }

  override async fetch(request: Request): Promise<Response> {
    await this.putOffForgetting();
    const link = `${new URL(request.url).origin}/connect?services=${this.services().join(",")}`;
    return createMcpHandler(() => this.server(link)).fetch(request);
  }

  private server(link: string): McpServer {
    const { name } = app.about;
    const services = this.services();
    const server = new McpServer(
      { name: "one-link-app", title: name, version: String(app.release.version) },
      { instructions: connectorInstructions(services, link) },
    );
    app.tools?.(server, this.basics());
    for (const service of services) SERVICES[service].tools(server, this.access(service, link));
    registerSetupTools(server, { services, link });
    return server;
  }

  private basics() {
    return {
      env: this.env,
      storage: this.ctx.storage,
      timeZone: this.kv.get<string>("time_zone") ?? "UTC",
    };
  }

  private access(service: string, link: string): Access {
    const { name } = SERVICES[service];
    const key = keyFor(service);
    const expired = (): never => {
      this.kv.delete(key);
      throw new ShownError(`The ${name} sign-in has expired. To sign in again, open ${link}`);
    };
    const saved = <T>(): T => {
      const value = this.kv.get<T>(key);
      if (value === undefined) {
        throw new ShownError(`${name} isn't connected. To connect it, open ${link}`);
      }
      return value;
    };
    return {
      ...this.basics(),
      link,
      saved,
      save: (value) => this.kv.put(key, value),
      expired,
      googleToken: async (rejected) => {
        const kept = this.google;
        if (kept && kept.token !== rejected && kept.expiresAt - Date.now() > RENEW_WITHIN_MS) {
          return kept.token;
        }
        try {
          const renewed = await refreshGoogleToken(googleClient(this.env), saved<string>());
          const expiresAt = Date.now() + renewed.expiresIn * 1000;
          this.google = { token: renewed.accessToken, expiresAt };
          return renewed.accessToken;
        } catch (error) {
          if (error instanceof GoogleSignInExpired) return expired();
          throw error;
        }
      },
    };
  }

  /** Everything here is deleted once it has gone unused for a season. */
  private async putOffForgetting(): Promise<void> {
    const alarm = await this.ctx.storage.getAlarm();
    const next = Date.now() + FORGET_AFTER_DAYS * DAY_MS;
    if (!alarm || next - alarm > DAY_MS) await this.ctx.storage.setAlarm(next);
  }

  override alarm(): Promise<void> {
    return this.forget();
  }

  async forget(): Promise<void> {
    await this.ctx.storage.deleteAll();
    this.google = null;
  }
}
