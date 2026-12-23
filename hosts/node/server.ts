/** The kit as a plain Node server, for any host that runs one. */

import { mkdirSync } from "node:fs";
import { createServer } from "node:http";
import { dirname } from "node:path";

import { hostFrom } from "../../sdk/host";
import { listener } from "./listener";
import { sqliteStorage } from "./sqlite";

const { env } = process;
const port = Number(env.PORT ?? 3000);
const origin = new URL(env.APP_URL ?? `http://localhost:${port}`).origin;
const file = env.DATA_FILE ?? "data/app.db";
/** Set by the listener below, never by a visitor. */
const ADDRESS = "x-visitor-address";

mkdirSync(dirname(file), { recursive: true });
const host = hostFrom({
  settings: env,
  keeper: "the person who invited you, on their own server",
  visitor: (request) => request.headers.get(ADDRESS),
  ...sqliteStorage(file),
});
const answer = listener(host, () => origin);

createServer((message, response) => {
  // Behind a proxy, the last address is the one the proxy saw. Say so with TRUST_PROXY.
  const forwarded = message.headersDistinct["x-forwarded-for"]?.at(-1)?.split(",").at(-1)?.trim();
  const address = (env.TRUST_PROXY && forwarded) || message.socket.remoteAddress || "unknown";
  message.headersDistinct[ADDRESS] = [address];
  void answer(message, response);
}).listen(port, () => console.log(`${origin} is ready`));
