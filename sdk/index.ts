/** What an app imports. */

import type { App } from "./define";

export { ShownError } from "./errors";
export type { About, Access, App, Release, Service, SignInForm } from "./define";
export type { Storage } from "./host";

/** Checks an app's parts against what the kit needs, in your editor. */
export const defineApp = (app: App): App => app;

/** A tool's answer: any value, as the JSON that Claude and the page read. */
export const reply = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value) }],
});
