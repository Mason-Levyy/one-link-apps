/** The few pages a person sees while connecting. */

import type { ConsentDescription } from "@cloudflare/workers-oauth-provider";
import app from "#app";

import type { Invite } from "./guest-list";
import { SERVICE_IDS, SERVICES } from "./services";

const NAME = app.about.name;

const STYLE = `
:root { color-scheme: light dark; font: 17px/1.5 system-ui, sans-serif; }
body { max-width: 26rem; margin: 0 auto; padding: 3rem 1.25rem; }
h1 { font-size: 1.5rem; line-height: 1.25; }
form { display: grid; gap: 1rem; margin-top: 1.5rem; }
label { display: grid; gap: .25rem; }
input, button { font: inherit; padding: .7rem .8rem; border-radius: .6rem; border: 1px solid #8888; }
input { background: Field; color: FieldText; }
button { cursor: pointer; background: none; color: inherit; }
button.primary { background: #1f6f4a; border-color: #1f6f4a; color: #fff; }
.error { border-left: 3px solid #c0392b; padding-left: .8rem; }
small { opacity: .75; }
code { overflow-wrap: anywhere; user-select: all; }
li { margin-block: .6rem; }
h2 { font-size: 1.1rem; margin-top: 2.5rem; }
code, blockquote { overflow-wrap: anywhere; }
fieldset { border: 0; margin: 1.5rem 0 0; padding: 0; }
legend { font-weight: 600; padding: 0; }
.choice { display: flex; gap: .8rem; align-items: start; margin-top: .8rem; }
.choice input { width: 1.2rem; height: 1.2rem; margin: .2rem 0 0; flex: none; }
blockquote { margin: 1rem 0; padding: .8rem 1rem; border-radius: .6rem; background: #8882; }`;

// Fills in the time zone, which decides what "today" means.
const TIME_ZONE_SCRIPT =
  "document.querySelector('[name=time_zone]').value = Intl.DateTimeFormat().resolvedOptions().timeZone";

export const escape = (value: string) =>
  value.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

export function page(
  title: string,
  body: string,
  init: { status?: number; headers?: Headers } = {},
) {
  const nonce = crypto.randomUUID();
  const headers = new Headers(init.headers);
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("referrer-policy", "no-referrer");
  headers.set("x-frame-options", "DENY");
  headers.set(
    "content-security-policy",
    `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'`,
  );
  const html = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${escape(title)}</title>
<style nonce="${nonce}">${STYLE}</style>
<h1>${escape(title)}</h1>
${body.replaceAll("<script>", `<script nonce="${nonce}">`)}
</html>`;
  return new Response(html, { status: init.status ?? 200, headers });
}

export function messagePage(title: string, text: string, status = 200): Response {
  return page(title, `<p>${escape(text)}</p>`, { status });
}

export function homePage(): Response {
  return page(NAME, `<p>This is private. <a href="/privacy">Privacy</a></p>`);
}

export function privacyPage(): Response {
  const services = SERVICE_IDS.map(
    (id) => `<li><strong>${escape(SERVICES[id].name)}:</strong> ${escape(SERVICES[id].about)}</li>`,
  );
  const picked = services.length
    ? `<p><strong>What it can reach:</strong> only what you pick.</p><ul>${services.join("")}</ul>`
    : "";
  return page(
    `${NAME} privacy`,
    `<p>${escape(NAME)} is a private connector for a few invited people. The app itself, and what you save in it, is in your own Claude account.</p>
${picked}
<p><strong>What is kept here:</strong> your Google address and account ID, your time zone${services.length ? ", what you picked, the access it grants when you sign in, and what the connector needs to work with it" : ""}.</p>
<p><strong>Who gets it:</strong> only the Claude account you connect. It is stored with Cloudflare, which runs this service.</p>
<p><strong>Deleting it:</strong> what is stored for your account is deleted after 90 days without use. You can end Google's access at any time in <a href="https://myaccount.google.com/connections">your Google account</a>, or ask the person who invited you to remove you, which deletes everything here at once.</p>`,
  );
}

/** What an invited person pastes into Claude. Needs COPY_BUTTONS at the end of the page. */
export const inviteMessage = (inviteUrl: string) =>
  `<blockquote>Help me set up ${escape(NAME)}, my ${escape(app.about.kind)}. Follow the steps at this link, and do as much as you can for me: ${escape(inviteUrl)}</blockquote>
<p><button type="button" class="primary copy">Copy message</button></p>`;

/** Each button copies the quote just above it. */
export const COPY_BUTTONS = `<script>
for (const button of document.querySelectorAll(".copy")) {
  button.onclick = async () => {
    await navigator.clipboard.writeText(button.parentElement.previousElementSibling.textContent);
    button.textContent = "Copied";
  };
}
</script>`;

/** Also sends the browser's time zone, which says what "today" means. */
function servicePicker(picked: string[]): string {
  const timeZone = `<input type="hidden" name="time_zone"><script>${TIME_ZONE_SCRIPT}</script>`;
  if (!SERVICE_IDS.length) {
    return `${timeZone}<p><small>Next you'll sign in with Google, so we know it's you.</small></p>`;
  }
  const choices = SERVICE_IDS.map((id) => {
    const { name, about } = SERVICES[id];
    const checked = picked.includes(id) ? " checked" : "";
    return `<label class="choice"><input type="checkbox" name="service" value="${id}"${checked}> <span><strong>${escape(name)}</strong><br><small>${escape(about)}</small></span></label>`;
  });
  return `<fieldset><legend>Select the ones you use</legend>
${choices.join("\n")}</fieldset>
${timeZone}
<p><small>Next you'll sign in with Google, so we know it's you. If you picked something from Google, use the account it's on.</small></p>`;
}

/** Where someone changes what is connected or signs in to it again. */
export function connectPage(picked: string[]): Response {
  return page(
    `Connected to ${NAME}`,
    `<form method="post">
  ${servicePicker(picked)}
  <p><small>What you leave out is disconnected.</small></p>
  <button class="primary">Next</button>
</form>`,
  );
}

const INVITE_FIELD = `<label>Invite link <input name="invite" autocomplete="off"></label>
  <small>Paste the link you were sent. Leave it empty if you've connected before.</small>`;

export function consentPage(
  details: ConsentDescription,
  handle: string,
  headers: Headers,
  invited: boolean,
): Response {
  const client = details.clientDomain
    ? `${escape(details.clientName)} (${escape(details.clientDomain)})`
    : escape(details.clientName);
  const local = details.redirectIsLoopback
    ? "<p><strong>This gives access to an app on this device.</strong> Continue only if you just started connecting from it.</p>"
    : "";
  return page(
    `Connect to ${NAME}`,
    `<p>This lets <strong>${client}</strong> set up and use ${escape(NAME)} for you${SERVICE_IDS.length ? ", with what you pick below" : ""}.</p>
<p>Access goes to <strong>${escape(details.redirectHost)}</strong>.</p>
${local}
<form method="post">
  <input type="hidden" name="handle" value="${escape(handle)}">
  ${servicePicker([])}
  ${invited ? "" : INVITE_FIELD}
  <button class="primary" name="decision" value="approve">Next</button>
  <button name="decision" value="deny">Cancel</button>
</form>`,
    { headers },
  );
}

/** For a Google account that hasn't joined. The steps carry on from here. */
export function invitePage(email: string): Response {
  return page(
    "You need an invite",
    `<p>${escape(email)} hasn't joined, or the invite was cancelled or used by another Google account.</p>
<form method="post" action="/invite">
  <label>Invite link <input name="invite" autocomplete="off" required></label>
  <button class="primary">Try again</button>
</form>`,
    { status: 403 },
  );
}

export function guestsPage(origin: string, invites: Invite[]): Response {
  const rows = invites.map(
    ({ code, name, email }) => `<section>
<h2>${escape(name)}</h2>
<p>${email ? `Joined as ${escape(email)}` : "Hasn't joined yet"}</p>
${inviteMessage(`${origin}/join/${code}`)}
<form method="post">
  <input type="hidden" name="code" value="${escape(code)}">
  <button name="action" value="cancel">${email ? "Remove and delete their data" : "Cancel invite"}</button>
</form>
</section>`,
  );
  return page(
    `${NAME} invites`,
    `<p>Each invite works for one person. Send them the message under their name. They paste it into Claude.</p>
<form method="post">
  <label>Name <input name="name" autocomplete="off" required maxlength="60"></label>
  <button class="primary" name="action" value="invite">Make an invite link</button>
</form>
${rows.join("\n")}
${COPY_BUTTONS}`,
  );
}

export function serviceSignInPage(
  name: string,
  fields: string,
  { connected, error }: { connected: boolean; error?: string },
): Response {
  const skip = connected ? "Keep the current sign-in" : `Skip ${escape(name)} for now`;
  return page(
    `Connect ${name}`,
    `${error ? `<p class="error" role="alert">${escape(error)}</p>` : ""}
${connected ? `<p>${escape(name)} is already connected. Sign in below to replace it.</p>` : ""}
<form method="post">
  ${fields}
  <button class="primary" name="action" value="sign-in">Next</button>
  <button name="action" value="skip" formnovalidate>${skip}</button>
</form>`,
    { status: error ? 400 : 200 },
  );
}

/** Google lets people untick what they share. */
export function missingAccessPage(names: string[]): Response {
  return page(
    "Some access is missing",
    `<p>Google didn't share everything for ${escape(names.join(" and "))}. <a href="/google">Go back to Google</a> and tick every box.</p>
<p><a href="/next">Continue without it</a></p>`,
  );
}
