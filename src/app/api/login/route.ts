import { NextResponse, connection, type NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { COOKIE, SCOPES, cookieSecure, getConfig, getRedirectUri } from "@/lib/spotify-auth";

export async function GET(request: NextRequest) {
  await connection(); // per-request: random state + env lookup
  const { clientId } = getConfig();
  const state = randomBytes(16).toString("hex");

  const params = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    scope: SCOPES,
    redirect_uri: getRedirectUri(request),
    state,
  });

  const response = NextResponse.redirect(
    `https://accounts.spotify.com/authorize?${params}`,
  );
  response.cookies.set(COOKIE.state, state, {
    httpOnly: true,
    secure: cookieSecure(request),
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return response;
}
