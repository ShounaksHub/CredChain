import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError } from "@/lib/server/csrf";
import { requireSessionAndCsrf } from "@/lib/server/authz";
import { createCredentialShare, revokeShareToken } from "@/lib/server/db";

const CreateShareSchema = z.object({
  credentialId: z.string().min(3),
  label: z.string().max(120).optional().nullable(),
  expiresInSeconds: z.number().int().positive().max(31536000).optional().nullable(),
});

const RevokeShareSchema = z.object({
  shareToken: z.string().min(6),
});

export async function POST(request: Request) {
  const auth = await requireSessionAndCsrf(request, "cred-share-post", "write");
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = CreateShareSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid payload", 400, auth.rlHeaders);
  }

  const share = createCredentialShare({
    credentialId: parsed.data.credentialId,
    holderWallet: auth.session.walletAddress,
    label: parsed.data.label ?? null,
    expiresInSeconds: parsed.data.expiresInSeconds ?? null,
  });
  if (!share) {
    return jsonError("Credential not found or not owned by caller", 404, auth.rlHeaders);
  }

  return NextResponse.json({ share }, { status: 201, headers: auth.rlHeaders });
}

export async function DELETE(request: Request) {
  const auth = await requireSessionAndCsrf(request, "cred-share-del", "write");
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = RevokeShareSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid payload", 400, auth.rlHeaders);
  }

  const ok = revokeShareToken(parsed.data.shareToken, auth.session.walletAddress);
  if (!ok) {
    return jsonError("Active share token not found for caller", 404, auth.rlHeaders);
  }

  return NextResponse.json({ revoked: true }, { headers: auth.rlHeaders });
}
