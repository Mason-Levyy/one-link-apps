# One-link apps

Send someone a link. They paste it into Claude, and their own Claude sets up your
app for them.

<img src="docs/page.png" alt="Reading Nook, the example app, on a phone" width="300">

The message they paste looks like this:

> Help me set up Reading Nook, my reading tracker. Follow the steps at this link,
> and do as much as you can for me: https://…/join/…

Claude reads the steps behind the link, asks a few questions with buttons, and
makes the app as a page in their Claude account. They only press Add, sign in and
answer.

- **It's theirs.** The page and everything saved in it live in their own account.
- **It runs on their plan.** You don't pay for anyone's AI. They need a paid Claude
  plan.
- **You can keep improving it.** Everyone gets an Update button that says what's
  new. An update never touches what they saved.

This repository is the server behind the link. It runs on Cloudflare's free plan.
You write the app, and it supplies invites, sign-in, the connector, the setup steps
and updates.

> **Early.** The method comes from a private app that runs on a real account. This
> template and its example pass their tests, which use a stand-in for Google, but
> nobody has set up an app from it for real yet.

## Make an app

Paste this into [Claude Code](https://claude.ai/code):

> Make me a one-link app from https://github.com/Mason-Levyy/one-link-apps.
> Copy it into a new repository of mine and follow its CLAUDE.md. The app I want:
> (say what it should do)

To do it by hand, copy this repository, then replace the files in `app/`:

| File         | What it holds                                                                  |
| ------------ | ------------------------------------------------------------------------------ |
| `app.json`   | The app's name, one line about it, and what its page may use                   |
| `page.html`  | The page, in one file, with `<!-- one-link -->` where the update button goes   |
| `ask.txt`    | What Claude asks during setup, and what it works out by itself                 |
| `create.txt` | What Claude saves and schedules once the page exists                           |
| `guide.txt`  | How the saved data looks, and the rules for looking after it                   |
| `index.ts`   | Puts these together. Outside services and extra tools go here, if you have any |

`src/app.ts` explains every field. The app that comes with it is a reading tracker
with no outside services. `test/sample-app` shows one that has a service with its
own sign-in, one from Google, and a tool.

## Put it online

1. In `wrangler.jsonc`, set `name`. It becomes the start of the address,
   `https://<name>.<account>.workers.dev`.
2. Run `npm install && npm run deploy`, or connect your copy in Cloudflare under
   [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages),
   which then deploys every push to `main`.
3. Follow [docs/google.md](docs/google.md) with that address. It takes a few
   minutes and gives you a client ID and secret.
4. Add three secrets, in the Worker's **Settings > Variables and Secrets** or with
   `npx wrangler secret put <name>`: `OWNER_EMAIL` (your Google address),
   `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.

If you want your own domain, add it under **Settings > Domains & Routes** before
step 3. Everyone's connector keeps the address they joined with.

## Invite someone

Open `/invites` on your address, sign in, and make an invite with the person's
name. Send them the message it shows.

- The first Google account to join with an invite keeps it, so a forwarded link
  doesn't let in a second person.
- Cancelling an invite ends their access and deletes what the server stores about
  them. The page in their account stays theirs.

To use the app yourself, make an invite for yourself.

## Release a new version

```bash
npm run release -- "Bigger buttons, and a list of finished books"
```

This records a new version with that line, which people see next to the Update
button. Then deploy. A test fails if the page changed without a release.

- If the page needs access it didn't have before, the button can't grant it. The
  page asks them to send "Update my … page" to Claude instead.
- Only add to the saved data's format, as optional fields. Everyone's old data has
  to keep working with the new page.

## Trust

A link like this gives someone's Claude instructions, and whoever runs the server
can change those instructions and the page later. So:

- **If you were sent a link,** only use it if you trust the person who sent it. You
  approve the connector, each sign-in and each update yourself, but Claude does the
  rest without asking.
- **If you make an app,** tell people what it does and what it can reach. Say what
  each update really changes. Don't ask for more access than the page uses.

## How it works

1. `/join/<code>` is the invite page. A person can read it, and it has a section of
   steps for Claude. The code is random.
2. `/mcp/<code>` is the connector's address, so the invite travels with it into the
   sign-in. Google says who the person is, and is asked for more only if they pick
   a Google service.
3. Once connected, four tools take over: `app_setup` has the steps, `app_guide` the
   data format and rules, `app_page` the page's source with a checksum, and
   `app_status` the newest version.
4. The page is an artifact with saved data. About once a minute while it's open, it
   asks `app_status` for a newer version.

Each person has their own Durable Object, which holds their time zone and their
sign-ins to outside services. It deletes itself after 90 days without use. The guest
list is one more, with each invite's name and code and the Google account that
joined.

[docs/lessons.md](docs/lessons.md) has what went wrong in real setups, and what the
template does about it.

**Limits**

- Claude can't add a custom connector by itself, so the person has to press Add.
- A page's connector calls don't work for people outside its owner's organization.
  That is why everyone gets their own copy.
- Google shows an "unverified app" warning when an app asks for sensitive access,
  and allows up to 100 people until it's verified.
- It only runs on Cloudflare for now. Vercel is next.

## Develop

```bash
npm install
npm test
npm run check   # types and formatting
npm run dev     # needs the three secrets in .dev.vars, see .dev.vars.example
```

`test/app.test.ts` checks whichever app is in `app/`. `test/template/` checks the
template with its own small app, so changing yours can't break those tests.
