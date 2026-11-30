import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/server/siwe";
import { deleteSessionRecord } from "@/lib/server/store";
import { buildSessionCookieOptions, jsonError, verifyCsrfOrigin } from "@/lib/server/csrf";

export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) {
    return jsonError("Forbidden: Cross-site request blocked", 403);
  }

  const cookieStore = await cookies();
  const sid = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (sid) {
    deleteSessionRecord(sid);
  }

  const response = NextResponse.json({ authenticated: false });
  const cookieOpts = buildSessionCookieOptions(0);
  response.cookies.set(cookieOpts.name, "", {
    httpOnly: cookieOpts.httpOnly,
    sameSite: cookieOpts.sameSite,
    secure: cookieOpts.secure,
    path: cookieOpts.path,
    maxAge: 0,
  });

  return response;
}
