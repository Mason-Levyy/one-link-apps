# Contributing

```bash
npm install
npm test
npm run check   # types and formatting
npm run dev     # needs the three secrets in .dev.vars, see .dev.vars.example
```

- `sdk/` is the kit, and `test/sdk/` checks it with its own small app in
  `test/fixture-app/`. An app can't break those tests.
- `hosts/` has a folder for each place it runs. The tests in `test/sdk/` run once on
  each, so nothing in `sdk/` can depend on one of them.
- `test/app.test.ts` runs for every folder in `apps/`. An app's own tests sit next to
  its code.
- If you change a page in `apps/`, or `sdk/setup/one-link.html`, record a release:
  `APP=reading npm run release -- "What changed"`. A test tells you if you forgot.

Good changes to send:

- Something that went wrong in a real setup, with what Claude or the person did. Add
  it to `docs/lessons.md` with the fix. Leave out names, links and codes.
- A service or an example app, if the service's terms allow it.
- Another place to run it, or a note on how Vercel or a Node server went for you.
  [hosts/README.md](hosts/README.md) has the steps.

The wording in `sdk/setup/steps.ts` and `sdk/setup/invite.ts` came from watching real
setups. If you change it, say in the pull request which setup you tried it in.
