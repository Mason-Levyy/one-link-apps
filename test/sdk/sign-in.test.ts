import { runInDurableObject } from "cloudflare:test";
import { env, exports } from "cloudflare:workers";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { callTool, rpc } from "../mcp";
import app from "../fixture-app";

const ORIGIN = "https://app.test";
const CALLBACK = "https://claude.ai/api/mcp/auth_callback";

const SCOPES = app.services!.calendar.googleScopes!;

let google: { email: string; sub: string; verified: boolean; scopes: string[]; alive: boolean };

beforeEach(() => {
  google = {
    email: "Owner@example.com",
    sub: crypto.randomUUID(),
    verified: true,
    scopes: SCOPES,
    alive: true,
  };
  vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
    const request = new Request(input, init);
    const { hostname, pathname } = new URL(request.url);
    if (hostname === "oauth2.googleapis.com") {
      const form = new URLSearchParams(await request.text());
      if (form.get("grant_type") === "refresh_token" && !google.alive) {
        return Response.json({ error: "invalid_grant" }, { status: 400 });
      }
      return Response.json({
        access_token: "google-access",
        refresh_token: "google-refresh",
        expires_in: 3600,
        scope: google.scopes.join(" "),
      });
    }
    if (hostname === "openidconnect.googleapis.com") {
      const { sub, email, verified } = google;
      return Response.json({ sub, email, email_verified: verified });
    }
    throw new Error(`unexpected request to ${hostname}${pathname}`);
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Keeps cookies and stops at each redirect. */
class Browser {
  private readonly cookies = new Map<string, string>();

  async open(url: string, form?: Record<string, string> | string[][]): Promise<Response> {
    const response = await exports.default.fetch(
      new Request(new URL(url, ORIGIN), {
        method: form ? "POST" : "GET",
        body: form && new URLSearchParams(form),
        headers: { cookie: [...this.cookies].map((pair) => pair.join("=")).join("; ") },
        redirect: "manual",
      }),
    );
    for (const cookie of response.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(cookie)!;
      this.cookies.set(name, value);
    }
    return response;
  }
}

const goesTo = (response: Response) => new URL(response.headers.get("location")!, ORIGIN);

async function register(): Promise<string> {
  const response = await exports.default.fetch(
    new Request(`${ORIGIN}/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        client_name: "Claude <b>",
        redirect_uris: [CALLBACK],
        token_endpoint_auth_method: "none",
      }),
    }),
  );
  return (await response.json<{ client_id: string }>()).client_id;
}

const VERIFIER = "v".repeat(64);

async function challenge(): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(VERIFIER));
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

/** From Claude's Connect button to Google's screen. */
async function startFromClaude(browser: Browser, connector = `${ORIGIN}/mcp`) {
  const clientId = await register();
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: CALLBACK,
    state: "from-claude",
    code_challenge: await challenge(),
    code_challenge_method: "S256",
    resource: connector,
  });
  const consent = await (await browser.open(`/authorize?${query}`)).text();
  const handle = /name="handle" value="([^"]+)"/.exec(consent)![1];
  return { clientId, consent, handle, query };
}

const BOTH = ["garden", "calendar"];
const picking = (services: string[]) => [
  ...services.map((service) => ["service", service]),
  ["time_zone", "America/Denver"],
];

async function toGoogle(browser: Browser, connector?: string, invite = "", services = BOTH) {
  const { clientId, handle, query } = await startFromClaude(browser, connector);
  const response = await browser.open(`/authorize?${query}`, [
    ...picking(services),
    ["handle", handle],
    ["invite", invite],
    ["decision", "approve"],
  ]);
  return { clientId, google: goesTo(response) };
}

const backFromGoogle = (browser: Browser, at: URL, answer = "code=google-code") =>
  browser.open(`/google/callback?state=${at.searchParams.get("state")}&${answer}`);

const GARDEN = { action: "sign-in", password: "tomato" };

async function tokenFor(
  clientId: string,
  finished: Response,
  connector = `${ORIGIN}/mcp`,
): Promise<string> {
  const back = goesTo(finished);
  expect(back.href).toContain(CALLBACK);
  expect(back.searchParams.get("state")).toBe("from-claude");
  const response = await exports.default.fetch(
    new Request(`${ORIGIN}/token`, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: clientId,
        code: back.searchParams.get("code")!,
        redirect_uri: CALLBACK,
        code_verifier: VERIFIER,
        resource: connector,
      }),
    }),
  );
  const token = await response.json<{ access_token: string; refresh_token: string }>();
  expect(token.refresh_token).toBeTruthy();
  return token.access_token;
}

/** The whole way through, returning a caller signed in as Claude. */
async function connect(browser: Browser, gardenForm: Record<string, string>) {
  const { clientId, google: at } = await toGoogle(browser);
  await backFromGoogle(browser, at);
  const headers = {
    authorization: `Bearer ${await tokenFor(clientId, await browser.open("/sign-in/garden", gardenForm))}`,
  };
  return {
    call: (name: string, args = {}) =>
      callTool((request) => exports.default.fetch(request), name, args, headers),
    headers,
  };
}

test("Claude is told where to sign in", async () => {
  const response = await exports.default.fetch(new Request(`${ORIGIN}/mcp`, { method: "POST" }));
  expect(response.status).toBe(401);
  expect(response.headers.get("www-authenticate")).toContain("oauth-protected-resource");
});

test("one connection reaches every service, and the app's own tools", async () => {
  const { call, headers } = await connect(new Browser(), GARDEN);
  expect(await call("garden_plants")).toEqual({ plants: ["fern"] });
  expect(await call("calendar_away")).toEqual({ token: "google-access" });
  expect(await call("plant_clock")).toEqual({ time_zone: "America/Denver" });
  expect(await call("app_status")).toMatchObject({
    services: BOTH,
    change_url: `${ORIGIN}/connect?services=garden,calendar`,
  });
  expect(await toolNames(headers)).toContain("app_setup");
});

test("skipping one leaves the other working, and the link connects it later", async () => {
  const browser = new Browser();
  const { call } = await connect(browser, { action: "skip" });
  expect(await call("calendar_away")).toHaveProperty("token");
  expect((await call("garden_plants")).error).toContain(
    `isn't connected. To connect it, open ${ORIGIN}/connect`,
  );

  const at = goesTo(await browser.open("/connect", picking(BOTH)));
  await backFromGoogle(browser, at);
  const done = await browser.open("/sign-in/garden", GARDEN);
  expect(await done.text()).toContain("Go back to Claude");
  expect(await call("garden_plants")).toHaveProperty("plants");
});

test("an expired sign-in leaves the other working", async () => {
  const { call } = await connect(new Browser(), GARDEN);
  google.alive = false;
  expect((await call("calendar_away")).error).toContain(
    `has expired. To sign in again, open ${ORIGIN}/connect`,
  );
  expect(await call("garden_plants")).toHaveProperty("plants");
  const person = env.PERSON.get(env.PERSON.idFromName(google.sub));
  await person.keepSignIn("garden", { token: "old" });
  expect((await call("garden_plants")).error).toContain("has expired");
  expect(await person.isConnected("garden")).toBe(false);
});

test("a wrong password can be tried again and is never shown", async () => {
  const browser = new Browser();
  const { clientId, google: at } = await toGoogle(browser);
  await backFromGoogle(browser, at);
  const wrong = await browser.open("/sign-in/garden", { ...GARDEN, password: "s3cret-typo" });
  const text = await wrong.text();
  expect(text).toContain("didn&#39;t work");
  expect(text).not.toContain("s3cret-typo");
  await tokenFor(clientId, await browser.open("/sign-in/garden", GARDEN));
});

/** Signs the owner in and makes an invite, returning the code in its link. */
async function invite(owner: Browser, name: string): Promise<string> {
  const guest = { ...google };
  Object.assign(google, { email: "owner@example.com", sub: "owner", verified: true });
  const at = goesTo(await owner.open("/invites"));
  expect(at.searchParams.get("scope")).toBe("openid email");
  expect(goesTo(await backFromGoogle(owner, at)).pathname).toBe("/invites");
  await owner.open("/invites", { action: "invite", name });
  Object.assign(google, guest);
  const page = await (await owner.open("/invites")).text();
  return new RegExp(`<h2>${name}</h2>[^]*?/join/([\\w-]{22})<`).exec(page)![1];
}

const asGuest = (email = "friend@example.com") =>
  Object.assign(google, { email, sub: crypto.randomUUID() });

test("an invite's connector address is enough to join, for one Google account", async () => {
  const code = await invite(new Browser(), "Sam");
  const connector = `${ORIGIN}/mcp/${code}`;
  asGuest();
  const { sub } = google;

  const refused = await exports.default.fetch(new Request(connector, { method: "POST" }));
  expect(refused.status).toBe(401);
  const metadata = /resource_metadata="([^"]+)"/.exec(refused.headers.get("www-authenticate")!)![1];
  const described = await exports.default.fetch(new Request(metadata));
  expect(await described.json()).toMatchObject({ resource: connector });

  const browser = new Browser();
  const { clientId, google: at } = await toGoogle(browser, connector);
  await backFromGoogle(browser, at);
  const token = await tokenFor(clientId, await browser.open("/sign-in/garden", GARDEN), connector);
  const send = (request: Request) => exports.default.fetch(new Request(connector, request));
  const headers = { authorization: `Bearer ${token}` };
  expect(await callTool(send, "garden_plants", {}, headers)).toHaveProperty("plants");
  const { tools } = await rpc(send, "tools/list", {}, headers);
  expect(tools.map((tool: any) => tool.name)).toContain("app_setup");

  asGuest("other@example.com");
  const other = new Browser();
  const { google: otherAt } = await toGoogle(other, connector);
  expect((await backFromGoogle(other, otherAt)).status).toBe(403);

  Object.assign(google, { email: "friend@example.com", sub });
  const again = new Browser();
  const { google: againAt } = await toGoogle(again);
  expect(goesTo(await backFromGoogle(again, againAt)).pathname).toBe("/sign-in/garden");
});

test("an invite the owner uses for themselves is taken", async () => {
  const code = await invite(new Browser(), "Me");
  const connector = `${ORIGIN}/mcp/${code}`;
  Object.assign(google, { email: "owner@example.com", sub: "owner" });
  const browser = new Browser();
  const { google: at } = await toGoogle(browser, connector);
  expect(goesTo(await backFromGoogle(browser, at)).pathname).toBe("/sign-in/garden");

  asGuest();
  const other = new Browser();
  const { google: otherAt } = await toGoogle(other, connector);
  expect((await backFromGoogle(other, otherAt)).status).toBe(403);
});

test("the invite page is readable until the invite is cancelled", async () => {
  const owner = new Browser();
  const code = await invite(owner, "Alex");
  const visitor = new Browser();
  for (let visits = 0; visits < 2; visits++) {
    const page = await visitor.open(`/join/${code}`);
    expect(page.status).toBe(200);
    expect(await page.text()).toContain(code);
    const add = goesTo(await visitor.open(`/join/${code}/add`));
    expect(add.host).toBe("claude.ai");
    expect(add.searchParams.get("connectorUrl")).toBe(`${ORIGIN}/mcp/${code}`);
    const connect = goesTo(await visitor.open(`/join/${code}/connect`));
    expect(connect.href).toBe("https://claude.ai/customize/connectors");
    expect((await visitor.open(`/join/${code}/other`)).status).toBe(404);
  }
  await owner.open("/invites", { action: "cancel", code });
  expect((await visitor.open(`/join/${code}`)).status).toBe(404);
  expect((await visitor.open(`/join/${code}/connect`)).status).toBe(404);
  expect((await visitor.open(`/join/${code}/add`)).status).toBe(404);
  expect((await visitor.open("/join/guess")).status).toBe(404);
  expect((await visitor.open(`/join/${"a".repeat(22)}`)).status).toBe(404);
});

test("cancelling a used invite ends access and deletes the data", async () => {
  const owner = new Browser();
  const code = await invite(owner, "Kim");
  asGuest();
  const { sub } = google;
  const browser = new Browser();
  const { clientId, google: at } = await toGoogle(browser, undefined, `${ORIGIN}/join/${code}`);
  await backFromGoogle(browser, at);
  const token = await tokenFor(clientId, await browser.open("/sign-in/garden", GARDEN));
  await owner.open("/invites", { action: "cancel", code });

  const headers = { authorization: `Bearer ${token}` };
  const request = new Request(`${ORIGIN}/mcp`, { method: "POST", headers });
  expect((await exports.default.fetch(request)).status).toBe(401);
  const person = env.PERSON.get(env.PERSON.idFromName(sub));
  expect(await person.services()).toEqual([]);
  const at2 = goesTo(await browser.open("/connect", picking(BOTH)));
  expect((await backFromGoogle(browser, at2)).status).toBe(403);
});

test("someone turned away can paste their invite and carry on", async () => {
  const code = await invite(new Browser(), "Jo");
  asGuest();
  const browser = new Browser();
  const { clientId, google: at } = await toGoogle(browser);
  expect((await backFromGoogle(browser, at)).status).toBe(403);
  expect((await browser.open("/invite", { invite: "nonsense" })).status).toBe(400);
  const again = goesTo(await browser.open("/invite", { invite: `${ORIGIN}/join/${code}` }));
  await backFromGoogle(browser, again);
  await tokenFor(clientId, await browser.open("/sign-in/garden", GARDEN));
});

test("only the owner can see or change invites", async () => {
  asGuest();
  const guest = new Browser();
  const at = goesTo(await guest.open("/invites"));
  expect((await backFromGoogle(guest, at)).status).toBe(404);
  await guest.open("/invites", { action: "invite", name: "Sneaky" });
  const owner = new Browser();
  await invite(owner, "Pat");
  expect(await (await owner.open("/invites")).text()).not.toContain("Sneaky");
});

test.each([
  ["someone not invited", { email: "stranger@example.com" }],
  ["an unverified address", { verified: false }],
])("%s can't get in", async (_, change) => {
  Object.assign(google, change);
  const browser = new Browser();
  const { google: at } = await toGoogle(browser);
  expect((await backFromGoogle(browser, at)).status).toBe(403);
  expect(goesTo(await browser.open("/sign-in/garden")).pathname).toBe("/google");
  const person = env.PERSON.get(env.PERSON.idFromName(google.sub));
  expect(await person.isConnected("calendar")).toBe(false);
});

test("nobody gets in without an owner or an invite", async () => {
  vi.spyOn(env, "OWNER_EMAIL", "get").mockReturnValue("");
  const browser = new Browser();
  const { google: at } = await toGoogle(browser);
  expect((await backFromGoogle(browser, at)).status).toBe(403);
});

test("a Worker without its Google secrets says so", async () => {
  vi.spyOn(env, "GOOGLE_CLIENT_SECRET", "get").mockReturnValue(undefined);
  expect(await (await new Browser().open("/connect", picking(BOTH))).text()).toContain(
    "isn&#39;t set up yet",
  );
});

test("a sign-in started in another browser is refused", async () => {
  const { google: at } = await toGoogle(new Browser());
  const other = new Browser();
  expect((await backFromGoogle(other, at)).status).toBe(400);
  await other.open("/connect", picking(BOTH));
  expect((await backFromGoogle(other, at)).status).toBe(400);
});

test("cancelling returns to Claude", async () => {
  const browser = new Browser();
  const { handle, query } = await startFromClaude(browser);
  const denied = goesTo(await browser.open(`/authorize?${query}`, { handle, decision: "deny" }));
  expect(denied.searchParams.get("error")).toBe("access_denied");
  const { google: at } = await toGoogle(browser);
  const cancelled = goesTo(await backFromGoogle(browser, at, "error=access_denied"));
  expect(cancelled.searchParams.get("error")).toBe("access_denied");
});

test("the consent page escapes the app's name and can't be framed", async () => {
  const { consent } = await startFromClaude(new Browser());
  expect(consent).toContain("Claude &#60;b&#62;");
  const home = await exports.default.fetch(new Request(ORIGIN));
  expect(home.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
});

test("search engines are told to leave every address alone", async () => {
  for (const path of ["/", "/privacy", "/mcp", "/join/guess", "/robots.txt", "/register"]) {
    const response = await exports.default.fetch(new Request(ORIGIN + path));
    expect(response.headers.get("x-robots-tag")).toContain("noindex");
  }
});

test("someone hammering the public pages is cut off, and others aren't", async () => {
  const visit = (ip: string) =>
    exports.default.fetch(
      new Request(`${ORIGIN}/connect`, {
        headers: { "cf-connecting-ip": ip },
        redirect: "manual",
      }),
    );
  const statuses = [];
  for (let visits = 0; visits < 45; visits++) statuses.push((await visit("192.0.2.1")).status);
  expect(statuses[0]).toBe(200);
  expect(statuses).toContain(429);
  expect((await visit("192.0.2.2")).status).toBe(200);
});

test("missing Google permissions are pointed out, and can be left out", async () => {
  google.scopes = [];
  const browser = new Browser();
  const { google: at } = await toGoogle(browser);
  expect(await (await backFromGoogle(browser, at)).text()).toContain("tick every box");
  expect(goesTo(await browser.open("/next")).pathname).toBe("/sign-in/garden");
  expect(goesTo(await browser.open("/google")).hostname).toBe("accounts.google.com");
});

const toolNames = async (headers: Record<string, string>): Promise<string[]> =>
  (await rpc((r) => exports.default.fetch(r), "tools/list", {}, headers)).tools.map(
    (tool: any) => tool.name,
  );

test("without a Google service, Google is only asked who it is", async () => {
  google.scopes = [];
  const browser = new Browser();
  const { clientId, google: at } = await toGoogle(browser, undefined, "", ["garden"]);
  expect(at.searchParams.get("scope")).toBe("openid email");
  expect(goesTo(await backFromGoogle(browser, at)).pathname).toBe("/sign-in/garden");
  const token = await tokenFor(clientId, await browser.open("/sign-in/garden", GARDEN));
  const names = await toolNames({ authorization: `Bearer ${token}` });
  expect(names).toContain("garden_plants");
  expect(names).not.toContain("calendar_away");
});

test("picks can change, and what was left out is signed out and deleted", async () => {
  const browser = new Browser();
  const { call, headers } = await connect(browser, GARDEN);
  await call("garden_plants");
  const person = env.PERSON.get(env.PERSON.idFromName(google.sub));
  const plants = () => runInDurableObject(person, (_, state) => state.storage.kv.get("plants"));
  expect(await plants()).toEqual(["fern"]);

  const again = goesTo(await browser.open("/connect", picking(["calendar"])));
  expect(await (await backFromGoogle(browser, again)).text()).toContain("You&#39;re connected");
  expect(await toolNames(headers)).not.toContain("garden_plants");
  expect(await person.isConnected("garden")).toBe(false);
  expect(await plants()).toBeUndefined();
});

test("the link to change services has the current ones ticked", async () => {
  const page = await (await new Browser().open("/connect?services=garden,nonsense")).text();
  expect(page.match(/value="[\w-]+" checked/g)).toEqual(['value="garden" checked']);
});

test("picking nothing uses nothing up", async () => {
  const browser = new Browser();
  const { handle, query } = await startFromClaude(browser);
  const form = [
    ["handle", handle],
    ["decision", "approve"],
  ];
  const nothing = await browser.open(`/authorize?${query}`, form);
  expect(await nothing.text()).toContain("select at least one");
  const retry = await browser.open(`/authorize?${query}`, [...form, ...picking(["garden"])]);
  expect(goesTo(retry).hostname).toBe("accounts.google.com");
});
