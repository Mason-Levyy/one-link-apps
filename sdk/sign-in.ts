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
import type { Host } from "./host";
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

/** The host, and the OAuth server that Claude signs in to. */
export type Desk = Host & { oauth: OAuthHelpers };

const COOKIE = "__Host-sign-in";
const STEPS_LAST_SECONDS = 15 * 60;
const MANAGING_COOKIE = "__Host-managing";
const MANAGING_LASTS_SECONDS = 12 * 60 * 60;

const nothingHere = () => new Response("Not found", { status: 404 });

/** Where a browser is in the steps. The id sits in a cookie; Workers KV can
 * serve an old copy of a changed key, so every step saves its progress under a new id. */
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

async function save(desk: Desk, progress: Progress): Promise<{ id: string; cookie: string }> {
  const id = crypto.randomUUID() + crypto.randomUUID();
  await desk.keys.put(`sign-in:${id}`, JSON.stringify(progress), {
    expirationTtl: STEPS_LAST_SECONDS,
  });
  const cookie = `${COOKIE}=${id}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${STEPS_LAST_SECONDS}`;
  return { id, cookie };
}

function readCookie(request: Request, name: string): string | undefined {
  const cookies = request.headers.get("cookie") ?? "";
  return cookies.match(new RegExp(`(?:^|; )${name}=([\\w-]+)`))?.[1];
}

async function resume(request: Request, desk: Desk): Promise<{ id: string; progress: Progress }> {
  const id = readCookie(request, COOKIE);
  const progress = id && (await desk.keys.get<Progress>(`sign-in:${id}`, "json"));
  if (!progress) {
    throw new ShownError(
      "This sign-in ran out of time or was opened in another browser. Start again.",
    );
  }
  return { id, progress };
}

async function toGoogle(
  request: Request,
  desk: Desk,
  progress: Progress,
  headers = new Headers(),
): Promise<Response> {
  const redirectUri = new URL("/google/callback", request.url).href;
  const client = googleClient(desk.settings);
  const { id, cookie } = await save(desk, progress);
  headers.append("set-cookie", cookie);
  const options = {
    redirectUri,
    state: id,
    scopes: googleScopes(progress.services),
  };
  return redirect(googleAuthorizeUrl(client, options), headers);
}

function isOwner(desk: Desk, email: string): boolean {
  const owner = desk.settings.OWNER_EMAIL?.trim().toLowerCase();
  return Boolean(owner) && email.toLowerCase() === owner;
}

/** The invite in the connector's address, which server.ts takes out of it. */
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

async function askConsent(request: Request, desk: Desk): Promise<Response> {
  const asked = await desk.oauth.parseAuthRequest(request);
  const details = await desk.oauth.describeConsent(asked);
  const { handle, headers } = await desk.oauth.beginConsent(asked);
  return consentPage(details, handle, headers, inviteIn(request) !== null);
}

async function answerConsent(request: Request, desk: Desk): Promise<Response> {
  const form = await request.formData();
  const handle = String(form.get("handle"));
  if (form.get("decision") !== "approve") {
    const denied = await desk.oauth.denyConsent(request, handle);
    return redirect(denied.redirectTo, denied.headers);
  }
  const picked = picks(form);
  const approved = await desk.oauth.approveConsent(request, handle);
  const invite = inviteIn(request) ?? codeFrom(String(form.get("invite") ?? ""));
  const progress = { ...picked, request: approved.request, invite };
  return toGoogle(request, desk, progress, approved.headers);
}

async function fromGoogle(request: Request, desk: Desk): Promise<Response> {
  const { id, progress } = await resume(request, desk);
  const params = new URL(request.url).searchParams;
  if (params.get("state") !== id) throw new ShownError("This sign-in didn't match. Start again.");
  await desk.keys.delete(`sign-in:${id}`);
  const code = params.get("code");
  if (!code) {
    if (progress.request)
      return redirect(authorizationErrorRedirect(progress.request, "access_denied"));
    return messagePage("Not connected", "The Google sign-in was cancelled. Nothing changed.");
  }
  const redirectUri = new URL("/google/callback", request.url).href;
  const google = await exchangeGoogleCode(googleClient(desk.settings), { code, redirectUri });
  const owner = google.emailVerified && isOwner(desk, google.email);
  if (progress.managing) return owner ? startManaging(desk) : nothingHere();
  const invite = progress.invite ?? null;
  // The owner needs no invite, but one they use is taken like any other.
  const joined =
    google.emailVerified && (await desk.guests.admit(google.sub, google.email, invite));
  if (!owner && !joined) {
    const { cookie } = await save(desk, { ...progress, invite: null });
    const refused = invitePage(google.email);
    refused.headers.append("set-cookie", cookie);
    return refused;
  }
  const person = desk.person(google.sub);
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
      const { cookie } = await save(desk, signedIn);
      const names = (missing.length ? missing : asked).map((service) => SERVICES[service].name);
      const answer = missingAccessPage(names);
      answer.headers.append("set-cookie", cookie);
      return answer;
    }
  }
  return next(desk, signedIn);
}

/** On to the next service that needs a sign-in, or back to Claude. */
async function next(desk: Desk, progress: Progress): Promise<Response> {
  if (!progress.person) return redirect("/google");
  const service = progress.left?.[0];
  if (service) {
    const { cookie } = await save(desk, progress);
    return redirect(`/sign-in/${service}`, new Headers({ "set-cookie": cookie }));
  }
  if (!progress.request) {
    return messagePage(
      "You're connected",
      "Go back to Claude and try again. If you changed what is connected, start a new chat.",
    );
  }
  const { redirectTo } = await desk.oauth.completeAuthorization({
    request: progress.request,
    userId: progress.person,
    metadata: {},
    scope: progress.request.scope,
    props: { person: progress.person },
  });
  return redirect(redirectTo);
}

/** The sign-in page for the first service that is left. */
async function serviceSignIn(request: Request, desk: Desk): Promise<Response> {
  const { id, progress } = await resume(request, desk);
  const { person: personId, left = [] } = progress;
  const [service, ...others] = left;
  const signIn = service && SERVICES[service].signIn;
  if (!personId || !signIn || new URL(request.url).pathname !== `/sign-in/${service}`) {
    return next(desk, progress);
  }
  const person = desk.person(personId);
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
  await desk.keys.delete(`sign-in:${id}`);
  return next(desk, { ...progress, left: others });
}

/** Someone who was turned away is back with an invite link. */
async function answerInvite(request: Request, desk: Desk): Promise<Response> {
  const { progress } = await resume(request, desk);
  const invite = codeFrom(String((await request.formData()).get("invite")));
  if (!invite || !(await desk.guests.has(invite))) {
    throw new ShownError("That invite link doesn't work. Check it, or ask for a new one.");
  }
  return toGoogle(request, desk, { ...progress, invite });
}

async function join(origin: string, desk: Desk, path: string): Promise<Response> {
  const [code, step, ...rest] = path.split("/");
  if (rest.length || ![undefined, "add", "connect"].includes(step)) return nothingHere();
  if (!looksLikeCode(code) || !(await desk.guests.has(code))) return nothingHere();
  const connectorUrl = `${origin}/mcp/${code}`;
  if (step === "connect") return redirect(CONNECTORS_LINK);
  if (step === "add") return redirect(addLink(connectorUrl));
  return joinPage({ inviteUrl: `${origin}/join/${code}`, connectorUrl });
}

async function startManaging(desk: Desk): Promise<Response> {
  const id = crypto.randomUUID() + crypto.randomUUID();
  await desk.keys.put(`managing:${id}`, "yes", { expirationTtl: MANAGING_LASTS_SECONDS });
  const cookie = `${MANAGING_COOKIE}=${id}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${MANAGING_LASTS_SECONDS}`;
  return redirect("/invites", new Headers({ "set-cookie": cookie }));
}

async function isManaging(request: Request, desk: Desk): Promise<boolean> {
  const id = readCookie(request, MANAGING_COOKIE);
  return id !== undefined && (await desk.keys.get(`managing:${id}`)) !== null;
}

async function showInvites(request: Request, desk: Desk): Promise<Response> {
  if (!(await isManaging(request, desk))) {
    return toGoogle(request, desk, { request: null, managing: true, services: [] });
  }
  return guestsPage(new URL(request.url).origin, await desk.guests.invites());
}

async function changeInvites(request: Request, desk: Desk): Promise<Response> {
  if (!(await isManaging(request, desk))) return redirect("/invites");
  const form = await request.formData();
  if (form.get("action") === "invite") await desk.guests.invite(String(form.get("name")));
  if (form.get("action") === "cancel") {
    const person = await desk.guests.cancel(String(form.get("code")));
    if (person) await remove(desk, person);
  }
  return redirect("/invites");
}

async function remove(desk: Desk, person: string): Promise<void> {
  const { items } = await desk.oauth.listUserGrants(person);
  await Promise.all(items.map(({ id }) => desk.oauth.revokeGrant(id, person)));
  await desk.person(person).forget();
}

async function route(request: Request, desk: Desk): Promise<Response> {
  const { pathname, origin, searchParams } = new URL(request.url);
  if (request.method === "GET" && pathname.startsWith("/join/")) {
    return join(origin, desk, pathname.slice("/join/".length));
  }
  if (pathname.startsWith("/sign-in/")) return serviceSignIn(request, desk);
  switch (`${request.method} ${pathname}`) {
    case "GET /":
      return homePage();
    case "GET /privacy":
      return privacyPage(desk.keeper);
    case "GET /authorize":
      return askConsent(request, desk);
    case "POST /authorize":
      return answerConsent(request, desk);
    case "GET /connect":
      if (!SERVICE_IDS.length) return nothingHere();
      return connectPage(knownServices((searchParams.get("services") ?? "").split(",")));
    case "POST /connect":
      if (!SERVICE_IDS.length) return nothingHere();
      return toGoogle(request, desk, { ...picks(await request.formData()), request: null });
    case "GET /google":
      return toGoogle(request, desk, (await resume(request, desk)).progress);
    case "GET /invites":
      return showInvites(request, desk);
    case "POST /invites":
      return changeInvites(request, desk);
    case "POST /invite":
      return answerInvite(request, desk);
    case "GET /google/callback":
      return fromGoogle(request, desk);
    case "GET /next":
      return next(desk, (await resume(request, desk)).progress);
    default:
      return nothingHere();
  }
}

export async function signInPages(request: Request, desk: Desk): Promise<Response> {
  try {
    return await route(request, desk);
  } catch (error) {
    if (error instanceof AuthorizationError && error.redirectTo) return redirect(error.redirectTo);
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
}
