import type { JWK } from "jose";
import {
  computeOnChainCommitment,
  computeVcPayloadHash,
  idToBytes32,
} from "./commitment";
import type {
  PortableVcEnvelope,
  VerificationResult,
  W3CAcademicCredential,
} from "./schema";
import {
  ALLOWED_VC_ALGORITHMS,
  extractJwtFromInput,
  inspectVcJwtHeader,
  verifyVcJwtSignature,
} from "./vc-jose";

export interface VerifierKeyRecord {
  keyId: string;
  publicJwk: JWK;
  active: boolean;
  compromised: boolean;
  authorizedAt: number; // unix seconds
  revokedAt: number | null;
}

export interface VerifierOnChainState {
  anchored: boolean;
  unavailable?: boolean;
  commitment?: `0x${string}`;
  institutionActive?: boolean;
  keyValidAtAnchor?: boolean;
  anchoredAt?: number;
  expiresAt?: number;
  status?: "Active" | "Suspended" | "Revoked" | "Superseded";
  supersededBy?: string;
  replacedFrom?: string;
  txHash?: string;
}

/**
 * Standalone, wallet-free credential verification utility.
 * Supports both offline cryptographic verification (using an institution's public JWK)
 * and full online verification (commitment + on-chain status + issuer/key validity).
 */
export async function verifyCredential(params: {
  input: string | PortableVcEnvelope;
  resolveKey: (keyId: string, issuerDid?: string) => Promise<VerifierKeyRecord | null>;
  resolveOnChain?: (
    vc: W3CAcademicCredential,
    keyId: string
  ) => Promise<VerifierOnChainState>;
  nowSec?: number;
}): Promise<VerificationResult> {
  const nowSec = params.nowSec ?? Math.floor(Date.now() / 1000);

  let jwt: string;
  try {
    jwt = extractJwtFromInput(params.input);
  } catch (err) {
    return {
      valid: false,
      outcome: "INVALID_SIGNATURE",
      message: err instanceof Error ? err.message : "Malformed credential input",
      checks: {
        signatureValid: false,
        algorithmAllowed: false,
        commitmentMatches: null,
        issuerActive: null,
        keyValidAtAnchor: null,
        notExpired: false,
        onChainStatus: "NotAnchored",
      },
    };
  }

  let header: { alg?: string; kid?: string };
  try {
    header = inspectVcJwtHeader(jwt);
  } catch {
    return {
      valid: false,
      outcome: "INVALID_SIGNATURE",
      message: "Invalid JWS protected header",
      checks: {
        signatureValid: false,
        algorithmAllowed: false,
        commitmentMatches: null,
        issuerActive: null,
        keyValidAtAnchor: null,
        notExpired: false,
        onChainStatus: "NotAnchored",
      },
    };
  }

  const algAllowed = Boolean(
    header.alg && (ALLOWED_VC_ALGORITHMS as readonly string[]).includes(header.alg)
  );
  if (!algAllowed || !header.kid) {
    return {
      valid: false,
      outcome: "INVALID_SIGNATURE",
      message: !algAllowed
        ? `Unsupported or disallowed JWS algorithm '${String(header.alg)}'`
        : "Missing key identifier (kid) in credential header",
      checks: {
        signatureValid: false,
        algorithmAllowed: algAllowed,
        commitmentMatches: null,
        issuerActive: null,
        keyValidAtAnchor: null,
        notExpired: false,
        onChainStatus: "NotAnchored",
      },
    };
  }

  const keyRec = await params.resolveKey(header.kid);
  if (!keyRec) {
    return {
      valid: false,
      outcome: "UNTRUSTED_OR_SUSPENDED_ISSUER",
      message: `Signing key '${header.kid}' is not registered to a trusted institution`,
      checks: {
        signatureValid: false,
        algorithmAllowed: true,
        commitmentMatches: null,
        issuerActive: false,
        keyValidAtAnchor: false,
        notExpired: false,
        onChainStatus: "NotAnchored",
      },
    };
  }

  let vc: W3CAcademicCredential;
  try {
    const verified = await verifyVcJwtSignature({
      jwt,
      publicJwk: keyRec.publicJwk,
      currentTimestampSec: nowSec,
    });
    vc = verified.vc;
  } catch (err) {
    const code = (err as { code?: string })?.code;
    if (code === "ERR_JWT_EXPIRED") {
      return {
        valid: false,
        outcome: "EXPIRED",
        message: "Credential has passed its expiration date (exp)",
        checks: {
          signatureValid: true,
          algorithmAllowed: true,
          commitmentMatches: null,
          issuerActive: null,
          keyValidAtAnchor: keyRec.active && !keyRec.compromised,
          notExpired: false,
          onChainStatus: "NotAnchored",
        },
      };
    }
    const msg = err instanceof Error ? err.message : "Cryptographic signature verification failed";
    return {
      valid: false,
      outcome: "INVALID_SIGNATURE",
      message: msg,
      checks: {
        signatureValid: false,
        algorithmAllowed: true,
        commitmentMatches: null,
        issuerActive: null,
        keyValidAtAnchor: null,
        notExpired: false,
        onChainStatus: "NotAnchored",
      },
    };
  }

  const validUntilSec = vc.validUntil
    ? Math.floor(new Date(vc.validUntil).getTime() / 1000)
    : null;
  const notExpiredByVc = validUntilSec === null || nowSec <= validUntilSec;

  // Check key compromise immediately
  if (keyRec.compromised) {
    return {
      valid: false,
      outcome: "KEY_COMPROMISED_OR_REVOKED",
      message: "The institutional signing key used for this credential has been marked compromised",
      checks: {
        signatureValid: true,
        algorithmAllowed: true,
        commitmentMatches: null,
        issuerActive: null,
        keyValidAtAnchor: false,
        notExpired: notExpiredByVc,
        onChainStatus: "NotAnchored",
      },
      credential: vc,
    };
  }

  if (!params.resolveOnChain) {
    if (!notExpiredByVc) {
      return {
        valid: false,
        outcome: "EXPIRED",
        message: "Credential has passed its expiration date (validUntil)",
        checks: {
          signatureValid: true,
          algorithmAllowed: true,
          commitmentMatches: null,
          issuerActive: null,
          keyValidAtAnchor: keyRec.active,
          notExpired: false,
          onChainStatus: "NotAnchored",
        },
        credential: vc,
      };
    }
    if (!keyRec.active) {
      return {
        valid: false,
        outcome: "KEY_COMPROMISED_OR_REVOKED",
        message: "Offline check cannot confirm anchor timestamp because signing key is revoked",
        checks: {
          signatureValid: true,
          algorithmAllowed: true,
          commitmentMatches: null,
          issuerActive: null,
          keyValidAtAnchor: false,
          notExpired: true,
          onChainStatus: "NotAnchored",
        },
        credential: vc,
      };
    }
    return {
      valid: true,
      outcome: "VALID",
      message: "Offline JWS signature valid against active institutional public key",
      checks: {
        signatureValid: true,
        algorithmAllowed: true,
        commitmentMatches: null,
        issuerActive: true,
        keyValidAtAnchor: true,
        notExpired: true,
        onChainStatus: "NotAnchored",
      },
      credential: vc,
    };
  }

  const chain = await params.resolveOnChain(vc, header.kid);
  if (chain.unavailable) {
    return {
      valid: false,
      outcome: "UNTRUSTED_OR_SUSPENDED_ISSUER",
      message: "Blockchain trust registry is currently unavailable for status verification",
      checks: {
        signatureValid: true,
        algorithmAllowed: true,
        commitmentMatches: null,
        issuerActive: null,
        keyValidAtAnchor: null,
        notExpired: notExpiredByVc,
        onChainStatus: "Unavailable",
      },
      credential: vc,
    };
  }

  if (!chain.anchored || !chain.commitment) {
    return {
      valid: false,
      outcome: "LEGACY_UNVERIFIED_OR_SELF_REPORTED",
      message: "Credential is not anchored in the on-chain CredentialRegistry",
      checks: {
        signatureValid: true,
        algorithmAllowed: true,
        commitmentMatches: false,
        issuerActive: chain.institutionActive ?? null,
        keyValidAtAnchor: false,
        notExpired: notExpiredByVc,
        onChainStatus: "NotAnchored",
      },
      credential: vc,
    };
  }

  const evidence = vc.evidence?.[0];
  let commitmentMatches = false;
  if (evidence) {
    const recomputedPayloadHash = computeVcPayloadHash(vc);
    const recomputedCommitment = computeOnChainCommitment({
      credentialIdBytes32: idToBytes32(evidence.credentialId),
      institutionIdBytes32: idToBytes32(evidence.institutionId),
      payloadHash: recomputedPayloadHash,
      commitmentSalt: evidence.commitmentSalt as `0x${string}`,
    });
    commitmentMatches =
      recomputedCommitment.toLowerCase() === chain.commitment.toLowerCase();
  }

  if (!commitmentMatches) {
    return {
      valid: false,
      outcome: "TAMPERED_PAYLOAD",
      message: "Credential payload does not match the on-chain cryptographic commitment",
      checks: {
        signatureValid: true,
        algorithmAllowed: true,
        commitmentMatches: false,
        issuerActive: chain.institutionActive ?? null,
        keyValidAtAnchor: chain.keyValidAtAnchor ?? null,
        notExpired: notExpiredByVc,
        onChainStatus: chain.status ?? "Active",
      },
      credential: vc,
      metadata: {
        anchoredAt: chain.anchoredAt,
        expiresAt: chain.expiresAt,
        txHash: chain.txHash,
      },
    };
  }

  const keyValidAtAnchor =
    chain.keyValidAtAnchor ??
    (!keyRec.compromised &&
      (chain.anchoredAt ?? nowSec) >= keyRec.authorizedAt &&
      (keyRec.revokedAt === null || (chain.anchoredAt ?? nowSec) <= keyRec.revokedAt));

  if (!keyValidAtAnchor) {
    return {
      valid: false,
      outcome: "KEY_COMPROMISED_OR_REVOKED",
      message: "Credential was anchored after its signing key was revoked or compromised",
      checks: {
        signatureValid: true,
        algorithmAllowed: true,
        commitmentMatches: true,
        issuerActive: chain.institutionActive ?? null,
        keyValidAtAnchor: false,
        notExpired: notExpiredByVc,
        onChainStatus: chain.status ?? "Active",
      },
      credential: vc,
      metadata: {
        anchoredAt: chain.anchoredAt,
        expiresAt: chain.expiresAt,
        txHash: chain.txHash,
      },
    };
  }

  if (chain.institutionActive === false) {
    return {
      valid: false,
      outcome: "UNTRUSTED_OR_SUSPENDED_ISSUER",
      message: "Issuing institution is currently suspended or deactivated",
      checks: {
        signatureValid: true,
        algorithmAllowed: true,
        commitmentMatches: true,
        issuerActive: false,
        keyValidAtAnchor: true,
        notExpired: notExpiredByVc,
        onChainStatus: chain.status ?? "Active",
      },
      credential: vc,
      metadata: {
        anchoredAt: chain.anchoredAt,
        expiresAt: chain.expiresAt,
        txHash: chain.txHash,
      },
    };
  }

  if (chain.status === "Revoked") {
    return {
      valid: false,
      outcome: "REVOKED",
      message: "This credential has been permanently revoked by the issuing institution",
      checks: {
        signatureValid: true,
        algorithmAllowed: true,
        commitmentMatches: true,
        issuerActive: true,
        keyValidAtAnchor: true,
        notExpired: notExpiredByVc,
        onChainStatus: "Revoked",
      },
      credential: vc,
      metadata: {
        anchoredAt: chain.anchoredAt,
        expiresAt: chain.expiresAt,
        txHash: chain.txHash,
      },
    };
  }

  if (chain.status === "Superseded") {
    return {
      valid: false,
      outcome: "SUPERSEDED",
      message: "This credential has been superseded by a replacement credential",
      checks: {
        signatureValid: true,
        algorithmAllowed: true,
        commitmentMatches: true,
        issuerActive: true,
        keyValidAtAnchor: true,
        notExpired: notExpiredByVc,
        onChainStatus: "Superseded",
      },
      credential: vc,
      metadata: {
        anchoredAt: chain.anchoredAt,
        expiresAt: chain.expiresAt,
        supersededBy: chain.supersededBy,
        txHash: chain.txHash,
      },
    };
  }

  if (chain.status === "Suspended") {
    return {
      valid: false,
      outcome: "SUSPENDED",
      message: "This credential is temporarily suspended by the issuing institution",
      checks: {
        signatureValid: true,
        algorithmAllowed: true,
        commitmentMatches: true,
        issuerActive: true,
        keyValidAtAnchor: true,
        notExpired: notExpiredByVc,
        onChainStatus: "Suspended",
      },
      credential: vc,
      metadata: {
        anchoredAt: chain.anchoredAt,
        expiresAt: chain.expiresAt,
        txHash: chain.txHash,
      },
    };
  }

  const notExpiredOnChain =
    !chain.expiresAt || chain.expiresAt === 0 || nowSec <= chain.expiresAt;
  if (!notExpiredByVc || !notExpiredOnChain) {
    return {
      valid: false,
      outcome: "EXPIRED",
      message: "This credential has expired",
      checks: {
        signatureValid: true,
        algorithmAllowed: true,
        commitmentMatches: true,
        issuerActive: true,
        keyValidAtAnchor: true,
        notExpired: false,
        onChainStatus: "Active",
      },
      credential: vc,
      metadata: {
        anchoredAt: chain.anchoredAt,
        expiresAt: chain.expiresAt,
        txHash: chain.txHash,
      },
    };
  }

  return {
    valid: true,
    outcome: "VALID",
    message: "Credential signature, institutional key, and on-chain anchor are all valid",
    checks: {
      signatureValid: true,
      algorithmAllowed: true,
      commitmentMatches: true,
      issuerActive: true,
      keyValidAtAnchor: true,
      notExpired: true,
      onChainStatus: "Active",
    },
    credential: vc,
    metadata: {
      credentialIdBytes32: evidence?.credentialId,
      institutionIdBytes32: evidence?.institutionId,
      keyId: header.kid,
      anchoredAt: chain.anchoredAt,
      expiresAt: chain.expiresAt,
      replacedFrom: chain.replacedFrom,
      txHash: chain.txHash,
    },
  };
}
