/** Signing in with Google, which says who the person is and can also grant
 * access to the Google services they picked. */

import { ShownError } from "./errors";
import type { Settings } from "./host";

const AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

interface GoogleClient {
  id: string;
  secret: string;
}

export function googleClient({ GOOGLE_CLIENT_ID: id, GOOGLE_CLIENT_SECRET: secret }: Settings) {
  if (!id || !secret) {
    throw new ShownError("This connector isn't set up yet: its Google secrets are missing.");
  }
  return { id, secret };
}

export interface GoogleSignIn {
  sub: string;
  email: string;
  emailVerified: boolean;
  /** Null when only the identity was asked for. */
  refreshToken: string | null;
  granted: Set<string>;
}

/** Google won't renew this sign-in: only the person signing in again can. */
export class GoogleSignInExpired extends Error {}

/** With no scopes, Google is only asked who the person is. Otherwise
 * prompt=consent, because Google only sends a refresh token with that screen. */
export function googleAuthorizeUrl(
  client: GoogleClient,
  { redirectUri, state, scopes }: { redirectUri: string; state: string; scopes: string[] },
): string {
  const url = new URL(AUTHORIZE_URL);
  url.search = new URLSearchParams({
    client_id: client.id,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: ["openid", "email", ...scopes].join(" "),
    state,
    ...(scopes.length ? { access_type: "offline", prompt: "consent" } : {}),
  }).toString();
  return url.href;
}

async function requestToken(
  client: GoogleClient,
  fields: Record<string, string>,
): Promise<Record<string, any>> {
  const response = await fetch(TOKEN_URL, {
    method: "POST",
    body: new URLSearchParams({ client_id: client.id, client_secret: client.secret, ...fields }),
  });
  const body = (await response.json().catch(() => ({}))) as Record<string, any>;
  if (response.ok) return body;
  if (body.error === "invalid_grant") throw new GoogleSignInExpired();
  throw new Error(`Google sign-in failed: ${body.error ?? response.status}`);
}

export async function exchangeGoogleCode(
  client: GoogleClient,
  { code, redirectUri }: { code: string; redirectUri: string },
): Promise<GoogleSignIn> {
  const token = await requestToken(client, {
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri,
  });
  const response = await fetch(USERINFO_URL, {
    headers: { authorization: `Bearer ${token.access_token}` },
  });
  if (!response.ok) throw new Error(`Google sign-in failed: ${response.status}`);
  const user = (await response.json()) as Record<string, any>;
  return {
    sub: user.sub,
    email: String(user.email ?? "").toLowerCase(),
    emailVerified: user.email_verified === true,
    refreshToken: token.refresh_token ?? null,
    granted: new Set(String(token.scope ?? "").split(" ")),
  };
}

export async function refreshGoogleToken(
  client: GoogleClient,
  refreshToken: string,
): Promise<{ accessToken: string; expiresIn: number }> {
  const token = await requestToken(client, {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
  });
  return { accessToken: token.access_token, expiresIn: token.expires_in };
}
