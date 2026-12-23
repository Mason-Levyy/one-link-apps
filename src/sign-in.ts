/** The steps in the browser: pick services, sign in with Google, then with each service.
 *
 * Google says who the person is, and is asked for more only if they picked a Google
 * service. Claude starts at /authorize; /connect runs the same steps to change
 * services or sign in again, without touching the connector in Claude. */

import {
  type AuthRequest,
  AuthorizationError,
  CimdFetchError,
  type OAuthHelpers,
  authorizationErrorRedirect,
} from "@cloudflare/workers-oauth-provider";

import { ShownError } from "./errors";
import { exchangeGoogleCode, googleAuthorizeUrl, googleClient } from "./google";
import { codeFrom, looksLikeCode } from "./guest-list";
import {
  connectPage,
  consentPage,
  guestsPage,
  homePage,
  invitePage,
  messagePage,
  missingAccessPage,
  privacyPage,
  serviceSignInPage,
} from "./pages";
import { SERVICES, SERVICE_IDS, googleScopes, isGoogle, knownServices } from "./services";
import { addLink, CONNECTORS_LINK, joinPage } from "./setup/invite";

type SignInEnv = Env & { OAUTH_PROVIDER: OAuthHelpers };

const COOKIE = "__Host-sign-in";
const STEPS_LAST_SECONDS = 15 * 60;
const MANAGING_COOKIE = "__Host-managing";
const MANAGING_LASTS_SECONDS = 12 * 60 * 60;

const nothingHere = () => new Response("Not found", { status: 404 });

/** Where a browser is in the steps. The id sits in a cookie; KV can serve an old
 * copy of a changed key, so every step saves its progress under a new id. */
interface Progress {
  /** What Claude asked for, or null for /connect. */
  request: AuthRequest | null;
  /** Someone signing in to manage invites, not to connect their data. */
  managing?: boolean;
  invite?: string | null;
  /** The services they picked, and the browser's time zone. */
  services: string[];
  timeZone?: string;
  person?: string;
  /** Picked services still to sign in to. */
  left?: string[];
}

function redirect(location: string, headers = new Headers()): Response {
  headers.set("location", location);
  headers.set("cache-control", "no-store");
  return new Response(null, { status: 302, headers });
}

async function save(env: Env, progress: Progress): Promise<{ id: string; cookie: string }> {
  const id = crypto.randomUUID() + crypto.randomUUID();
  await env.OAUTH_KV.put(`sign-in:${id}`, JSON.stringify(progress), {
    expirationTtl: STEPS_LAST_SECONDS,
  });
  const cookie = `${COOKIE}=${id}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${STEPS_LAST_SECONDS}`;
  return { id, cookie };
}

function readCookie(request: Request, name: string): string | undefined {
  const cookies = request.headers.get("cookie") ?? "";
  return cookies.match(new RegExp(`(?:^|; )${name}=([\\w-]+)`))?.[1];
}

async function resume(request: Request, env: Env): Promise<{ id: string; progress: Progress }> {
  const id = readCookie(request, COOKIE);
  const progress = id && (await env.OAUTH_KV.get<Progress>(`sign-in:${id}`, "json"));
  if (!progress) {
    throw new ShownError(
      "This sign-in ran out of time or was opened in another browser. Start again.",
    );
  }
  return { id, progress };
}

async function toGoogle(
  request: Request,
  env: Env,
  progress: Progress,
  headers = new Headers(),
): Promise<Response> {
  const redirectUri = new URL("/google/callback", request.url).href;
  const client = googleClient(env);
  const { id, cookie } = await save(env, progress);
  headers.append("set-cookie", cookie);
  const options = {
    redirectUri,
    state: id,
    scopes: googleScopes(progress.services),
  };
  return redirect(googleAuthorizeUrl(client, options), headers);
}

function isOwner(env: Env, email: string): boolean {
  const owner = env.OWNER_EMAIL?.trim().toLowerCase();
  return Boolean(owner) && email.toLowerCase() === owner;
}

const personFor = (env: Env, id: string) => env.PERSON.get(env.PERSON.idFromName(id));
const guestList = (env: Env) => env.GUEST_LIST.get(env.GUEST_LIST.idFromName("guests"));

/** The invite in the connector's address, which src/index.ts takes out of it. */
const inviteIn = (request: Request) => new URL(request.url).searchParams.get("invite");

function isTimeZone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

function picks(form: FormData): Pick<Progress, "services" | "timeZone"> {
  const services = knownServices(form.getAll("service").map(String));
  if (SERVICE_IDS.length && !services.length) {
    throw new ShownError("Go back and select at least one.");
  }
  const timeZone = String(form.get("time_zone") ?? "");
  return isTimeZone(timeZone) ? { services, timeZone } : { services };
}

async function askConsent(request: Request, env: SignInEnv): Promise<Response> {
  const asked = await env.OAUTH_PROVIDER.parseAuthRequest(request);
  const details = await env.OAUTH_PROVIDER.describeConsent(asked);
  const { handle, headers } = await env.OAUTH_PROVIDER.beginConsent(asked);
  return consentPage(details, handle, headers, inviteIn(request) !== null);
}

async function answerConsent(request: Request, env: SignInEnv): Promise<Response> {
  const form = await request.formData();
  const handle = String(form.get("handle"));
  if (form.get("decision") !== "approve") {
    const denied = await env.OAUTH_PROVIDER.denyConsent(request, handle);
    return redirect(denied.redirectTo, denied.headers);
  }
  const picked = picks(form);
  const approved = await env.OAUTH_PROVIDER.approveConsent(request, handle);
  const invite = inviteIn(request) ?? codeFrom(String(form.get("invite") ?? ""));
  const progress = { ...picked, request: approved.request, invite };
  return toGoogle(request, env, progress, approved.headers);
}

async function fromGoogle(request: Request, env: SignInEnv): Promise<Response> {
  const { id, progress } = await resume(request, env);
  const params = new URL(request.url).searchParams;
  if (params.get("state") !== id) throw new ShownError("This sign-in didn't match. Start again.");
  await env.OAUTH_KV.delete(`sign-in:${id}`);
  const code = params.get("code");
  if (!code) {
    if (progress.request)
      return redirect(authorizationErrorRedirect(progress.request, "access_denied"));
    return messagePage("Not connected", "The Google sign-in was cancelled. Nothing changed.");
  }
  const redirectUri = new URL("/google/callback", request.url).href;
  const google = await exchangeGoogleCode(googleClient(env), { code, redirectUri });
  const owner = google.emailVerified && isOwner(env, google.email);
  if (progress.managing) return owner ? startManaging(env) : nothingHere();
  const invite = progress.invite ?? null;
  // The owner needs no invite, but one they use is taken like any other.
  const joined =
    google.emailVerified && (await guestList(env).admit(google.sub, google.email, invite));
  if (!owner && !joined) {
    const { cookie } = await save(env, { ...progress, invite: null });
    const refused = invitePage(google.email);
    refused.headers.append("set-cookie", cookie);
    return refused;
  }
  const person = personFor(env, google.sub);
  await person.pick(progress.services);
  if (progress.timeZone) await person.setTimeZone(progress.timeZone);
  const signedIn = {
    ...progress,
    person: google.sub,
    left: progress.services.filter((service) => SERVICES[service].signIn),
  };
  const asked = progress.services.filter(isGoogle);
  if (asked.length) {
    if (google.refreshToken) await person.keepGoogle(google.refreshToken);
    const missing = asked.filter((service) =>
      SERVICES[service].googleScopes?.some((scope) => !google.granted.has(scope)),
    );
    if (!google.refreshToken || missing.length) {
      const { cookie } = await save(env, signedIn);
      const names = (missing.length ? missing : asked).map((service) => SERVICES[service].name);
      const answer = missingAccessPage(names);
      answer.headers.append("set-cookie", cookie);
      return answer;
    }
  }
  return next(env, signedIn);
}

/** On to the next service that needs a sign-in, or back to Claude. */
async function next(env: SignInEnv, progress: Progress): Promise<Response> {
  if (!progress.person) return redirect("/google");
  const service = progress.left?.[0];
  if (service) {
    const { cookie } = await save(env, progress);
    return redirect(`/sign-in/${service}`, new Headers({ "set-cookie": cookie }));
  }
  if (!progress.request) {
    return messagePage(
      "You're connected",
      "Go back to Claude and try again. If you changed what is connected, start a new chat.",
    );
  }
  const { redirectTo } = await env.OAUTH_PROVIDER.completeAuthorization({
    request: progress.request,
    userId: progress.person,
    metadata: {},
    scope: progress.request.scope,
    props: { person: progress.person },
  });
  return redirect(redirectTo);
}

/** The sign-in page for the first service that is left. */
async function serviceSignIn(request: Request, env: SignInEnv): Promise<Response> {
  const { id, progress } = await resume(request, env);
  const { person: personId, left = [] } = progress;
  const [service, ...others] = left;
  const signIn = service && SERVICES[service].signIn;
  if (!personId || !signIn || new URL(request.url).pathname !== `/sign-in/${service}`) {
    return next(env, progress);
  }
  const person = personFor(env, personId);
  const ask = async (error?: string) =>
    serviceSignInPage(SERVICES[service].name, signIn.fields, {
      connected: await person.isConnected(service),
      error,
    });
  if (request.method === "GET") return ask();

  const form = await request.formData();
  if (form.get("action") === "sign-in") {
    try {
      await person.keepSignIn(service, await signIn.submit(form));
    } catch (error) {
      if (error instanceof ShownError) return ask(error.message);
      throw error;
    }
  }
  await env.OAUTH_KV.delete(`sign-in:${id}`);
  return next(env, { ...progress, left: others });
}

/** Someone who was turned away is back with an invite link. */
async function answerInvite(request: Request, env: Env): Promise<Response> {
  const { progress } = await resume(request, env);
  const invite = codeFrom(String((await request.formData()).get("invite")));
  if (!invite || !(await guestList(env).has(invite))) {
    throw new ShownError("That invite link doesn't work. Check it, or ask for a new one.");
  }
  return toGoogle(request, env, { ...progress, invite });
}

async function join(origin: string, env: Env, path: string): Promise<Response> {
  const [code, step, ...rest] = path.split("/");
  if (rest.length || ![undefined, "add", "connect"].includes(step)) return nothingHere();
  if (!looksLikeCode(code) || !(await guestList(env).has(code))) return nothingHere();
  const connectorUrl = `${origin}/mcp/${code}`;
  if (step === "connect") return redirect(CONNECTORS_LINK);
  if (step === "add") return redirect(addLink(connectorUrl));
  return joinPage({ inviteUrl: `${origin}/join/${code}`, connectorUrl });
}

async function startManaging(env: Env): Promise<Response> {
  const id = crypto.randomUUID() + crypto.randomUUID();
  await env.OAUTH_KV.put(`managing:${id}`, "yes", { expirationTtl: MANAGING_LASTS_SECONDS });
  const cookie = `${MANAGING_COOKIE}=${id}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${MANAGING_LASTS_SECONDS}`;
  return redirect("/invites", new Headers({ "set-cookie": cookie }));
}

async function isManaging(request: Request, env: Env): Promise<boolean> {
  const id = readCookie(request, MANAGING_COOKIE);
  return id !== undefined && (await env.OAUTH_KV.get(`managing:${id}`)) !== null;
}

async function showInvites(request: Request, env: Env): Promise<Response> {
  if (!(await isManaging(request, env))) {
    return toGoogle(request, env, { request: null, managing: true, services: [] });
  }
  return guestsPage(new URL(request.url).origin, await guestList(env).invites());
}

async function changeInvites(request: Request, env: SignInEnv): Promise<Response> {
  if (!(await isManaging(request, env))) return redirect("/invites");
  const form = await request.formData();
  if (form.get("action") === "invite") await guestList(env).invite(String(form.get("name")));
  if (form.get("action") === "cancel") {
    const person = await guestList(env).cancel(String(form.get("code")));
    if (person) await remove(env, person);
  }
  return redirect("/invites");
}

async function remove(env: SignInEnv, person: string): Promise<void> {
  const { items } = await env.OAUTH_PROVIDER.listUserGrants(person);
  await Promise.all(items.map(({ id }) => env.OAUTH_PROVIDER.revokeGrant(id, person)));
  await personFor(env, person).forget();
}

async function route(request: Request, env: SignInEnv): Promise<Response> {
  const { pathname, origin, searchParams } = new URL(request.url);
  if (request.method === "GET" && pathname.startsWith("/join/")) {
    return join(origin, env, pathname.slice("/join/".length));
  }
  if (pathname.startsWith("/sign-in/")) return serviceSignIn(request, env);
  switch (`${request.method} ${pathname}`) {
    case "GET /":
      return homePage();
    case "GET /privacy":
      return privacyPage();
    case "GET /authorize":
      return askConsent(request, env);
    case "POST /authorize":
      return answerConsent(request, env);
    case "GET /connect":
      if (!SERVICE_IDS.length) return nothingHere();
      return connectPage(knownServices((searchParams.get("services") ?? "").split(",")));
    case "POST /connect":
      if (!SERVICE_IDS.length) return nothingHere();
      return toGoogle(request, env, { ...picks(await request.formData()), request: null });
    case "GET /google":
      return toGoogle(request, env, (await resume(request, env)).progress);
    case "GET /invites":
      return showInvites(request, env);
    case "POST /invites":
      return changeInvites(request, env);
    case "POST /invite":
      return answerInvite(request, env);
    case "GET /google/callback":
      return fromGoogle(request, env);
    case "GET /next":
      return next(env, (await resume(request, env)).progress);
    default:
      return nothingHere();
  }
}

export const signInPages = {
  async fetch(request: Request, env: Env): Promise<Response> {
    try {
      return await route(request, env as SignInEnv);
    } catch (error) {
      if (error instanceof AuthorizationError && error.redirectTo)
        return redirect(error.redirectTo);
      if (error instanceof AuthorizationError)
        return messagePage("Couldn't connect", error.description, 400);
      if (error instanceof CimdFetchError) {
        return messagePage(
          "Couldn't connect",
          "The app that sent you here couldn't be verified.",
          400,
        );
      }
      if (error instanceof ShownError) return messagePage("Couldn't connect", error.message, 400);
      console.error("sign-in failed", error);
      return messagePage("Couldn't connect", "Something went wrong. Start again from Claude.", 500);
    }
  },
};
