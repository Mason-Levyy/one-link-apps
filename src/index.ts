import app from "#app";
import { OAuthProvider } from "@cloudflare/workers-oauth-provider";

import { looksLikeCode } from "./guest-list";
import { signInPages } from "./sign-in";

export { GuestList } from "./guest-list";
export { Person } from "./person";

const mcp = {
  fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const { person } = ctx.props as { person: string };
    return env.PERSON.get(env.PERSON.idFromName(person)).fetch(request);
  },
};

const SESSION_SECONDS = 90 * 86400;

const METADATA = "/.well-known/oauth-protected-resource";

/** Made for each request, because the Worker's address isn't known until it is
 * deployed. The resource is the address Claude was given as the connector's. */
function provider(origin: string, resourcePath = "/mcp"): OAuthProvider<Env> {
  return new OAuthProvider<Env>({
    apiRoute: resourcePath,
    apiHandler: mcp,
    defaultHandler: signInPages,
    authorizeEndpoint: "/authorize",
    tokenEndpoint: "/token",
    clientRegistrationEndpoint: "/register",
    clientIdMetadataDocumentEnabled: true,
    resourceMetadata: {
      resource: origin + resourcePath,
      authorization_servers: [origin],
      resource_name: app.about.name,
    },
    refreshTokenTTL: SESSION_SECONDS,
    refreshTokenIdleTTL: SESSION_SECONDS,
  });
}

/** Pages anyone can open that write to storage or look something up. The free
 * plan's daily storage writes run out long before its requests do. */
const COSTLY = /^\/(authorize|register|connect|invites?|join\/.*)$/;

async function tooMany(request: Request, env: Env): Promise<boolean> {
  const visitor = request.headers.get("cf-connecting-ip");
  if (!visitor || !COSTLY.test(new URL(request.url).pathname)) return false;
  return !(await env.STRANGERS.limit({ key: visitor })).success;
}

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
async function answer(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(request.url);
  const { origin, pathname, searchParams } = url;
  const inviteIn = (address: string | null, prefix: string) => {
    const code = address?.startsWith(`${prefix}/`) ? address.slice(prefix.length + 1) : "";
    return looksLikeCode(code) ? code : null;
  };

  if (inviteIn(pathname, `${METADATA}/mcp`)) {
    return provider(origin, pathname.slice(METADATA.length)).fetch(request, env, ctx);
  }
  if (inviteIn(pathname, "/mcp")) {
    url.pathname = "/mcp";
    const reply = await provider(origin).fetch(new Request(url, request), env, ctx);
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
  return provider(origin).fetch(forwarded, env, ctx);
}

export default {
  async fetch(request, env, ctx) {
    if (await tooMany(request, env)) {
      return unlisted(new Response("Too many requests", { status: 429 }));
    }
    return unlisted(await answer(request, env, ctx));
  },
} satisfies ExportedHandler<Env>;
