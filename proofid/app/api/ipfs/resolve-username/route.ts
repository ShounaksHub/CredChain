import { NextResponse } from "next/server";
import { jsonError } from "@/lib/server/csrf";
import { getLocalProfileByUsername, isLocalDbAllowed } from "@/lib/server/store";
import { buildRateLimitHeaders, buildRateLimitKey, rateLimit } from "@/utils/rate-limit";
import { usernameSchema, validateZod } from "@/utils/validation";

export async function GET(request: Request) {
  const rl = await rateLimit(buildRateLimitKey(request, "ipfs-resolve-username"), "read");
  const rlHeaders = buildRateLimitHeaders(rl);
  if (!rl.success) {
    return jsonError("Too many requests", 429, rlHeaders);
  }

  const { searchParams } = new URL(request.url);
  const rawUsername = searchParams.get("username");
  if (!rawUsername) {
    return jsonError("Missing username parameter", 400, rlHeaders);
  }

  let username: string;
  try {
    username = validateZod(usernameSchema, rawUsername).toLowerCase();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Invalid username";
    return jsonError(msg, 400, rlHeaders);
  }

  const pinataJwt = process.env.PINATA_JWT;
  if (!pinataJwt) {
    if (!isLocalDbAllowed()) {
      return jsonError("Storage service not configured for production", 503, rlHeaders);
    }
    const match = getLocalProfileByUsername(username);
    if (!match) {
      return jsonError("Profile not found for username", 404, rlHeaders);
    }
    return NextResponse.json(
      { cid: match.cid, walletAddress: match.walletAddress },
      { headers: rlHeaders }
    );
  }

  try {
    const query = `status=pinned&metadata[keyvalues]=${encodeURIComponent(
      JSON.stringify({ username: { value: username, op: "eq" } })
    )}`;
    const res = await fetch(`https://api.pinata.cloud/data/pinList?${query}`, {
      headers: { Authorization: `Bearer ${pinataJwt}` },
      cache: "no-store",
    });

    if (!res.ok) {
      return jsonError("Failed to query IPFS metadata", 502, rlHeaders);
    }

    const data = await res.json();
    if (!data.rows || data.rows.length === 0) {
      return jsonError("Profile not found for username", 404, rlHeaders);
    }

    const pin = data.rows[0];
    return NextResponse.json(
      {
        cid: pin.ipfs_pin_hash,
        walletAddress: pin.metadata?.keyvalues?.walletAddress || "",
      },
      { headers: rlHeaders }
    );
  } catch {
    return jsonError("Internal server error", 500, rlHeaders);
  }
}
