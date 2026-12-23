# Run it on Vercel

> Nobody has put an app online this way yet. The kit's tests pass with the function
> that Vercel would run and a stand-in for the database. If you try it, please open
> an issue or a pull request with what happened.

You need a [Vercel](https://vercel.com) account. Vercel's
[Hobby plan](https://vercel.com/docs/plans/hobby) and
[Upstash's free plan](https://upstash.com/pricing/redis) should be enough for a group
of friends. Hobby is for personal use, so an app that makes money needs Pro.

1. [Import your copy](https://vercel.com/new) of the repository. Leave the build
   settings alone, because `vercel.json` has them. The address shows an error until
   the next two steps are done.
2. Install [Upstash](https://vercel.com/marketplace/upstash) from Vercel's marketplace,
   make a Redis database and connect it to the project. That adds `KV_REST_API_URL`
   and `KV_REST_API_TOKEN`, so you don't copy anything.
3. If you want your own domain, add it under **Settings > Domains** now. Everyone's
   connector keeps the address they joined with.
4. Follow [docs/google.md](../../docs/google.md) with your address. Use the project's
   production domain. The longer addresses that Vercel makes for each deployment ask
   visitors to sign in to Vercel.
5. Under **Settings > Environment Variables**, add `OWNER_EMAIL` (your Google
   address), `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`.
6. Redeploy, so it picks up the settings. Then open `/invites` on your address.

If Claude can't connect, check that **Settings > Deployment Protection** is on
**Standard Protection** or off. **All Deployments** shuts Claude out too.

## Where things are kept

Everything is in the Redis database. Each person is one hash, which Redis deletes 90
days after they last used the app. Give each app a database of its own.

If you already have an Upstash database, `UPSTASH_REDIS_REST_URL` and
`UPSTASH_REDIS_REST_TOKEN` work too.
