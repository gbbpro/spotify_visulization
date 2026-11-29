import "server-only";
import type { NextRequest, NextResponse } from "next/server";

export const SCOPES = [
  "streaming",
  "user-read-private",
  "user-read-email",
  "user-read-playback-state",
  "user-modify-playback-state",
  "user-read-currently-playing",
].join(" ");

export const COOKIE = {
  access: "sv_access",
  expires: "sv_expires",
  refresh: "sv_refresh",
  state: "sv_state",
} as const;

const TOKEN_URL = "https://accounts.spotify.com/api/token";

export function getConfig() {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error(
      "Missing SPOTIFY_CLIENT_ID or SPOTIFY_CLIENT_SECRET environment variables.",
    );
  }
  return { clientId, clientSecret };
}

/**
 * The redirect URI must match one registered in the Spotify dashboard exactly.
 * Set SPOTIFY_REDIRECT_URI to pin it; otherwise it is derived from the request
 * origin (e.g. http://127.0.0.1:3000/api/callback locally).
 */
export function getRedirectUri(request: NextRequest) {
  if (process.env.SPOTIFY_REDIRECT_URI) return process.env.SPOTIFY_REDIRECT_URI;
  return `${getOrigin(request)}/api/callback`;
}

/**
 * The origin the browser actually used. request.nextUrl normalizes 127.0.0.1
 * to "localhost", which Spotify rejects and which would also put cookies on
 * the wrong host, so read the Host headers instead.
 */
export function getOrigin(request: NextRequest) {
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0].trim() ??
    request.headers.get("host") ??
    request.nextUrl.host;
  const proto =
    request.headers.get("x-forwarded-proto")?.split(",")[0].trim() ??
    request.nextUrl.protocol.replace(":", "");
  return `${proto}://${host}`;
}

function isHttps(request: NextRequest) {
  return getOrigin(request).startsWith("https:");
}

export type TokenResponse = {
  access_token: string;
  token_type: string;
  scope: string;
  expires_in: number;
  refresh_token?: string;
};

async function tokenRequest(body: URLSearchParams): Promise<TokenResponse> {
  const { clientId, clientSecret } = getConfig();
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
    },
    body,
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Spotify token request failed (${res.status}): ${text}`);
  }
  return res.json();
}

export function exchangeCode(code: string, redirectUri: string) {
  return tokenRequest(
    new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    }),
  );
}

export function refreshAccessToken(refreshToken: string) {
  return tokenRequest(
    new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
    }),
  );
}

function cookieBase(request: NextRequest) {
  return {
    httpOnly: true,
    secure: isHttps(request),
    sameSite: "lax" as const,
    path: "/",
  };
}

/** Refresh a minute early so the client never holds a token about to expire. */
export function tokenExpiry(token: TokenResponse) {
  return Date.now() + (token.expires_in - 60) * 1000;
}

/** Writes the token cookies onto a response. */
export function setTokenCookies(
  response: NextResponse,
  request: NextRequest,
  token: TokenResponse,
  expiresAt = tokenExpiry(token),
) {
  const base = cookieBase(request);
  response.cookies.set(COOKIE.access, token.access_token, {
    ...base,
    maxAge: token.expires_in,
  });
  response.cookies.set(COOKIE.expires, String(expiresAt), {
    ...base,
    maxAge: token.expires_in,
  });
  if (token.refresh_token) {
    response.cookies.set(COOKIE.refresh, token.refresh_token, {
      ...base,
      maxAge: 60 * 60 * 24 * 60,
    });
  }
}

export function cookieSecure(request: NextRequest) {
  return isHttps(request);
}

export function clearTokenCookies(response: NextResponse) {
  for (const name of Object.values(COOKIE)) response.cookies.delete(name);
}
