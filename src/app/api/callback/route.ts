import { NextResponse, type NextRequest } from "next/server";
import {
  COOKIE,
  exchangeCode,
  getOrigin,
  getRedirectUri,
  setTokenCookies,
} from "@/lib/spotify-auth";

export async function GET(request: NextRequest) {
  const url = request.nextUrl;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");
  const savedState = request.cookies.get(COOKIE.state)?.value;

  const home = new URL("/", getOrigin(request));

  if (error) {
    home.searchParams.set("error", error);
    return NextResponse.redirect(home);
  }
  if (!code || !state || state !== savedState) {
    home.searchParams.set("error", "state_mismatch");
    return NextResponse.redirect(home);
  }

  try {
    const token = await exchangeCode(code, getRedirectUri(request));
    const response = NextResponse.redirect(home);
    setTokenCookies(response, request, token);
    response.cookies.delete(COOKIE.state);
    return response;
  } catch (err) {
    console.error(err);
    home.searchParams.set("error", "token_exchange_failed");
    return NextResponse.redirect(home);
  }
}
