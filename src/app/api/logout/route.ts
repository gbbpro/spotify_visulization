import { NextResponse, type NextRequest } from "next/server";
import { clearTokenCookies, getOrigin } from "@/lib/spotify-auth";

export function POST(request: NextRequest) {
  const response = NextResponse.redirect(new URL("/", getOrigin(request)), 303);
  clearTokenCookies(response);
  return response;
}
