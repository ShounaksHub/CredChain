import { NextResponse } from "next/server";
import type { JWK } from "jose";
import { isAddress } from "viem";
import { jsonError } from "@/lib/server/csrf";
import {
  getCredentialByBytes32,
  getCredentialById,
  getInstitutionById,
  getShareByToken,
  getSigningKeyById,
  type CredentialDbRecord,
} from "@/lib/server/db";
import {
  isServerPhase2ChainConfigured,
  readCredentialOnChainState,
} from "@/lib/server/chain-phase2";
import { verifyCredential, type VerifierOnChainState } from "@/lib/credentials/verifier";
import { buildRateLimitHeaders, buildRateLimitKey, rateLimit } from "@/utils/rate-limit";

async function resolveSigningKeyForVerifier(keyId: string) {
  const rec = getSigningKeyById(keyId);
  if (!rec) return null;
  return {
    keyId: rec.key_id,
    publicJwk: JSON.parse(rec.public_jwk_json) as JWK,
    active: rec.active === 1,
    compromised: rec.compromised === 1,
    authorizedAt: rec.authorized_at,
    revokedAt: rec.revoked_at,
  };
}

function buildDbFallbackOnChainState(cred: CredentialDbRecord): VerifierOnChainState {
  const inst = getInstitutionById(cred.institution_id);
  const key = getSigningKeyById(cred.key_id);
  const anchorTs = cred.anchored_at ?? cred.issued_at;
  const keyValidAtAnchor = Boolean(
    key &&
      key.compromised === 0 &&
      anchorTs >= key.authorized_at &&
      (key.revoked_at === null || anchorTs <= key.revoked_at)
  );
  return {
    anchored: true,
    commitment: cred.commitment as `0x${string}`,
    institutionActive: inst?.status === "Active",
    keyValidAtAnchor,
    anchoredAt: anchorTs,
    expiresAt: cred.expires_at ?? 0,
    status: cred.status,
    supersededBy: cred.superseded_by ?? undefined,
    replacedFrom: cred.replaced_from ?? undefined,
    txHash: cred.tx_hash ?? undefined,
  };
}

async function runFullVerification(input: string, knownDbCred?: CredentialDbRecord | null) {
  return verifyCredential({
    input,
    resolveKey: resolveSigningKeyForVerifier,
    resolveOnChain: async (vc, keyId) => {
      if (isServerPhase2ChainConfigured()) {
        const live = await readCredentialOnChainState(vc, keyId);
        if (live.anchored || live.unavailable) {
          return live;
        }
      }
      const dbCred =
        knownDbCred ??
        getCredentialById(vc.id) ??
        (vc.evidence?.[0]?.credentialId
          ? getCredentialByBytes32(vc.evidence[0].credentialId)
          : null);
      if (!dbCred) {
        return { anchored: false };
      }
      return buildDbFallbackOnChainState(dbCred);
    },
  });
}

export async function GET(request: Request) {
  const rl = await rateLimit(buildRateLimitKey(request, "public-verify-get"), "read");
  const rlHeaders = buildRateLimitHeaders(rl);
  if (!rl.success) {
    return jsonError("Too many requests", 429, rlHeaders);
  }

  const url = new URL(request.url);
  const shareToken = url.searchParams.get("share")?.trim();
  const credentialId = url.searchParams.get("credentialId")?.trim();
  const legacyWallet = url.searchParams.get("legacyWallet")?.trim();

  if (legacyWallet) {
    if (!isAddress(legacyWallet)) {
      return jsonError("Invalid wallet address", 400, rlHeaders);
    }
    return NextResponse.json(
      {
        valid: false,
        outcome: "LEGACY_UNVERIFIED_OR_SELF_REPORTED",
        message:
          "Legacy v1 ProofIDRegistry entries represent self-reported student profiles only and are NOT institution-issued academic credentials.",
        checks: {
          signatureValid: false,
          algorithmAllowed: false,
          commitmentMatches: null,
          issuerActive: null,
          keyValidAtAnchor: null,
          notExpired: false,
          onChainStatus: "NotAnchored",
        },
        metadata: { isLegacyProfile: true },
      },
      { headers: rlHeaders }
    );
  }

  if (shareToken) {
    const share = getShareByToken(shareToken);
    if (!share) {
      return jsonError("Share link not found", 404, rlHeaders);
    }
    const now = Math.floor(Date.now() / 1000);
    if (share.revoked_at !== null) {
      return NextResponse.json(
        {
          valid: false,
          outcome: "REVOKED",
          message: "This share link was revoked by the student holder",
          checks: {
            signatureValid: false,
            algorithmAllowed: false,
            commitmentMatches: null,
            issuerActive: null,
            keyValidAtAnchor: null,
            notExpired: false,
            onChainStatus: "NotAnchored",
          },
        },
        { headers: rlHeaders }
      );
    }
    if (share.expires_at !== null && now > share.expires_at) {
      return NextResponse.json(
        {
          valid: false,
          outcome: "EXPIRED",
          message: "This share link has expired",
          checks: {
            signatureValid: false,
            algorithmAllowed: false,
            commitmentMatches: null,
            issuerActive: null,
            keyValidAtAnchor: null,
            notExpired: false,
            onChainStatus: "NotAnchored",
          },
        },
        { headers: rlHeaders }
      );
    }

    const cred = getCredentialById(share.credential_id);
    if (!cred) {
      return jsonError("Referenced credential not found", 404, rlHeaders);
    }
    const result = await runFullVerification(cred.vc_jwt, cred);
    return NextResponse.json(result, { headers: rlHeaders });
  }

  if (credentialId) {
    const cred =
      getCredentialById(credentialId) ?? getCredentialByBytes32(credentialId);
    if (!cred) {
      return jsonError("Credential not found", 404, rlHeaders);
    }
    if (cred.student_visible === 0) {
      return jsonError("Credential visibility is restricted by the student holder", 403, rlHeaders);
    }
    const result = await runFullVerification(cred.vc_jwt, cred);
    return NextResponse.json(result, { headers: rlHeaders });
  }

  return jsonError("Provide ?share=, ?credentialId=, or POST a signed credential", 400, rlHeaders);
}

export async function POST(request: Request) {
  const rl = await rateLimit(buildRateLimitKey(request, "public-verify-post"), "read");
  const rlHeaders = buildRateLimitHeaders(rl);
  if (!rl.success) {
    return jsonError("Too many requests", 429, rlHeaders);
  }

  const body = await request.json().catch(() => null);
  const rawCredential =
    typeof body?.credential === "string"
      ? body.credential
      : body?.credential
      ? JSON.stringify(body.credential)
      : null;

  if (!rawCredential) {
    return jsonError("Missing 'credential' JWT or JSON envelope", 400, rlHeaders);
  }

  const result = await runFullVerification(rawCredential, null);
  return NextResponse.json(result, { headers: rlHeaders });
}
