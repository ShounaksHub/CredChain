import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { verifySiweLogin, SESSION_COOKIE_NAME } from "@/lib/server/siwe";
import {
  createSessionRecord,
  deleteSessionRecord,
  StorageUnavailableError,
} from "@/lib/server/store";
import {
  buildSessionCookieOptions,
  getExpectedHostAndOrigin,
  jsonError,
  verifyCsrfOrigin,
} from "@/lib/server/csrf";
import { checkIsAuthorizedAdmin } from "@/lib/server/chain-admin";
import { buildRateLimitHeaders, buildRateLimitKey, rateLimit } from "@/utils/rate-limit";
import { signatureSchema, validateZod } from "@/utils/validation";

const verifyBodySchema = z
  .object({
    message: z.string().min(20).max(2000),
    signature: signatureSchema,
  })
  .strict();

export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) {
    return jsonError("Forbidden: Cross-site request blocked", 403);
  }

  const rl = await rateLimit(buildRateLimitKey(request, "auth-verify"), "auth");
  const rlHeaders = buildRateLimitHeaders(rl);
  if (!rl.success) {
    return jsonError("Too many requests", 429, rlHeaders);
  }

  let body: z.infer<typeof verifyBodySchema>;
  try {
    const raw = await request.json();
    body = validateZod(verifyBodySchema, raw);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Invalid request payload";
    return jsonError(msg, 400, rlHeaders);
  }

  try {
    const { host, origin } = getExpectedHostAndOrigin(request);
    const result = await verifySiweLogin({
      message: body.message,
      signature: body.signature,
      expectedDomain: host,
      expectedOrigin: origin,
    });

    if (!result.ok) {
      return jsonError(`Unauthorized: ${result.error}`, 401, rlHeaders);
    }

    // Rotate any existing session before issuing a new one
    const cookieStore = await cookies();
    const oldSid = cookieStore.get(SESSION_COOKIE_NAME)?.value;
    if (oldSid) {
      deleteSessionRecord(oldSid);
    }

    const session = createSessionRecord(result.address, result.chainId);
    const adminCheck = await checkIsAuthorizedAdmin(result.address);

    const response = NextResponse.json(
      {
        authenticated: true,
        walletAddress: session.walletAddress,
        chainId: session.chainId,
        isAdmin: adminCheck.isAdmin,
      },
      { headers: rlHeaders }
    );

    const cookieOpts = buildSessionCookieOptions();
    response.cookies.set(cookieOpts.name, session.sid, {
      httpOnly: cookieOpts.httpOnly,
      sameSite: cookieOpts.sameSite,
      secure: cookieOpts.secure,
      path: cookieOpts.path,
      maxAge: cookieOpts.maxAge,
    });

    return response;
  } catch (err) {
    if (err instanceof StorageUnavailableError) {
      return jsonError("Authentication service unavailable", 503, rlHeaders);
    }
    return jsonError("Authentication failed", 500, rlHeaders);
  }
}
