/** Every request, on any host: Claude's sign-in and tools, and the pages people see. */

import app from "#app";
import { OAuthProvider, type OAuthHelpers } from "@cloudflare/workers-oauth-provider";

import { looksLikeCode } from "./guest-list";
import type { Host } from "./host";
import { signInPages } from "./sign-in";

const SESSION_SECONDS = 90 * 86400;

const METADATA = "/.well-known/oauth-protected-resource";

/** The library says it is for Workers. It runs anywhere that has web standards, and
 * needs only its storage and this much of a Worker's context. */
interface Context {
  props: { person: string };
  waitUntil(work: Promise<unknown>): void;
  passThroughOnException(): void;
}

/** On Cloudflare a fetch can't reach private addresses. Elsewhere it might, so Claude
 * registers itself instead of having us fetch the address it gives. */
const canFetchStrangers = () =>
  Boolean(
    (globalThis as { Cloudflare?: { compatibilityFlags?: Record<string, boolean> } }).Cloudflare
      ?.compatibilityFlags?.global_fetch_strictly_public,
  );

/** Made for each request, because the address isn't known until it is deployed. The
 * resource is the address Claude was given as the connector's. */
function provider(host: Host, origin: string, resourcePath = "/mcp") {
  const oauth = new OAuthProvider<any>({
    apiRoute: resourcePath,
    apiHandler: {
      fetch: (request: Request, _: unknown, context: any) =>
        host.person((context as Context).props.person).fetch(request),
    },
    defaultHandler: {
      fetch: (request: Request, env: { OAUTH_PROVIDER: OAuthHelpers }) =>
        signInPages(request, { ...host, oauth: env.OAUTH_PROVIDER }),
    },
    authorizeEndpoint: "/authorize",
    tokenEndpoint: "/token",
    clientRegistrationEndpoint: "/register",
    clientIdMetadataDocumentEnabled: canFetchStrangers(),
    resourceMetadata: {
      resource: origin + resourcePath,
      authorization_servers: [origin],
      resource_name: app.about.name,
    },
    refreshTokenTTL: SESSION_SECONDS,
    refreshTokenIdleTTL: SESSION_SECONDS,
  });
  const context: Context = {
    props: { person: "" },
    waitUntil: (work) => void work.catch(console.error),
    passThroughOnException() {},
  };
  return (request: Request): Promise<Response> =>
    oauth.fetch(request, { OAUTH_KV: host.keys }, context as any);
}

/** Pages anyone can open that write to storage or look something up. A free plan's
 * storage runs out long before its requests do. */
const COSTLY = /^\/(authorize|register|connect|invites?|join\/.*)$/;

/** No robots.txt: search engines have to read this header to obey it, and
 * Claude has to be allowed to read invite links. */
function unlisted(answer: Response): Response {
  const response = new Response(answer.body, answer);
  response.headers.set("x-robots-tag", "noindex, nofollow");
  return response;
}

/** An invited person's connector address is /mcp/<invite code>. Claude repeats
 * it as the OAuth resource, which brings the invite to the sign-in page. Past
 * that point it is the same connector as /mcp, so every token is for /mcp. */
async function answer(request: Request, host: Host): Promise<Response> {
  const url = new URL(request.url);
  const { origin, pathname, searchParams } = url;
  const inviteIn = (address: string | null, prefix: string) => {
    const code = address?.startsWith(`${prefix}/`) ? address.slice(prefix.length + 1) : "";
    return looksLikeCode(code) ? code : null;
  };

  if (inviteIn(pathname, `${METADATA}/mcp`)) {
    return provider(host, origin, pathname.slice(METADATA.length))(request);
  }
  if (inviteIn(pathname, "/mcp")) {
    url.pathname = "/mcp";
    const reply = await provider(host, origin)(new Request(url, request));
    const challenge = reply.headers.get("www-authenticate");
    if (!challenge) return reply;
    const response = new Response(reply.body, reply);
    response.headers.set(
      "www-authenticate",
      challenge.replace(`${METADATA}/mcp"`, `${METADATA}${pathname}"`),
    );
    return response;
  }
  let forwarded = request;
  if (pathname === "/authorize") {
    const invite = inviteIn(searchParams.get("resource"), `${origin}/mcp`);
    if (invite) {
      searchParams.set("resource", `${origin}/mcp`);
      searchParams.set("invite", invite);
      forwarded = new Request(url, request);
    }
  }
  if (pathname === "/token" && request.method === "POST") {
    const form = new URLSearchParams(await request.clone().text());
    if (inviteIn(form.get("resource"), `${origin}/mcp`)) {
      form.set("resource", `${origin}/mcp`);
      forwarded = new Request(request, { body: form.toString() });
    }
  }
  return provider(host, origin)(forwarded);
}

export async function serve(request: Request, host: Host): Promise<Response> {
  if (COSTLY.test(new URL(request.url).pathname) && (await host.tooMany(request))) {
    return unlisted(new Response("Too many requests", { status: 429 }));
  }
  return unlisted(await answer(request, host));
}
