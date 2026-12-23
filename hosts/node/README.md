# Run it on any Node server

> Nobody has put an app online this way yet. The kit's tests pass on it. If you try
> it, please open an issue or a pull request with what happened.

This works on a server of your own, and on a platform that runs a Node process and
keeps its disk. It needs Node 22.18 or later, and an `https` address that Claude can
reach from the internet.

1. Follow [docs/google.md](../../docs/google.md) with your address.
2. Put the settings in a file called `.env`, which git ignores, or wherever your
   platform keeps them:

   | Setting                | What it is                                                                      |
   | ---------------------- | ------------------------------------------------------------------------------- |
   | `APP_URL`              | The address people use, like `https://app.example.com`                          |
   | `OWNER_EMAIL`          | Your Google address                                                             |
   | `GOOGLE_CLIENT_ID`     | From Google                                                                     |
   | `GOOGLE_CLIENT_SECRET` | From Google                                                                     |
   | `PORT`                 | Optional. 3000 if you leave it out                                              |
   | `DATA_FILE`            | Optional. Where the database goes, `data/app.db` if you leave it out            |
   | `TRUST_PROXY`          | `1` if one proxy, like Caddy or nginx, sits in front and sets `X-Forwarded-For` |

3. Run it:

   ```bash
   npm ci
   npm run build
   npm start
   ```

4. Open `/invites` on your address.

`dist/server.mjs` is one file with no dependencies, so you can copy only that to the
server. Node warns that SQLite is experimental, and the OAuth library says that CIMD
is disabled. Both are fine.

## Where things are kept

Everything is in the SQLite file, sign-ins to outside services included, so keep it
private and back it up. Run one copy of the server at a time. On a platform that
wipes the disk with each deploy, attach a volume and point `DATA_FILE` at it.
