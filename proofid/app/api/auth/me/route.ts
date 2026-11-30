import { NextResponse } from "next/server";
import { getAuthenticatedSession, jsonError } from "@/lib/server/csrf";
import { checkIsAuthorizedAdmin } from "@/lib/server/chain-admin";
import { getFullUserRoles, isGovernanceWallet } from "@/lib/server/authz";
import { buildRateLimitHeaders, buildRateLimitKey, rateLimit } from "@/utils/rate-limit";

export async function GET(request: Request) {
  const rl = await rateLimit(buildRateLimitKey(request, "auth-me"), "read");
  const rlHeaders = buildRateLimitHeaders(rl);
  if (!rl.success) {
    return jsonError("Too many requests", 429, rlHeaders);
  }

  const session = await getAuthenticatedSession();
  if (!session) {
    return jsonError("Unauthorized: Authentication required", 401, rlHeaders);
  }

  const [adminStatus, isGovernance] = await Promise.all([
    checkIsAuthorizedAdmin(session.walletAddress),
    isGovernanceWallet(session.walletAddress),
  ]);

  let roles = { institutionAdminOf: [] as string[], issuerOf: [] as string[] };
  try {
    roles = getFullUserRoles(session.walletAddress);
  } catch {
    // Local DB may be disabled in strict prod check without DB
  }

  return NextResponse.json(
    {
      authenticated: true,
      walletAddress: session.walletAddress,
      chainId: session.chainId,
      isAdmin: adminStatus.isAdmin,
      isGovernance,
      institutionAdminOf: roles.institutionAdminOf,
      issuerOf: roles.issuerOf,
      reconciledWithContract: adminStatus.reconciledWithContract,
    },
    { headers: rlHeaders }
  );
}
