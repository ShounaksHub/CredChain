import { NextResponse } from "next/server";
import { getAuthenticatedSession, jsonError } from "@/lib/server/csrf";
import { checkIsAuthorizedAdmin } from "@/lib/server/chain-admin";
import { isLocalDbAllowed, listLocalProfiles } from "@/lib/server/store";
import { buildRateLimitHeaders, buildRateLimitKey, rateLimit } from "@/utils/rate-limit";

export async function GET(request: Request) {
  const session = await getAuthenticatedSession();
  if (!session) {
    return jsonError("Unauthorized: Authentication required", 401);
  }

  const rl = await rateLimit(
    buildRateLimitKey(request, "admin-students", session.walletAddress),
    "auth"
  );
  const rlHeaders = buildRateLimitHeaders(rl);
  if (!rl.success) {
    return jsonError("Too many requests", 429, rlHeaders);
  }

  const adminCheck = await checkIsAuthorizedAdmin(session.walletAddress);
  if (!adminCheck.isAdmin) {
    return jsonError("Forbidden: Not an authorized administrator", 403, rlHeaders);
  }

  const pinataJwt = process.env.PINATA_JWT;
  if (!pinataJwt) {
    if (!isLocalDbAllowed()) {
      return jsonError("Storage service not configured for production", 503, rlHeaders);
    }
    const db = listLocalProfiles();
    const students = db.map((x) => ({
      cid: x.cid,
      walletAddress: x.walletAddress,
      username: x.username,
      pinnedAt: x.updatedAt,
    }));
    return NextResponse.json({ students }, { headers: rlHeaders });
  }

  try {
    const res = await fetch(
      "https://api.pinata.cloud/data/pinList?status=pinned&pageLimit=1000",
      {
        headers: { Authorization: `Bearer ${pinataJwt}` },
        cache: "no-store",
      }
    );

    if (!res.ok) {
      return jsonError("Failed to query IPFS pin list", 502, rlHeaders);
    }

    const data = await res.json();
    const rows: any[] = data.rows ?? [];
    const profilePins = rows.filter((row) => row.metadata?.keyvalues?.walletAddress);

    const students = profilePins.map((pin) => {
      const kv = pin.metadata?.keyvalues ?? {};
      return {
        cid: pin.ipfs_pin_hash as string,
        walletAddress: (kv.walletAddress ?? "") as string,
        username: (kv.username ?? "") as string,
        pinnedAt: pin.date_pinned as string,
      };
    });

    return NextResponse.json({ students }, { headers: rlHeaders });
  } catch {
    return jsonError("Internal server error", 500, rlHeaders);
  }
}
