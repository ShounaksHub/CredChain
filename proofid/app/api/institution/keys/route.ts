import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { jsonError } from "@/lib/server/csrf";
import {
  checkInstitutionAdminAccess,
  isGovernanceWallet,
  requireSessionAndCsrf,
} from "@/lib/server/authz";
import {
  getInstitutionById,
  insertSigningKeyRecord,
  updateSigningKeyStatusRecord,
} from "@/lib/server/db";
import { defaultKeyManager } from "@/lib/credentials/key-manager";
import { canonicalizeJson, idToBytes32 } from "@/lib/credentials/commitment";

const CreateKeySchema = z.object({
  institutionId: z.string().min(2).max(64),
  algorithm: z.enum(["EdDSA", "ES256"]).default("EdDSA"),
  rotateFromKeyId: z.string().optional(),
  txHash: z.string().optional().nullable(),
});

const PatchKeySchema = z.object({
  institutionId: z.string().min(2).max(64),
  keyId: z.string().min(3).max(120),
  markCompromised: z.boolean().default(false),
});

export async function POST(request: Request) {
  const auth = await requireSessionAndCsrf(request, "inst-keys-post", "write");
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = CreateKeySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid payload", 400, auth.rlHeaders);
  }

  const { institutionId, algorithm, rotateFromKeyId, txHash } = parsed.data;
  if (!checkInstitutionAdminAccess(institutionId, auth.session.walletAddress)) {
    return jsonError("Forbidden: Institution administrator role required", 403, auth.rlHeaders);
  }

  const inst = getInstitutionById(institutionId);
  if (!inst || inst.status !== "Active") {
    return jsonError("Institution must be Active to register signing keys", 400, auth.rlHeaders);
  }

  if (rotateFromKeyId) {
    updateSigningKeyStatusRecord({
      institutionId,
      keyId: rotateFromKeyId,
      compromised: false,
      actorWallet: auth.session.walletAddress,
    });
  }

  const keyId = `key_${institutionId}_${randomBytes(6).toString("hex")}`;
  const generated = await defaultKeyManager.generateKey(institutionId, keyId, algorithm);
  const publicJwkJson = canonicalizeJson(generated.publicJwk);
  const publicKeyHash = `0x${createHash("sha256").update(publicJwkJson).digest("hex")}`;
  const keyIdBytes32 = idToBytes32(keyId);

  const saved = insertSigningKeyRecord({
    keyId,
    keyIdBytes32,
    institutionId,
    algorithm,
    publicJwkJson,
    privateJwkJson: generated.privateJwkRef,
    publicKeyHash,
    actorWallet: auth.session.walletAddress,
    txHash: txHash ?? null,
  });

  // Never return private_jwk_json to the client
  return NextResponse.json(
    {
      signingKey: {
        key_id: saved.key_id,
        key_id_bytes32: saved.key_id_bytes32,
        institution_id: saved.institution_id,
        algorithm: saved.algorithm,
        public_jwk_json: saved.public_jwk_json,
        public_key_hash: saved.public_key_hash,
        active: saved.active,
        compromised: saved.compromised,
        authorized_at: saved.authorized_at,
      },
    },
    { status: 201, headers: auth.rlHeaders }
  );
}

export async function PATCH(request: Request) {
  const auth = await requireSessionAndCsrf(request, "inst-keys-patch", "write");
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = PatchKeySchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid payload", 400, auth.rlHeaders);
  }

  const isInstAdmin = checkInstitutionAdminAccess(
    parsed.data.institutionId,
    auth.session.walletAddress
  );
  const isGov = await isGovernanceWallet(auth.session.walletAddress);
  if (!isInstAdmin && !isGov) {
    return jsonError("Forbidden: Institution admin or governance required", 403, auth.rlHeaders);
  }

  const updated = updateSigningKeyStatusRecord({
    institutionId: parsed.data.institutionId,
    keyId: parsed.data.keyId,
    compromised: parsed.data.markCompromised,
    actorWallet: auth.session.walletAddress,
  });

  if (!updated) {
    return jsonError("Signing key not found for this institution", 404, auth.rlHeaders);
  }

  return NextResponse.json(
    {
      signingKey: {
        key_id: updated.key_id,
        institution_id: updated.institution_id,
        active: updated.active,
        compromised: updated.compromised,
        revoked_at: updated.revoked_at,
        compromised_at: updated.compromised_at,
      },
    },
    { headers: auth.rlHeaders }
  );
}
