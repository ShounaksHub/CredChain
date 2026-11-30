import { NextResponse } from "next/server";
import { getAuthenticatedSession, jsonError, verifyCsrfOrigin } from "./csrf";
import { checkIsAuthorizedAdmin } from "./chain-admin";
import { readGovernanceAddress } from "./chain-phase2";
import {
  getInstitutionById,
  getWalletInstitutionalRoles,
  isWalletAuthorizedIssuer,
  isWalletInstitutionAdmin,
} from "./db";
import { buildRateLimitHeaders, buildRateLimitKey, rateLimit } from "@/utils/rate-limit";
import type { StoredSession } from "./store";

export async function requireSessionAndCsrf(
  request: Request,
  namespace: string,
  tier: "read" | "write" | "auth" = "write"
): Promise<
  | { ok: true; session: StoredSession; rlHeaders: Record<string, string> }
  | { ok: false; response: NextResponse }
> {
  const rl = await rateLimit(buildRateLimitKey(request, namespace), tier);
  const rlHeaders = buildRateLimitHeaders(rl);
  if (!rl.success) {
    return { ok: false, response: jsonError("Too many requests", 429, rlHeaders) };
  }

  const method = request.method.toUpperCase();
  if (method !== "GET" && method !== "HEAD" && !verifyCsrfOrigin(request)) {
    return { ok: false, response: jsonError("Forbidden: Invalid request origin", 403, rlHeaders) };
  }

  const session = await getAuthenticatedSession();
  if (!session) {
    return {
      ok: false,
      response: jsonError("Unauthorized: SIWE authentication required", 401, rlHeaders),
    };
  }

  return { ok: true, session, rlHeaders };
}

export async function isGovernanceWallet(walletAddress: string): Promise<boolean> {
  const w = walletAddress.toLowerCase();
  const onChainGov = await readGovernanceAddress();
  if (onChainGov) {
    return w === onChainGov;
  }
  const envGov = process.env.GOVERNANCE_WALLET?.toLowerCase();
  if (envGov) return w === envGov;
  const legacyAdmin = await checkIsAuthorizedAdmin(walletAddress);
  return legacyAdmin.isAdmin;
}

export function checkInstitutionAdminAccess(institutionId: string, walletAddress: string): boolean {
  return isWalletInstitutionAdmin(institutionId, walletAddress);
}

export function checkInstitutionIssuerAccess(
  institutionId: string,
  walletAddress: string
): { allowed: boolean; reason?: string } {
  const inst = getInstitutionById(institutionId);
  if (!inst) return { allowed: false, reason: "Institution not found" };
  if (inst.status !== "Active") {
    return { allowed: false, reason: `Institution is ${inst.status}, not Active` };
  }
  if (!isWalletAuthorizedIssuer(institutionId, walletAddress)) {
    return { allowed: false, reason: "Wallet is not an authorized issuer for this institution" };
  }
  return { allowed: true };
}

export function getFullUserRoles(walletAddress: string) {
  return getWalletInstitutionalRoles(walletAddress);
}
