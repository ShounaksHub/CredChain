import { NextResponse } from "next/server";
import { jsonError } from "@/lib/server/csrf";
import { getLocalProfileByWallet, isLocalDbAllowed } from "@/lib/server/store";
import { buildRateLimitHeaders, buildRateLimitKey, rateLimit } from "@/utils/rate-limit";
import { validateZod, walletAddressSchema } from "@/utils/validation";

export async function GET(request: Request) {
  const rl = await rateLimit(buildRateLimitKey(request, "ipfs-resolve-wallet"), "read");
  const rlHeaders = buildRateLimitHeaders(rl);
  if (!rl.success) {
    return jsonError("Too many requests", 429, rlHeaders);
  }

  const { searchParams } = new URL(request.url);
  const rawWallet = searchParams.get("walletAddress");
  if (!rawWallet) {
    return jsonError("Missing walletAddress parameter", 400, rlHeaders);
  }

  let walletAddress: string;
  try {
    walletAddress = validateZod(walletAddressSchema, rawWallet).toLowerCase();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Invalid wallet address";
    return jsonError(msg, 400, rlHeaders);
  }

  const pinataJwt = process.env.PINATA_JWT;
  if (!pinataJwt) {
    if (!isLocalDbAllowed()) {
      return jsonError("Storage service not configured for production", 503, rlHeaders);
    }
    const match = getLocalProfileByWallet(walletAddress);
    if (!match) {
      return jsonError("Profile not found for wallet", 404, rlHeaders);
    }
    return NextResponse.json(
      { cid: match.cid, username: match.username },
      { headers: rlHeaders }
    );
  }

  try {
    const query = `status=pinned&metadata[keyvalues]=${encodeURIComponent(
      JSON.stringify({ walletAddress: { value: walletAddress, op: "eq" } })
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
      return jsonError("Profile not found for wallet", 404, rlHeaders);
    }

    const pin = data.rows[0];
    return NextResponse.json(
      {
        cid: pin.ipfs_pin_hash,
        username: pin.metadata?.keyvalues?.username || "",
      },
      { headers: rlHeaders }
    );
  } catch {
    return jsonError("Internal server error", 500, rlHeaders);
  }
}
