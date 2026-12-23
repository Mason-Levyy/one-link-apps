/** Everything the template tells Claude. The lessons in here came from watching
 * real setups go wrong, so change the wording with care. docs/lessons.md has them. */

import app from "#app";

import { SERVICES, SERVICE_IDS } from "../services";
import { assemblePage, declarationFor } from "./assemble";
import part from "./one-link.html";

const { about, release } = app;
export const { name: NAME } = about;
export const START = `Set up ${NAME}`;
export const HOME = about.home?.trim();
export const PAGE = assemblePage(app.page, part, NAME, release);

const INCOGNITO = `say "Hey, I noticed I'm in an incognito chat. I can't do what I need to do from here. Paste me in a normal chat to continue." Then stop.`;

const serviceNames = (ids: string[]) => ids.map((id) => SERVICES[id].name).join(", ") || "none yet";

/** What Claude reads about the connector in every chat. `link` is where the
 * person changes what is connected. */
export function connectorInstructions(services: string[], link: string): string {
  const connected = SERVICE_IDS.length
    ? ` Connected to it: ${serviceNames(services)}. Each has its own sign-in: if one says it isn't connected, give them the link in the error and carry on with the others. To add, remove or reconnect one, they open ${link}. Missing data means unknown, not zero.`
    : "";
  return `${NAME}: one person's ${about.kind}, a page in their own Claude account.${connected} When they ask to set up ${NAME}, call app_setup. Before you read, discuss or change what is in it, call app_guide.`;
}

/** Only needed for an app that Claude keeps helping with. */
const home = () => `## Settle into one place

${NAME} has to live in a project, or a channel in Claude Duet. If this conversation is in one, that's its home. They already chose it, so don't ask again.

In an incognito chat, ${INCOGNITO} In any other chat outside a project, tell them that ${NAME} needs a project, which you can't make for them: they open https://claude.ai/projects, select New project, name it ${NAME}, and send "${START}" in a new chat there. Then stop. If they say that this chat is already in a project, carry on.

If its instructions or purpose don't have the text below yet, and you have a tool to set them, add it and keep anything already there. If you have no such tool, carry on, and give it to them at the end.

${HOME}`;

const noHome = () => `## Check where you are

In an incognito chat, ${INCOGNITO} Any other chat works.`;

const services = () => `## Check what they connected

Call app_status to see what they picked: ${SERVICE_IDS.map((id) => `${id} is ${SERVICES[id].name}`).join(", ")}. Use only those, and don't bring up the others.

Call one tool for each. If one returns an error with a link, send them that link and say what to do there. Carry on with the rest while one isn't working.`;

export function setupSteps(): string {
  const parts = [
    HOME ? home() : noHome(),
    `## Check that you can make the page

You need to be able to create an artifact with saved data and connectors here. If you can't, say so now and stop, before you ask them anything. Don't replace it with a static page.`,
    ...(SERVICE_IDS.length ? [services()] : []),
    `## Ask one set of questions

Ask these together, once. Leave out any that ${SERVICE_IDS.length ? "their connected data or " : ""}this conversation already answers. If your tool takes fewer questions at a time, ask the rest straight after. Don't ask anything else.

${app.ask.trim()}

Do the next two parts without stopping.`,
    `## Make their page

Call app_page. It returns the page's source, its size in bytes and its SHA-256. Create a private artifact titled "${NAME}" whose index.html is that source, unchanged. If your tools show the saved file's size or SHA-256, compare them. If they differ, look for what changed in the copy and fix it.

Then declare exactly these capabilities for the artifact:

${JSON.stringify(declarationFor(about))}

"${NAME}" is the connector's name in their Claude settings. If they gave it another name, use that name here and in the page's CONNECTOR constant. "artifact" lets the page update itself when they tap Update.

Below, PAGE means the artifact's link. Never share the page or make it public.`,
    `## Fill it

Call app_guide for the format of the saved data. Read back what you save to check it.

${app.create.trim()}

A scheduled run may start with no memory of this chat, so write the real link in place of PAGE, and start its name with "${NAME}". If you can't create scheduled runs here, carry on and say so at the end.`,
    `## Hand it over

If you have a tool to pin the artifact, pin it. Then send one short message:
- They're set up, with PAGE to open on their phone. They sign in if asked, and allow the connector.
- What you picked for them, in one or two lines. Say they can tell you to change any of it.
- Anything that didn't work.

Ask "Does your page look right?" with the buttons "Yes" and "No". If no, fix it.
${HOME ? `\nIf the text for the project's instructions or the channel's purpose still isn't in place, now give it to them in a block to copy, and ask them to paste it there.\n` : ""}
End with "Now I'll show you how to use it like an app." If you don't know which phone they have, ask with the buttons "iPhone" and "Android". Give only that phone's steps.

iPhone:
1. Open PAGE in Safari. If the link opens in the Claude app instead, copy it, open Safari, and paste it in the address bar.
2. Tap the Share button, the square with an upward arrow. It may be behind the "..." button.
3. Scroll down and tap Add to Home Screen.
4. Leave Open as Web App on if it's shown, change the name if you like, and tap Add.

Android:
1. Open PAGE in Chrome. If it opens in the Claude app instead, copy the link and paste it in Chrome's address bar.
2. Tap the three dots, then Add to Home screen.
3. Choose Install if it's offered, or Create shortcut.

Tell them it may ask them to sign in to Claude once more the first time they open it from the Home Screen.`,
  ];
  return `How to set up ${NAME}, the ${about.kind} of the person who connected it. Call them "you" when you write to them.

How to work:
- Do everything you can yourself, one part after another, without asking or waiting. Asking for this setup is their go-ahead for all of it.
- Stop only for what they alone can do: sign in, answer the one set of questions, and open the page on their phone.
- For anything else, pick a sensible default. Never make up a fact about them. Leave it out.
- They may not be technical. Don't describe the technical parts, list the steps ahead or explain how it works. Keep messages to one or two short sentences.
- Ask with buttons to tap, using your tool for asking the person questions. If you have no such tool, give a short numbered list.
- When a step is theirs, give the exact link or text, then ask with the buttons "Done" and "I'm stuck". Never send them to look for a setting. If they're stuck, ask what they see on the screen.
- If something fails, try to fix it yourself first. If one part can't be done, finish the others and say so at the end.

Before you start, look for an artifact titled "${NAME}" in their account. If there is one, setup has already run: read its saved data, keep it, and finish only the parts that are missing. Never make a second page or a second set of scheduled runs.

${parts.map((step, i) => step.replace("## ", `## ${i + 1}. `)).join("\n\n")}
`;
}

export function guide(): string {
  return `How to look after ${NAME} for the person who connected it. If they have no artifact titled "${NAME}" yet, call app_setup instead.

The saved data of that artifact is the only record, so read it and write it there every time. Read a document before you change it, and send its version with the write. Leave app/page alone, except where the update steps below say so.

${app.guide.trim()}

## Updating the page

The newest version of the page is ${release.version}. app/page says which one they have: {"version": ${release.version}}. If its version is lower, do what they asked first. Then say in one line what the new version changes, and ask "Update your page?" with the buttons "Update" and "Not now". What it changes: ${release.notes} If they ask for the update themselves, go straight ahead. Never bring it up in a scheduled run.

An update replaces the page's code and nothing else. Their saved data, connector and sign-ins stay as they are: never ask them to add or reconnect it, or to send or open an invite link, for an update.

1. Find their artifact titled "${NAME}", and keep that one, because its link may be on their Home Screen. Never make a second page.
2. List its saved documents, and note how many there are.
3. Call app_setup and app_page. If the capabilities in the setup steps give the page something it doesn't have yet, tell them what in one line. Set the artifact's capabilities to exactly those. Then save the source from app_page, unchanged, as that same artifact's index.html, and check its size or SHA-256. If they use another name for the connector, keep it in both. If they had you change how their page looks, make that change again.
4. List the documents again. Everything from step 2 must still be there. Never delete or rewrite any of it for an update.
5. Write the new version to app/page.
6. Tell them it's done, in one line with the page's link. They may need to reload it and choose Allow.
`;
}
