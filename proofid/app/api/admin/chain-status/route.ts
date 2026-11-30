import { NextResponse } from "next/server";
import { proofIdRegistryAbi, PROOFID_REGISTRY_ADDRESS } from "@/lib/contracts/config";
import { getServerRpcClient } from "@/lib/server/chain-admin";
import { jsonError } from "@/lib/server/csrf";
import { buildRateLimitHeaders, buildRateLimitKey, rateLimit } from "@/utils/rate-limit";
import { validateZod, walletAddressSchema } from "@/utils/validation";

export async function GET(request: Request) {
  const rl = await rateLimit(buildRateLimitKey(request, "chain-status"), "read");
  const rlHeaders = buildRateLimitHeaders(rl);
  if (!rl.success) {
    return jsonError("Too many requests", 429, rlHeaders);
  }

  const { searchParams } = new URL(request.url);
  const rawWallet = searchParams.get("wallet");
  if (!rawWallet) {
    return jsonError("Missing wallet address", 400, rlHeaders);
  }

  let wallet: string;
  try {
    wallet = validateZod(walletAddressSchema, rawWallet);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Invalid wallet address";
    return jsonError(msg, 400, rlHeaders);
  }

  if (!/^0x[a-fA-F0-9]{40}$/.test(PROOFID_REGISTRY_ADDRESS)) {
    return NextResponse.json(
      { isVerified: null, unavailable: true, error: "Contract address not configured" },
      { status: 503, headers: rlHeaders }
    );
  }

  try {
    const client = getServerRpcClient();
    const result = await client.readContract({
      address: PROOFID_REGISTRY_ADDRESS,
      abi: proofIdRegistryAbi,
      functionName: "getProfile",
      args: [wallet as `0x${string}`],
    });

    const profileTuple = result as readonly [
      `0x${string}`,
      string,
      string,
      string,
      number,
      `0x${string}`,
      number,
      number,
      boolean,
    ];

    return NextResponse.json(
      {
        isVerified: profileTuple[8],
        walletAddress: profileTuple[0],
        profileHash: profileTuple[5],
      },
      { headers: rlHeaders }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    if (msg.includes("profiledoesnotexist")) {
      return NextResponse.json(
        { isVerified: false, profileMissing: true },
        { headers: rlHeaders }
      );
    }
    return NextResponse.json(
      { isVerified: null, unavailable: true, error: "Blockchain RPC unavailable" },
      { status: 503, headers: rlHeaders }
    );
  }
}
