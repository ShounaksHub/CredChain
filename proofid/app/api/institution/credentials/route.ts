import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { isAddress } from "viem";
import { z } from "zod";
import { jsonError } from "@/lib/server/csrf";
import {
  checkInstitutionAdminAccess,
  checkInstitutionIssuerAccess,
  requireSessionAndCsrf,
} from "@/lib/server/authz";
import {
  getActiveSigningKeyForInstitution,
  getCredentialById,
  getInstitutionById,
  saveIssuedCredentialAtomic,
  updateCredentialStatusDb,
  updateIssuanceRequestStatus,
} from "@/lib/server/db";
import {
  computeOnChainCommitment,
  computeVcPayloadHash,
  generateSaltBytes32,
  idToBytes32,
} from "@/lib/credentials/commitment";
import { defaultKeyManager } from "@/lib/credentials/key-manager";
import {
  CREDENTIAL_REGISTRY_ADDRESS,
  PHASE2_CHAIN_ID,
} from "@/lib/contracts/phase2-config";
import type { W3CAcademicCredential } from "@/lib/credentials/schema";

const IssueCredentialSchema = z.object({
  institutionId: z.string().min(2).max(64),
  holderWallet: z.string().refine((v) => isAddress(v), "Invalid student wallet address"),
  recipientName: z.string().min(2).max(160),
  degreeTitle: z.string().min(2).max(160),
  program: z.string().min(2).max(160),
  major: z.string().max(160).optional().nullable(),
  graduationYear: z.number().int().min(1950).max(2100),
  honors: z.string().max(120).optional().nullable(),
  expiresAt: z.number().int().positive().optional().nullable(),
  replaceCredentialId: z.string().optional().nullable(),
  requestId: z.string().optional().nullable(),
  txHash: z.string().optional().nullable(),
});

const PatchCredentialSchema = z.object({
  institutionId: z.string().min(2).max(64),
  credentialId: z.string().min(3).max(120),
  action: z.enum(["revoke", "suspend", "reinstate"]),
  reason: z.string().max(300).optional(),
  txHash: z.string().optional().nullable(),
});

export async function POST(request: Request) {
  const auth = await requireSessionAndCsrf(request, "inst-creds-post", "write");
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = IssueCredentialSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid payload", 400, auth.rlHeaders);
  }

  const data = parsed.data;
  const issuerAccess = checkInstitutionIssuerAccess(
    data.institutionId,
    auth.session.walletAddress
  );
  if (!issuerAccess.allowed) {
    return jsonError(`Forbidden: ${issuerAccess.reason}`, 403, auth.rlHeaders);
  }

  const institution = getInstitutionById(data.institutionId);
  if (!institution) {
    return jsonError("Institution not found", 404, auth.rlHeaders);
  }

  const signingKey = getActiveSigningKeyForInstitution(data.institutionId);
  if (!signingKey) {
    return jsonError(
      "No active uncompromised signing key registered for this institution",
      400,
      auth.rlHeaders
    );
  }

  if (data.replaceCredentialId) {
    const oldCred = getCredentialById(data.replaceCredentialId);
    if (!oldCred || oldCred.institution_id !== data.institutionId) {
      return jsonError("Target credential for replacement not found in this institution", 404, auth.rlHeaders);
    }
    if (oldCred.status === "Revoked" || oldCred.status === "Superseded") {
      return jsonError(`Cannot replace credential with status '${oldCred.status}'`, 400, auth.rlHeaders);
    }
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (data.expiresAt && data.expiresAt <= nowSec) {
    return jsonError("Expiration timestamp must be in the future", 400, auth.rlHeaders);
  }

  const credentialId = `urn:uuid:${randomUUID()}`;
  const credentialIdBytes32 = idToBytes32(credentialId);
  const institutionIdBytes32 = institution.institution_id_bytes32 as `0x${string}`;
  const commitmentSalt = generateSaltBytes32();

  const vcCore: W3CAcademicCredential = {
    "@context": ["https://www.w3.org/ns/credentials/v2"],
    id: credentialId,
    type: ["VerifiableCredential", "AcademicCredential"],
    issuer: {
      id: institution.did,
      name: institution.name,
    },
    validFrom: new Date(nowSec * 1000).toISOString(),
    validUntil: data.expiresAt ? new Date(data.expiresAt * 1000).toISOString() : undefined,
    credentialSubject: {
      id: `did:pkh:eip155:${PHASE2_CHAIN_ID}:${data.holderWallet.toLowerCase()}`,
      holderWallet: data.holderWallet.toLowerCase(),
      recipientName: data.recipientName,
      degreeTitle: data.degreeTitle,
      program: data.program,
      major: data.major ?? undefined,
      graduationYear: data.graduationYear,
      honors: data.honors ?? undefined,
    },
  };

  const payloadHash = computeVcPayloadHash(vcCore);
  const commitment = computeOnChainCommitment({
    credentialIdBytes32,
    institutionIdBytes32,
    payloadHash,
    commitmentSalt,
  });

  vcCore.evidence = [
    {
      type: "BlockchainAnchorCommitment",
      credentialId: credentialIdBytes32,
      institutionId: institutionIdBytes32,
      keyId: signingKey.key_id_bytes32,
      commitmentSalt,
      commitment,
      payloadHash,
      chainId: PHASE2_CHAIN_ID,
      contractAddress: CREDENTIAL_REGISTRY_ADDRESS,
    },
  ];

  const envelope = await defaultKeyManager.signCredential({
    institutionId: data.institutionId,
    keyId: signingKey.key_id,
    algorithm: signingKey.algorithm,
    privateJwkSerialized: signingKey.private_jwk_json,
    vc: vcCore,
  });

  const saved = saveIssuedCredentialAtomic({
    id: credentialId,
    credentialIdBytes32,
    institutionId: data.institutionId,
    issuerWallet: auth.session.walletAddress,
    holderWallet: data.holderWallet,
    recipientName: data.recipientName,
    degreeTitle: data.degreeTitle,
    program: data.program,
    major: data.major ?? null,
    graduationYear: data.graduationYear,
    honors: data.honors ?? null,
    keyId: signingKey.key_id,
    commitment,
    commitmentSalt,
    payloadHash,
    vcJwt: envelope.jwt,
    vcJson: JSON.stringify(envelope),
    reconciliationState: data.txHash ? "anchored" : "signed",
    replacedFrom: data.replaceCredentialId ?? null,
    issuedAt: nowSec,
    anchoredAt: data.txHash ? nowSec : null,
    expiresAt: data.expiresAt ?? null,
    txHash: data.txHash ?? null,
  });

  if (data.requestId) {
    updateIssuanceRequestStatus({
      id: data.requestId,
      institutionId: data.institutionId,
      status: "Approved",
      reviewedBy: auth.session.walletAddress,
      credentialId: saved.id,
    });
  }

  return NextResponse.json(
    {
      credential: { ...saved, commitment_salt: undefined },
      envelope,
      anchorParams: {
        credentialIdBytes32,
        institutionIdBytes32,
        commitment,
        keyIdBytes32: signingKey.key_id_bytes32,
        issuedAt: nowSec,
        expiresAt: data.expiresAt ?? 0,
      },
    },
    { status: 201, headers: auth.rlHeaders }
  );
}

export async function PATCH(request: Request) {
  const auth = await requireSessionAndCsrf(request, "inst-creds-patch", "write");
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => null);
  const parsed = PatchCredentialSchema.safeParse(body);
  if (!parsed.success) {
    return jsonError(parsed.error.issues[0]?.message ?? "Invalid payload", 400, auth.rlHeaders);
  }

  const { institutionId, credentialId, action, reason, txHash } = parsed.data;
  const isAdmin = checkInstitutionAdminAccess(institutionId, auth.session.walletAddress);
  const issuerAccess = checkInstitutionIssuerAccess(institutionId, auth.session.walletAddress);
  if (!isAdmin && !issuerAccess.allowed) {
    return jsonError("Forbidden: Institution admin or authorized issuer required", 403, auth.rlHeaders);
  }

  const existing = getCredentialById(credentialId);
  if (!existing || existing.institution_id !== institutionId) {
    return jsonError("Credential not found in this institution", 404, auth.rlHeaders);
  }
  if (existing.status === "Revoked" || existing.status === "Superseded") {
    return jsonError(`Cannot modify credential in '${existing.status}' state`, 400, auth.rlHeaders);
  }

  const nextStatus =
    action === "revoke" ? "Revoked" : action === "suspend" ? "Suspended" : "Active";
  if (action === "reinstate" && existing.status !== "Suspended") {
    return jsonError("Only Suspended credentials can be reinstated", 400, auth.rlHeaders);
  }

  const updated = updateCredentialStatusDb({
    id: credentialId,
    institutionId,
    status: nextStatus,
    actorWallet: auth.session.walletAddress,
    txHash: txHash ?? null,
    reason,
  });

  return NextResponse.json(
    { credential: updated ? { ...updated, commitment_salt: undefined } : null },
    { headers: auth.rlHeaders }
  );
}
