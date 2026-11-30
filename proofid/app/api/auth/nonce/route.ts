import { NextResponse } from "next/server";
import { createNonceRecord, StorageUnavailableError } from "@/lib/server/store";
import { SIWE_STATEMENT } from "@/lib/server/siwe";
import { getExpectedHostAndOrigin, jsonError } from "@/lib/server/csrf";
import { buildRateLimitHeaders, buildRateLimitKey, rateLimit } from "@/utils/rate-limit";
import { TARGET_CHAIN_ID } from "@/lib/web3/chains";

export async function GET(request: Request) {
  const rl = await rateLimit(buildRateLimitKey(request, "auth-nonce"), "auth");
  const rlHeaders = buildRateLimitHeaders(rl);
  if (!rl.success) {
    return jsonError("Too many requests", 429, rlHeaders);
  }

  try {
    const { nonce, expiresAt } = createNonceRecord(5 * 60 * 1000);
    const { host, origin } = getExpectedHostAndOrigin(request);
    const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID || TARGET_CHAIN_ID);

    return NextResponse.json(
      {
        nonce,
        expiresAt,
        domain: host,
        uri: origin,
        chainId,
        statement: SIWE_STATEMENT,
      },
      { headers: rlHeaders }
    );
  } catch (err) {
    if (err instanceof StorageUnavailableError) {
      return jsonError("Authentication service unavailable", 503, rlHeaders);
    }
    return jsonError("Failed to issue authentication challenge", 500, rlHeaders);
  }
}
