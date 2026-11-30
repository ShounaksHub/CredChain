import { NextResponse } from "next/server";
import { jsonError } from "@/lib/server/csrf";
import { getLocalProfileByCid, isLocalDbAllowed } from "@/lib/server/store";
import { buildRateLimitHeaders, buildRateLimitKey, rateLimit } from "@/utils/rate-limit";
import { cidSchema, validateZod } from "@/utils/validation";

export async function GET(request: Request) {
  const rl = await rateLimit(buildRateLimitKey(request, "ipfs-cat"), "read");
  const rlHeaders = buildRateLimitHeaders(rl);
  if (!rl.success) {
    return jsonError("Too many requests", 429, rlHeaders);
  }

  const { searchParams } = new URL(request.url);
  const rawCid = searchParams.get("cid");
  if (!rawCid) {
    return jsonError("Missing cid parameter", 400, rlHeaders);
  }

  let cid: string;
  try {
    cid = validateZod(cidSchema, rawCid);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Invalid CID";
    return jsonError(msg, 400, rlHeaders);
  }

  if (cid.startsWith("QmLocalCredChain") || cid.startsWith("QmMockIPFSGatewayHash")) {
    if (!isLocalDbAllowed()) {
      return jsonError("Local storage disabled in production", 503, rlHeaders);
    }
    const match = getLocalProfileByCid(cid);
    if (!match) {
      return jsonError("Profile not found", 404, rlHeaders);
    }
    return NextResponse.json(match.profile, { headers: rlHeaders });
  }

  const gateways = [
    `https://gateway.pinata.cloud/ipfs/${cid}`,
    `https://ipfs.io/ipfs/${cid}`,
    `https://cloudflare-ipfs.com/ipfs/${cid}`,
  ];

  for (const url of gateways) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (res.ok) {
        const data = await res.json();
        return NextResponse.json(data, { headers: rlHeaders });
      }
    } catch {
      // try next gateway
    }
  }

  return jsonError("Failed to fetch profile content from IPFS gateways", 502, rlHeaders);
}
