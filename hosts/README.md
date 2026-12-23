# Hosts

The kit runs anywhere that has web-standard `Request` and `Response`, and somewhere to
store data. Each folder here is one place to run it, with its own guide.

| Host                               | What it stores data in         | Tried so far                                            |
| ---------------------------------- | ------------------------------ | ------------------------------------------------------- |
| [Cloudflare](cloudflare/README.md) | Durable Objects and Workers KV | An app from this kit, from deploying to setup in Claude |
| [Vercel](vercel/README.md)         | Upstash Redis                  | Automated tests only, not a real deployment yet         |
| [Any Node server](node/README.md)  | A SQLite file                  | Automated tests only, not a real deployment yet         |

If you put an app online with one of the last two, an issue or a pull request saying
how it went helps the next person.

## Add a host

Is the platform you like missing? A pull request is very welcome. Fly.io, Railway,
Render, Deno Deploy, Netlify and AWS would all be useful, and some of them may need
only a guide on top of `node/`.

A host is a [`Host`](../sdk/host.ts), and `serve(request, host)` in
[`sdk/server.ts`](../sdk/server.ts) does the rest. You can skip most of it by giving
`hostFrom` these parts:

| Part       | What it does                                                                             |
| ---------- | ---------------------------------------------------------------------------------------- |
| `settings` | `OWNER_EMAIL`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and anything an app adds       |
| `keeper`   | Who keeps the data, for the privacy page                                                 |
| `keys`     | Text by key that expires, with the shape of Workers KV                                   |
| `box`      | Storage for one person, by name. `putNew` has to be atomic, so an invite works only once |
| `count`    | Counts visits for a minute, so strangers can't use up a free plan                        |
| `visitor`  | The visitor's address, from something they can't fake                                    |

1. Make `hosts/<name>/`. If it runs Node, use `listener` from `node/listener.ts` and
   `bundle` from `bundle.mjs`, the way `vercel/` does. If it only needs another
   database, start from `node/sqlite.ts` or `vercel/redis.ts`.
2. Add the storage to `test/hosts/storage.test.ts`.
3. Add `test/hosts/<name>.ts`, and a line for it in `vitest.config.ts`. The kit's
   whole sign-in then runs on your host too.
4. Write `hosts/<name>/README.md`: what to press, where the secrets go, what the free
   plan allows, and whether you tried it on a real deployment.
5. Add it to the table above and to the one in the main README.

Apps never see the host. Their tools get `storage`, which works the same everywhere.
