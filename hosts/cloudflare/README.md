# Run it on Cloudflare

This is the host the kit was first written for. A group of friends fits its free plan.

1. In `wrangler.jsonc`, set `name`. It becomes the start of the address,
   `https://<name>.<account>.workers.dev`.
2. Run `npm run deploy`, or connect your copy in Cloudflare under
   [Workers & Pages](https://dash.cloudflare.com/?to=/:account/workers-and-pages),
   which then deploys every push to `main`.
3. If you want your own domain, add it under **Settings > Domains & Routes** now.
   Everyone's connector keeps the address they joined with.
4. Follow [docs/google.md](../../docs/google.md) with your address.
5. Add three secrets, in the Worker's **Settings > Variables and Secrets** or with
   `npx wrangler secret put <name>`: `OWNER_EMAIL` (your Google address),
   `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
6. Open `/invites` on your address.

To run it on your computer, copy `.dev.vars.example` to `.dev.vars`, fill it in, and run
`npm run dev`.

## Where things are kept

Each person has their own Durable Object, and the guest list is one more. Sign-ins
that are under way and Claude's tokens are in Workers KV.
