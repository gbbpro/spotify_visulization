import { NextResponse, type NextRequest } from "next/server";
import {
  COOKIE,
  clearTokenCookies,
  refreshAccessToken,
  setTokenCookies,
  tokenExpiry,
} from "@/lib/spotify-auth";

/**
 * Hands the browser a short-lived access token (needed by the Web Playback SDK
 * and for Web API calls). The refresh token and client secret never leave the
 * server.
 */
export async function GET(request: NextRequest) {
  const access = request.cookies.get(COOKIE.access)?.value;
  const expires = Number(request.cookies.get(COOKIE.expires)?.value ?? 0);
  const refresh = request.cookies.get(COOKIE.refresh)?.value;

  const headers = { "Cache-Control": "no-store" };

  if (access && expires > Date.now()) {
    return NextResponse.json(
      { accessToken: access, expiresAt: expires },
      { headers },
    );
  }

  if (!refresh) {
    return NextResponse.json({ error: "not_authenticated" }, { status: 401, headers });
  }

  try {
    const token = await refreshAccessToken(refresh);
    const expiresAt = tokenExpiry(token);
    const response = NextResponse.json(
      { accessToken: token.access_token, expiresAt },
      { headers },
    );
    setTokenCookies(response, request, token, expiresAt);
    return response;
  } catch (err) {
    console.error(err);
    const response = NextResponse.json(
      { error: "refresh_failed" },
      { status: 401, headers },
    );
    clearTokenCookies(response);
    return response;
  }
}
