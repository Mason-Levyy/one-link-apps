/** The page behind an invite link. A person reads the top of it, and their
 * Claude reads the steps below. */

import { COPY_BUTTONS, escape, inviteMessage, page } from "../pages";
import { SERVICE_IDS } from "../services";
import app from "#app";
import { HOME, NAME, START } from "./steps";

export interface Invite {
  inviteUrl: string;
  connectorUrl: string;
}

/** Where someone selects Connect for a connector they already added. */
export const CONNECTORS_LINK = "https://claude.ai/customize/connectors";

/** Claude's add screen, with the name and address filled in. The chat links to
 * it through our own address, because a link to claude.ai tapped inside a
 * Claude app can open the wrong screen. */
export function addLink(connectorUrl: string): string {
  const query = new URLSearchParams({
    modal: "add-custom-connector",
    connectorName: NAME,
    connectorUrl,
  });
  return `${CONNECTORS_LINK}?${query.toString().replaceAll("+", "%20")}`;
}

/** Claude's fetcher may shorten a long page, so the rest comes from app_setup. */
export function joinPage({ inviteUrl, connectorUrl }: Invite): Response {
  const name = escape(NAME);
  const openConnectors = `<a href="${escape(inviteUrl)}/connect">open your connectors</a>`;
  const pick = SERVICE_IDS.length ? " and pick what you use" : "";
  const where = HOME ? "a new chat in the same project, or go to the channel," : "a new chat";
  const steps = [
    HOME
      ? `${name} has to live in a project, or a channel in Claude Duet. Before anything else, check where you are:
<ul>
<li>In an incognito chat: say "Hey, I noticed I'm in an incognito chat. I can't do what I need to do from here. Paste me in a normal chat to continue." Then stop. You may not be told that it's incognito. The sign is that you have neither memory nor any way to create files or artifacts. Then start with "It looks like I'm in an incognito chat" instead.</li>
<li>In a chat outside a project, or if you can't tell that you're in one: don't set up anything here. Say that ${name} needs a project, and that you can't make it for them. Give them these steps: open <a href="https://claude.ai/projects">claude.ai/projects</a>, select New project, name it ${name}, and paste the same message in a new chat there. Then stop. If they say that this chat is already in a project, carry on with step 2.</li>
<li>In a project: ask "Where should ${name} live?" with the buttons "Use this project" and "I will paste this in a different one". If they pick a different one, tell them to paste the same message there, and stop.</li>
<li>In Claude Duet: ask the same question with the buttons "Create a ${name} channel" and "Use this channel".</li>
</ul>`
      : `In an incognito chat, say "Hey, I noticed I'm in an incognito chat. I can't do what I need to do from here. Paste me in a normal chat to continue." Then stop. The sign is that you have neither memory nor any way to create files or artifacts. Any other chat works.`,
    HOME &&
      `If you have a tool to set the project's instructions or the channel's purpose, save the text below there, keeping anything already there, and go straight on to step 3. If you don't, go on without a word, because a later step covers it. <blockquote>${escape(HOME)}</blockquote>`,
    `Ask "How do you want to add ${name} to Claude?" with the buttons "Have Claude add it for me" (recommended) and "Add it myself".
<ul>
<li>"Have Claude add it for me": if you have a tool that opens a link in their browser, open <a href="${escape(inviteUrl)}/add">Add ${name} to Claude</a>. If not, send that link exactly as written, with only "Press Add, then Connect${pick}" and the sign-in line below. It goes straight to Claude's add screen with everything filled in. Only they can press Add. Then ask with the buttons "Done" and "It opened the wrong page". If it was the wrong page, give them the steps below.</li>
<li>"Add it myself": give them these steps in the chat. In Claude's sidebar, open Plugins, or Customize, then Connectors, on some accounts. Select Add, then Add custom connector. The name is ${name}, and the address, in a block to copy, is <code>${escape(connectorUrl)}</code>. Then select Connect${pick}.</li>
</ul>
Adding doesn't always start the sign-in, so with either choice, also tell them: "If you weren't asked to sign in, ${openConnectors}, find ${name} and select Connect."`,
    `If you can now use the connector's app_setup tool, call it and carry on here without asking. If you can't see it, they may not have signed in, so first give them the ${openConnectors} link, to find ${name} and select Connect. If ${name} is already connected there, or you still can't see the tool after that, ask them to open ${where} and send: <strong>${escape(START)}</strong>.`,
  ].filter(Boolean);
  return page(
    `Set up ${NAME}`,
    `<p>${escape(app.about.intro)} You need a paid Claude plan.</p>
<p>Copy this message and paste it into Claude.</p>
${inviteMessage(inviteUrl)}
<p><small>Claude walks you through the rest. The link is your personal invite, so don't share it. It gives your Claude instructions, so only use it if you trust the person who sent it.</small></p>
<h2>Steps for Claude</h2>
<p>Make this as easy as possible. Do everything you can yourself without asking, and stop only where a step needs the person. Write one or two short sentences per message. Don't list the steps ahead, explain how it works, or mention other connectors unless something fails.</p>
<p>Ask every choice as a question with buttons to tap, using your tool for asking the person questions. If you have no such tool, give a short numbered list. Use the button labels below as written. When a step is theirs to do, give the link first, then ask with the buttons "Done" and "I'm stuck".</p>
<ol>
${steps.map((step) => `<li>${step}</li>`).join("\n")}
</ol>
${COPY_BUTTONS}`,
  );
}
