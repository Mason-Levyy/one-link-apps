# Reference

An app is a folder in `apps/` whose `index.ts` exports `defineApp({...})`. The types
are in [`sdk/define.ts`](../sdk/define.ts), so your editor shows them as you type.

## app.json

| Field             | What it's for                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`            | The app's name. Its connector and page have the same one                                                                                                      |
| `kind`            | Finishes "Help me set up Fit Coach, my …"                                                                                                                     |
| `intro`           | One or two sentences on the invite page                                                                                                                       |
| `home`            | Optional. The standing instruction for the project the app lives in, 500 characters at most. With it, setup asks for a project. Without it, any chat works    |
| `capabilities`    | Optional. What the page uses besides saved data, its connector and updating itself. `{ "sample": {} }` lets it ask Claude questions, on the person's own plan |
| `pageTools`       | Optional. The tools of yours that the page calls                                                                                                              |
| `otherConnectors` | Optional. Tools of other connectors that the page calls. Only list a connector that everyone has                                                              |

`npm test` fails if `pageTools` or `capabilities` doesn't match the page.

## The page

One HTML file, with `<!-- one-link -->` on a line before your script. The kit puts
the Update button there, and a `oneLink` object:

| Call                          | What you get                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------ |
| `await oneLink.db`            | The page's saved data, or `null` outside Claude                                            |
| `oneLink.call(tool, input)`   | The JSON that one of your tools returned                                                   |
| `await oneLink.use("sample")` | Another capability, or `null` if this view can't have it                                   |
| `oneLink.trouble(error)`      | What went wrong, in words for the person                                                   |
| `oneLink.broken(error)`       | The same, but empty unless the connector itself is the problem, which stops every call     |
| `oneLink.name`, `.version`    | The connector's name in this person's settings, and the version of the page that's running |

Saved data is made of documents in collections, like `counter/today`:

```js
const db = await oneLink.db;
if (!db) return show("Open this page in Claude, signed in.");
const today = db.doc("counter/today");
today.onSnapshot((snap) => draw(snap.data()));
await today.set({ what: "Glasses of water", count: 3 });
```

`app/page` belongs to the kit. Put text from saved data and tools on the page with
`textContent`, because it can hold anything.

## Services

A service is something the person can pick and sign in to. Give it `googleScopes` for
Google, or `signIn` for a form of your own.

```ts
import { type Service, ShownError, reply } from "../../sdk";

export const garden: Service = {
  name: "Garden Shed",
  about: "Your list of plants",
  signIn: {
    fields: `<label>Password <input name="password" type="password" required></label>`,
    async submit(form) {
      const token = await signInToGarden(form.get("password"));
      if (!token) throw new ShownError("That password didn't work.");
      return { token };
    },
  },
  tools(server, { saved, expired }) {
    server.registerTool("garden_plants", { description: "Their plants." }, async () => {
      const { token } = await saved<{ token: string }>();
      const response = await fetchPlants(token);
      if (response.status === 401) await expired();
      return reply(await response.json());
    });
  },
};
```

What `submit` returns is stored for that person, so return tokens and never the
password. A `ShownError` appears above the form, or goes to Claude if a tool throws it.

`tools` gets the person's own side of the service. Everything up to `storage` returns a promise:

| Name                     | What it does                                                                |
| ------------------------ | --------------------------------------------------------------------------- |
| `saved()`                | What `submit` returned. If they aren't signed in, Claude gets the link      |
| `save(value)`            | Replaces it, for example with renewed tokens                                |
| `expired()`              | Signs them out, and gives Claude the link to sign in again                  |
| `googleToken(rejected?)` | A working Google token. Pass one that Google just refused to get a new one  |
| `storage`                | `get`, `put`, `delete` and `list(prefix)`, for this person and service only |
| `timeZone`               | Their time zone, like `America/Denver`                                      |
| `link`                   | Where they change what's connected                                          |
| `env`                    | The secrets and settings of the deployment                                  |

`storage` holds anything that JSON can, and works the same on every host. It's emptied
when the person signs out or changes account. `apps/fitness/dieting-app` uses it.

A tool that needs no sign-in goes in the app's own `tools(server, access)`.

## The text files

- `ask.txt` has the setup questions with their button labels, four at most, and what
  Claude should work out without asking.
- `create.txt` says what to save and schedule once the page exists. Write PAGE where
  the page's link goes.
- `guide.txt` shows an example of every document in the saved data, then the rules.
  Claude reads it before it touches anything.

## Commands

| Command                             | What it does                                                         |
| ----------------------------------- | -------------------------------------------------------------------- |
| `npm run new -- "Plant Pal"`        | Starts an app, and makes it the one that's deployed                  |
| `npm run release -- "What changed"` | Records a new version of the deployed app. `APP=reading` for another |
| `npm test`, `npm run check`         | Tests, then types and formatting                                     |
| `npm run dev`, `npm run deploy`     | Runs it on your computer, or puts it online, with Cloudflare         |
| `npm run build`, `npm start`        | The same as a [Node server](../hosts/node/README.md)                 |
