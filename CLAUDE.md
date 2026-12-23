# One-link apps

A development kit for Claude apps that are shared with one link. A small server
gives out invite links. Someone pastes one into Claude, and their Claude sets the app
up in their own account. README.md explains the parts, and docs/reference.md has
every field.

- `sdk/` is the kit. `apps/` has one folder per app. `#app` in package.json says which
  one is deployed. `hosts/` has a folder for each place it can run.

## When someone wants an app

They may not be technical. Do everything you can yourself. Ask choices with buttons,
in short messages, and don't list the steps ahead.

1. If this is still the original repository, make them a copy of their own first, as
   a new private repository. Don't push their app here.
2. Ask only what you can't decide: what the app should do, if they haven't said, and
   its name, with three suggestions.
3. Run `npm run new -- "Its name"` and work in the folder it makes. Read
   `apps/reading` for how the pieces fit, `apps/fitness` for outside services, and
   docs/lessons.md for what to avoid. Leave `sdk/` and `hosts/` alone, so they can take updates
   to it.
   - `app.json`: give it a `home` only if Claude should keep helping after setup, with
     reminders or a chat. Without one, setup works from any chat.
   - `page.html`: one file, made for a phone, in light and dark. Numbers and buttons,
     no paragraphs. Keep everything in saved data, and show Undo after a change. Text
     from saved data or tools goes in with `textContent`. Handle no data yet, a failed
     load, and being opened outside Claude.
   - `ask.txt`: four questions at most, with button labels.
   - `guide.txt`: an example of every document, then the rules.
   - Outside services go next to `index.ts`. Check that the service's terms allow it.
     The dieting app in `apps/fitness` is a sample, so don't ship it as a real one.
4. Delete the new app's `release.json`, and run `npm run release`. Then run `npm test`
   and `npm run check`, and look at the page in a browser at phone width.
5. Show them a picture of the page, and change what they want changed.
6. Put it online with the guide in `hosts/`. Suggest Cloudflare unless they already
   use something else, because the app this kit
   came from runs there. They have to sign in
   to the host and make the Google client themselves. Give them one link and one thing to do at a time,
   with the real address filled in. Have them put the secrets in the
   host's settings themselves. Never ask for a secret in the chat, and never commit one.
7. Give them the link to `/invites`, and suggest they invite themselves first.

## Changing an app that's in use

- After any change to the page, run `npm run release -- "What changed"`. People read
  that line before they update, so say what they'll notice, and be honest about it.
- Only add to the saved data's format, as optional fields.
- `sdk/setup/steps.ts` and `sdk/setup/invite.ts` hold wording that came from real
  setups. Change it with care.

## Commands

`npm test`, `npm run check` (types and formatting), `npm run release`, `npm run dev`.
