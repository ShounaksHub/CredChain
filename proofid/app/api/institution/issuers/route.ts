import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { z } from "zod";
import { jsonError } from "@/lib/server/csrf";
import { checkInstitutionAdminAccess, requireSessionAndCsrf } from "@/lib/server/authz";
import {
  authorizeIssuerRecord,
  getInstitutionById,
  revokeIssuerRecord,
} from "@/lib/server/db";

const AuthorizeIssuerSchema = z.object({
  institutionId: z.string().min(2).max(64),
  walletAddress: z.string().refine((v) => isAddress(v), "Invalid issuer wallet address"),
  displayName: z.string().min(2).max(120),
  title: z.string().min(2).max(120),
  txHash: z.string().optional().nullable(),
});

const RevokeIssuerSchema = z.object({
  institutionId: z.string().min(2).max(64),
  walletAddress: z.string().refine((v) => isAddress(v), "Invalid issuer wallet address"),
});

export async function POST(request: Request) {
  const auth = await requireSessionAndCsrf(request, "inst-issuers-post", "write");
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = AuthorizeIssuerSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid payload", 400, auth.rlHeaders);
  }

  const { institutionId } = parsed.data;
  if (!checkInstitutionAdminAccess(institutionId, auth.session.walletAddress)) {
    return jsonError("Forbidden: Institution administrator role required", 403, auth.rlHeaders);
  }

  const inst = getInstitutionById(institutionId);
  if (!inst || inst.status !== "Active") {
    return jsonError("Institution must be Active to authorize issuers", 400, auth.rlHeaders);
  }

  const issuer = authorizeIssuerRecord({
    institutionId,
    walletAddress: parsed.data.walletAddress,
    displayName: parsed.data.displayName,
    title: parsed.data.title,
    actorWallet: auth.session.walletAddress,
    txHash: parsed.data.txHash ?? null,
  });

  return NextResponse.json({ issuer }, { status: 201, headers: auth.rlHeaders });
}

export async function DELETE(request: Request) {
  const auth = await requireSessionAndCsrf(request, "inst-issuers-del", "write");
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = RevokeIssuerSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid payload", 400, auth.rlHeaders);
  }

  if (!checkInstitutionAdminAccess(parsed.data.institutionId, auth.session.walletAddress)) {
    return jsonError("Forbidden: Institution administrator role required", 403, auth.rlHeaders);
  }

  const revoked = revokeIssuerRecord(
    parsed.data.institutionId,
    parsed.data.walletAddress,
    auth.session.walletAddress
  );
  if (!revoked) {
    return jsonError("Active issuer not found", 404, auth.rlHeaders);
  }

  return NextResponse.json({ revoked: true }, { headers: auth.rlHeaders });
}
