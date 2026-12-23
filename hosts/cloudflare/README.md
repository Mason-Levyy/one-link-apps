# Run it on Cloudflare

This is the host the kit was first written for, and these steps were last followed with
a new app in December 2026. A group of friends fits its free plan.

1. In `wrangler.jsonc`, set `name`. It becomes the start of the address,
   `https://<name>.<account>.workers.dev`.
2. Open [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages),
   press **Create application > From Git repository > Continue with GitHub**, pick your
   copy and press **Deploy**. It takes about a minute, and every push to `main` then
   deploys by itself. The project name has to be the `name` from step 1.

   If your copy isn't in the list, open **Cloudflare Workers and Pages** in your
   [GitHub apps](https://github.com/settings/installations), add the repository and
   press **Save**.

   With a terminal, `npm run deploy` does the same once.

3. If you want your own domain, add it on the Worker's **Domains** tab now.
   Everyone's connector keeps the address they joined with.
4. Follow [docs/google.md](../../docs/google.md) with your address.
5. On the Worker's **Settings** tab, press **Add variable** and add these three. Tick
   **Secret** for each one. `npx wrangler secret put <name>` works too.
   - `OWNER_EMAIL`, your Google address
   - `GOOGLE_CLIENT_ID`
   - `GOOGLE_CLIENT_SECRET`
6. Open `/invites` on your address.

To run it on your computer, copy `.dev.vars.example` to `.dev.vars`, fill it in, and run
`npm run dev`.

## Where things are kept

Each person has their own Durable Object, and the guest list is one more. Sign-ins
that are under way and Claude's tokens are in Workers KV.
