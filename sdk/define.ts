/** The shape of an app. docs/reference.md goes through it with examples. */

import type { McpServer } from "@modelcontextprotocol/server";

import type { Settings, Storage } from "./host";

export interface App {
  about: About;
  /** The page, with a <!-- one-link --> line where the update button goes. */
  page: string;
  /** What Claude asks during setup, and what it works out by itself. */
  ask: string;
  /** What Claude saves and schedules once the page exists. */
  create: string;
  /** The saved data's format, and the rules for looking after it. */
  guide: string;
  /** Written by `npm run release`. */
  release: Release;
  /** Outside services to pick from and sign in to. */
  services?: Record<string, Service>;
  /** Tools that need no sign-in of their own. */
  tools?(server: McpServer, access: Pick<Access, "env" | "storage" | "timeZone">): void;
}

export interface About {
  /** The app's name, also its connector's and its page's. */
  name: string;
  /** Finishes "Help me set up <name>, my ...". */
  kind: string;
  /** One or two sentences on the invite page, for the person. */
  intro: string;
  /** For an app Claude keeps helping with: the standing instruction saved in the
   * project or channel it lives in, 500 characters at most. Leave it out for an
   * app that is only a page. */
  home?: string;
  /** What the page uses besides saved data, this connector and updating itself. */
  capabilities?: Record<string, unknown>;
  /** This connector's tools that the page calls. */
  pageTools?: string[];
  /** Other connectors the page calls. Only list ones that everyone has. */
  otherConnectors?: { server: string; tools: string[] }[];
}

export interface Release {
  version: number;
  /** Goes up when the page declares something new, which only Claude can grant. */
  access: number;
  /** What changed, in one line. People see it before they update. */
  notes: string;
  /** SHA-256 of what was released, to notice a change without a release. */
  page: string;
  declares: string;
}

export interface Service {
  name: string;
  /** One line under its name in the picker. */
  about: string;
  /** For a Google service: what to ask for on Google's own screen. */
  googleScopes?: string[];
  /** For any other service: its sign-in form. */
  signIn?: SignInForm;
  tools(server: McpServer, access: Access): void;
}

export interface SignInForm {
  /** The HTML inside the form. */
  fields: string;
  /** Returns what to store. A ShownError is shown above the form. */
  submit(form: FormData): Promise<unknown>;
}

/** One person's side of a service. Everything here is theirs alone. */
export interface Access {
  /** Your settings and secrets, by name. */
  env: Settings;
  /** What the tools want to keep. It is deleted when the person signs out or changes
   * account. */
  storage: Storage;
  timeZone: string;
  /** Where the person signs in again. Put it in errors that signing in fixes. */
  link: string;
  /** What the sign-in form stored. Without a sign-in, Claude gets the link to it. */
  saved<T>(): Promise<T>;
  /** Replaces what the form stored, such as renewed tokens. */
  save(value: unknown): Promise<void>;
  /** Signs them out, and gives Claude the link to sign in again. */
  expired(): Promise<never>;
  /** An access token for Google. `rejected` is one that Google just refused. */
  googleToken(rejected?: string): Promise<string>;
}
