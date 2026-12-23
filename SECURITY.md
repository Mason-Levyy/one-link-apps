# Security

Report a problem privately, with **Report a vulnerability** on this repository's
Security tab. Please don't open a public issue for it.

## If you run an app

- Your Worker holds what people's sign-ins return, such as Google tokens. Each
  person's are in their own Durable Object. You could read them, so tell people that.
- Secrets go in Cloudflare or in `.dev.vars`, which git ignores. Never commit one.
- An invite link works for the first Google account that uses it. Send it privately,
  and cancel it on `/invites` if it goes to the wrong person.
- A sign-in form should send the password to the service and store only the tokens
  that come back.
- Text from an outside service can hold instructions meant for Claude. Give a tool
  the narrowest access that works, and mark the ones that change something with
  `readOnlyHint: false`.
