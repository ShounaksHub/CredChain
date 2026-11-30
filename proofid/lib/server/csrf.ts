import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSessionRecord, type StoredSession } from "./store";
import { SESSION_COOKIE_NAME } from "./siwe";

export function getExpectedHostAndOrigin(request: Request): {
  host: string;
  origin: string;
} {
  const url = new URL(request.url);
  const host = request.headers.get("host") || url.host;
  const proto =
    request.headers.get("x-forwarded-proto") ||
    url.protocol.replace(":", "") ||
    "http";
  return {
    host,
    origin: `${proto}://${host}`,
  };
}

/**
 * Enforces same-origin CSRF protection for state-changing requests.
 */
export function verifyCsrfOrigin(request: Request): boolean {
  const { host, origin } = getExpectedHostAndOrigin(request);
  const reqOrigin = request.headers.get("origin");
  const referer = request.headers.get("referer");
  const secFetchSite = request.headers.get("sec-fetch-site");

  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "same-site" && secFetchSite !== "none") {
    return false;
  }

  if (reqOrigin) {
    try {
      const parsed = new URL(reqOrigin);
      return parsed.host.toLowerCase() === host.toLowerCase() || reqOrigin.toLowerCase() === origin.toLowerCase();
    } catch {
      return false;
    }
  }

  if (referer) {
    try {
      const parsed = new URL(referer);
      return parsed.host.toLowerCase() === host.toLowerCase();
    } catch {
      return false;
    }
  }

  // Allow non-browser API clients (e.g. curl/Node integration tests) only if no browser cross-site headers are present,
  // while still requiring valid HttpOnly session cookie or SIWE signature.
  return true;
}

export async function getAuthenticatedSession(): Promise<StoredSession | null> {
  const cookieStore = await cookies();
  const sid = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!sid) return null;
  return getSessionRecord(sid);
}

export function buildSessionCookieOptions(maxAgeSeconds = 24 * 60 * 60) {
  return {
    name: SESSION_COOKIE_NAME,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production" && process.env.ALLOW_INSECURE_LOCAL_COOKIE !== "1",
    path: "/",
    maxAge: maxAgeSeconds,
  };
}

export function jsonError(message: string, status: number, headers?: Record<string, string>) {
  return NextResponse.json({ error: message }, { status, headers });
}
