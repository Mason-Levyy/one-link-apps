<img src="docs/logo.svg" alt="" width="88">

# One-link apps

[![Make an app with Claude](https://img.shields.io/badge/make%20an%20app-with%20Claude-d97757?logo=claude&logoColor=white)][make]
[![CI](https://github.com/Mason-Levyy/one-link-apps/actions/workflows/ci.yml/badge.svg)](https://github.com/Mason-Levyy/one-link-apps/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-c1f34e)](LICENSE)
[![Runs on Cloudflare, Vercel or Node](https://img.shields.io/badge/runs%20on-Cloudflare%20%7C%20Vercel%20%7C%20Node-5b8def)](#put-it-online)

A development kit for Claude apps that you share with one link. You build the app
once. Each person pastes your link into Claude, and their own Claude sets up their
own copy, in their own account.

<img src="docs/fit-coach.png" alt="Three screens of Fit Coach on a phone: steps and today's workout, the workout's exercises, and a chat that logged a meal" width="760">

This is Fit Coach, the main example. It reads your sleep and workouts from Google
Health and your meals from a dieting app, plans two weeks of training, and lets you
talk to your coach. It's a web app that runs on a Claude artifact. You save it to
your phone's Home Screen and open it like any other app.

[What people see](#what-its-like-for-the-person-you-send-it-to) ·
[Make an app](#make-an-app) · [Put it online](#put-it-online) ·
[How it works](#how-it-works) · [Reference](docs/reference.md)

## What it's like for the person you send it to

They need a phone and a paid Claude plan. You send them this:

> Help me set up Fit Coach, my training coach. Follow the steps at this link, and do
> as much as you can for me: https://…/join/…

They paste it into Claude, and from there it's buttons:

1. Claude checks that it's in a project, so the coach has a home, and adds the
   project's instructions if it can.
2. They press Add for the connector, sign in with Google, pick what to connect
   (Google Health, the dieting app or both) and sign in to each.
3. Claude asks a few questions, like "Main goal?", with the answers as buttons.
4. Claude makes the page, writes the first two weeks and schedules the morning
   message.
5. Claude shows them how to add it to the Home Screen of their phone, so it feels just like a traditional phone app.

After that it's theirs. The page, the plan and the chat are saved in their account,
and it runs on their Claude plan. When you improve the app, they see what changed
and an Update button and they are able to up-version their artifact with any fixes that you have created.

## Why sharing an artifact isn't enough

An artifact can now store data, call connectors and ask Claude questions, which is
enough to build a real app on. The Share button gives people your page. An app like
Fit Coach also needs each person to have their own sign-ins, data, schedule and
updates. That's what this kit adds:

| The kit has                                                 | You write                                      |
| ----------------------------------------------------------- | ---------------------------------------------- |
| Invite links, and a page to make and cancel them            | The page, as one HTML file                     |
| Google sign-in, and a sign-in form for any other service    | What to ask during setup                       |
| A connector (MCP server) with each person's access separate | How the saved data looks, and the rules for it |
| Setup steps for Claude, worked out in real setups           | Tools for the outside services you use         |
| Versions, and an Update button in every page                |                                                |

There is no central app and no shared database of what people do in it. Your part
is one small server. Run it on Cloudflare, Vercel or a server of your own. For a group
of friends, a free plan is enough.

## Make an app

[Open Claude Code with the request filled in][make], say what the app should do, and send
it. The badge at the top of this page does the same. You need a paid Claude plan and a
GitHub account.

Or do it by hand, with Node 22.18 or later:

```bash
git clone https://github.com/Mason-Levyy/one-link-apps my-app
cd my-app
npm install
npm run new -- "Plant Pal"
```

That makes `apps/plant-pal/`, a small app that already works, and makes it the one
that gets deployed. An app is a folder:

| File         | What it holds                                                           |
| ------------ | ----------------------------------------------------------------------- |
| `app.json`   | The app's name, a line about it, and what its page may use              |
| `page.html`  | The page, with `<!-- one-link -->` where the Update button goes         |
| `ask.txt`    | What Claude asks during setup, and what it works out by itself          |
| `create.txt` | What Claude saves and schedules once the page exists                    |
| `guide.txt`  | How the saved data looks, and the rules for looking after it            |
| `index.ts`   | Puts these together with `defineApp`, and adds services and extra tools |

An outside service is one object. This is all of Google Health's:

```ts
export const googleHealth: Service = {
  name: "Google Health",
  about: "Sleep, recovery, steps and workouts from a Fitbit",
  googleScopes: [/* what to ask Google for */],
  tools: (server, { googleToken, timeZone, link }) =>
    registerHealthTools(server, { googleToken, timeZone, link }),
};
```

The kit shows it in the picker, sends people to Google for access, keeps their
token fresh and gives your tools one that works. [docs/reference.md](docs/reference.md)
has every field, the page's functions and the tools.

## Examples

- [`apps/fitness`](apps/fitness) is Fit Coach: two services, a chat on the page,
  scheduled messages. Google Health is real. The dieting app is a sample with its own
  small food list and the password `demo`, so replace it with a service whose terms
  allow this.
- [`apps/reading`](apps/reading) is Reading Nook, a
  [reading tracker](docs/reading-nook.png) with no outside services.
- [`apps/starter`](apps/starter) is a counter, and what `npm run new` copies.

`#app` in `package.json` says which one is deployed.

## Put it online

Pick where it runs. Each guide says what to press and where the secrets go.

| Host                                     | What you need                        | Tried so far                                            |
| ---------------------------------------- | ------------------------------------ | ------------------------------------------------------- |
| [Cloudflare](hosts/cloudflare/README.md) | A free account                       | An app from this kit, from deploying to setup in Claude |
| [Vercel](hosts/vercel/README.md)         | A free account, with a free database | Automated tests only, not a real deployment yet         |
| [Any Node server](hosts/node/README.md)  | A server with an `https` address     | Automated tests only, not a real deployment yet         |

Each one also needs a Google client for the sign-in, which is free and takes a few
minutes ([docs/google.md](docs/google.md)).

**Prefer another platform?** I'd appreciate a pull request that adds it.
[hosts/README.md](hosts/README.md) says how. It comes down to a small storage file and
a guide, and the kit's tests then run on your host too.

## Invite people

Open `/invites` on your address, sign in, and make an invite with the person's
name. Send them the message it shows. Invite yourself first.

- The first Google account to join with an invite keeps it, so a forwarded link
  doesn't let in a second person.
- Cancelling an invite ends their access and deletes what the server stores about
  them. The page in their account stays theirs.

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

## How it works

```mermaid
flowchart LR
  link["Invite link"] -->|pasted into| claude["Their Claude"]
  subgraph account["Their Claude account"]
    claude -->|makes and looks after| page["The page: an artifact<br>with its own saved data"]
  end
  claude -->|connector| server["Your server"]
  page -->|connector| server
  server --> person["Their own storage:<br>sign-ins and time zone"]
  server --> services["Google Health,<br>a dieting app"]
```

1. `/join/<code>` is the invite page. A person can read it, and it has a section of
   steps for Claude. The code is random.
2. `/mcp/<code>` is the connector's address, so the invite travels with it into the
   sign-in. Google says who the person is, and is asked for more only if they pick
   a Google service.
3. Once connected, four tools take over: `app_setup` has the steps, `app_guide` the
   data format and rules, `app_page` the page's source with a checksum, and
   `app_status` the newest version. Your services add their own.
4. While the page is open, it asks `app_status` for a newer version about once a
   minute.

Each person has their own part of the storage, which holds their time zone, their
sign-ins to outside services and anything your services store. It's deleted after 90
days without use. The guest list has each invite's name and code and the Google
account that joined.

[docs/lessons.md](docs/lessons.md) has what went wrong in real setups, and what the
kit does about it.

## Limits

- Claude can't add a custom connector by itself, so the person has to press Add.
  On a Team or Enterprise plan only an owner can add one, so use a personal plan.
- A page's connector calls don't work for people outside its owner's organization.
  That is why everyone gets their own copy.
- Google shows an "unverified app" warning when an app asks for sensitive access,
  and allows up to 100 people until it's verified.

## Trust

A link like this gives someone's Claude instructions, and whoever runs the server
can change those instructions and the page later.

If you were sent a link, only use it if you trust the person who sent it. You
approve the connector, each sign-in and each update yourself, but Claude does the
rest without asking.

If you make an app, tell people what it does and what it can reach, and say what
each update really changes. Don't ask for more access than the page uses. You run
the server that holds their sign-ins, so read [SECURITY.md](SECURITY.md) first.

Fit Coach isn't medical advice, and this project isn't affiliated with Anthropic,
Google, Cloudflare or Vercel.

## Contribute

[CONTRIBUTING.md](CONTRIBUTING.md) says how to run the tests and what makes a good
change, and the [code of conduct](CODE_OF_CONDUCT.md) applies to everyone. The
license is [MIT](LICENSE).

[make]: https://claude.ai/code?prompt=Make%20me%20a%20one-link%20app%20from%20https%3A%2F%2Fgithub.com%2FMason-Levyy%2Fone-link-apps.%20Copy%20it%20into%20a%20new%20repository%20of%20mine%20and%20follow%20its%20CLAUDE.md.%20The%20app%20I%20want%3A%20&repositories=Mason-Levyy/one-link-apps
