import { createHash, randomBytes } from "node:crypto";
import { encodePacked, isHex, keccak256, toBytes } from "viem";
import type { W3CAcademicCredential } from "./schema";

/**
 * Deterministic recursive key-sorted canonical JSON serializer.
 */
export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(",")}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalizeJson(obj[k])}`).join(",")}}`;
}

export function idToBytes32(idOrHex: string): `0x${string}` {
  const trimmed = idOrHex.trim();
  if (isHex(trimmed) && trimmed.length === 66) {
    return trimmed.toLowerCase() as `0x${string}`;
  }
  return keccak256(toBytes(trimmed));
}

export function generateSaltBytes32(): `0x${string}` {
  return `0x${randomBytes(32).toString("hex")}`;
}

/**
 * Computes SHA-256 over the canonical W3C VC core fields (excluding mutable/evidence fields).
 */
export function computeVcPayloadHash(vc: W3CAcademicCredential): `0x${string}` {
  const core = {
    "@context": vc["@context"],
    id: vc.id,
    type: vc.type,
    issuer: vc.issuer,
    validFrom: vc.validFrom,
    validUntil: vc.validUntil ?? null,
    credentialSubject: vc.credentialSubject,
  };
  const digest = createHash("sha256").update(canonicalizeJson(core)).digest("hex");
  return `0x${digest}`;
}

/**
 * Computes the privacy-preserving on-chain commitment anchored in CredentialRegistry.sol.
 */
export function computeOnChainCommitment(params: {
  credentialIdBytes32: `0x${string}`;
  institutionIdBytes32: `0x${string}`;
  payloadHash: `0x${string}`;
  commitmentSalt: `0x${string}`;
}): `0x${string}` {
  return keccak256(
    encodePacked(
      ["string", "bytes32", "bytes32", "bytes32", "bytes32"],
      [
        "CREDCHAIN_VC_V2",
        params.credentialIdBytes32,
        params.institutionIdBytes32,
        params.payloadHash,
        params.commitmentSalt,
      ]
    )
  );
}
