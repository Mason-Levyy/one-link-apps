/** The kit on Vercel: one function that answers everything, with Upstash Redis from
 * Vercel's marketplace. build.mjs bundles it. */

import { hostFrom } from "../../sdk/host";
import { listener } from "../node/listener";
import { redisOver, redisStorage } from "./redis";

const { env } = process;
const url = env.KV_REST_API_URL ?? env.UPSTASH_REDIS_REST_URL;
const token = env.KV_REST_API_TOKEN ?? env.UPSTASH_REDIS_REST_TOKEN;
if (!url || !token)
  throw new Error("Connect an Upstash Redis database. See hosts/vercel/README.md");

const host = hostFrom({
  settings: env,
  keeper: "Vercel, which runs this service, and Upstash, which keeps its database",
  // Vercel sets this header itself, over anything a visitor sends.
  visitor: (request) => request.headers.get("x-real-ip"),
  ...redisStorage(redisOver(url, token)),
});

// Vercel only passes on requests for addresses that belong to the project.
export default listener(host, ({ headers }) => `https://${headers.host}`);
