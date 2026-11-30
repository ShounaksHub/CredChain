import type { Abi } from "viem";
import { TARGET_CHAIN_ID } from "@/lib/web3/chains";

/**
 * Legacy v1 profile registry version identifier.
 * Self-reported profiles stored in ProofIDRegistry are NEVER treated as
 * institution-issued academic credentials.
 */
export const LEGACY_PROFILE_REGISTRY_VERSION = "legacy_v1_profile_approval" as const;

export const INSTITUTION_REGISTRY_ADDRESS = (process.env
  .NEXT_PUBLIC_INSTITUTION_REGISTRY_ADDRESS ??
  "0x0000000000000000000000000000000000000000") as `0x${string}`;

export const CREDENTIAL_REGISTRY_ADDRESS = (process.env
  .NEXT_PUBLIC_CREDENTIAL_REGISTRY_ADDRESS ??
  "0x0000000000000000000000000000000000000000") as `0x${string}`;

export function isPhase2ChainConfigured(): boolean {
  const zero = "0x0000000000000000000000000000000000000000";
  return (
    INSTITUTION_REGISTRY_ADDRESS.toLowerCase() !== zero &&
    CREDENTIAL_REGISTRY_ADDRESS.toLowerCase() !== zero
  );
}

export const PHASE2_CHAIN_ID = TARGET_CHAIN_ID;

export const INSTITUTION_REGISTRY_ABI = [
  {
    type: "function",
    name: "defaultAdmin",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "address" }],
  },
  {
    type: "function",
    name: "registerInstitution",
    stateMutability: "nonpayable",
    inputs: [
      { name: "institutionId", type: "bytes32" },
      { name: "did", type: "string" },
      { name: "metadataHash", type: "bytes32" },
      { name: "initialAdmin", type: "address" },
      { name: "activateImmediately", type: "bool" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "setInstitutionStatus",
    stateMutability: "nonpayable",
    inputs: [
      { name: "institutionId", type: "bytes32" },
      { name: "newStatus", type: "uint8" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "authorizeIssuer",
    stateMutability: "nonpayable",
    inputs: [
      { name: "institutionId", type: "bytes32" },
      { name: "issuer", type: "address" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "revokeIssuer",
    stateMutability: "nonpayable",
    inputs: [
      { name: "institutionId", type: "bytes32" },
      { name: "issuer", type: "address" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "registerSigningKey",
    stateMutability: "nonpayable",
    inputs: [
      { name: "institutionId", type: "bytes32" },
      { name: "keyId", type: "bytes32" },
      { name: "publicKeyHash", type: "bytes32" },
      { name: "algorithm", type: "string" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "rotateSigningKey",
    stateMutability: "nonpayable",
    inputs: [
      { name: "institutionId", type: "bytes32" },
      { name: "oldKeyId", type: "bytes32" },
      { name: "newKeyId", type: "bytes32" },
      { name: "newPublicKeyHash", type: "bytes32" },
      { name: "newAlgorithm", type: "string" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "revokeSigningKey",
    stateMutability: "nonpayable",
    inputs: [
      { name: "institutionId", type: "bytes32" },
      { name: "keyId", type: "bytes32" },
      { name: "markCompromised", type: "bool" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "isInstitutionActive",
    stateMutability: "view",
    inputs: [{ name: "institutionId", type: "bytes32" }],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "isInstitutionAdmin",
    stateMutability: "view",
    inputs: [
      { name: "institutionId", type: "bytes32" },
      { name: "account", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "isIssuerAuthorized",
    stateMutability: "view",
    inputs: [
      { name: "institutionId", type: "bytes32" },
      { name: "issuer", type: "address" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "isSigningKeyValidAt",
    stateMutability: "view",
    inputs: [
      { name: "institutionId", type: "bytes32" },
      { name: "keyId", type: "bytes32" },
      { name: "timestamp", type: "uint64" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "getSigningKey",
    stateMutability: "view",
    inputs: [
      { name: "institutionId", type: "bytes32" },
      { name: "keyId", type: "bytes32" },
    ],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "keyId", type: "bytes32" },
          { name: "publicKeyHash", type: "bytes32" },
          { name: "algorithm", type: "string" },
          { name: "active", type: "bool" },
          { name: "compromised", type: "bool" },
          { name: "authorizedAt", type: "uint64" },
          { name: "revokedAt", type: "uint64" },
          { name: "compromisedAt", type: "uint64" },
        ],
      },
    ],
  },
] as const satisfies Abi;

export const CREDENTIAL_REGISTRY_ABI = [
  {
    type: "function",
    name: "issueCredential",
    stateMutability: "nonpayable",
    inputs: [
      { name: "credentialId", type: "bytes32" },
      { name: "institutionId", type: "bytes32" },
      { name: "commitment", type: "bytes32" },
      { name: "keyId", type: "bytes32" },
      { name: "issuedAt", type: "uint64" },
      { name: "expiresAt", type: "uint64" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "replaceCredential",
    stateMutability: "nonpayable",
    inputs: [
      { name: "oldCredentialId", type: "bytes32" },
      { name: "newCredentialId", type: "bytes32" },
      { name: "newCommitment", type: "bytes32" },
      { name: "keyId", type: "bytes32" },
      { name: "issuedAt", type: "uint64" },
      { name: "expiresAt", type: "uint64" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "revokeCredential",
    stateMutability: "nonpayable",
    inputs: [
      { name: "credentialId", type: "bytes32" },
      { name: "reasonHash", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "suspendCredential",
    stateMutability: "nonpayable",
    inputs: [
      { name: "credentialId", type: "bytes32" },
      { name: "reasonHash", type: "bytes32" },
    ],
    outputs: [],
  },
  {
    type: "function",
    name: "reinstateCredential",
    stateMutability: "nonpayable",
    inputs: [{ name: "credentialId", type: "bytes32" }],
    outputs: [],
  },
  {
    type: "function",
    name: "getCredential",
    stateMutability: "view",
    inputs: [{ name: "credentialId", type: "bytes32" }],
    outputs: [
      {
        name: "",
        type: "tuple",
        components: [
          { name: "credentialId", type: "bytes32" },
          { name: "institutionId", type: "bytes32" },
          { name: "commitment", type: "bytes32" },
          { name: "keyId", type: "bytes32" },
          { name: "issuer", type: "address" },
          { name: "issuedAt", type: "uint64" },
          { name: "anchoredAt", type: "uint64" },
          { name: "expiresAt", type: "uint64" },
          { name: "statusUpdatedAt", type: "uint64" },
          { name: "status", type: "uint8" },
          { name: "supersededBy", type: "bytes32" },
          { name: "replacedFrom", type: "bytes32" },
          { name: "statusReasonHash", type: "bytes32" },
        ],
      },
    ],
  },
  {
    type: "function",
    name: "verifyCommitment",
    stateMutability: "view",
    inputs: [
      { name: "credentialId", type: "bytes32" },
      { name: "commitment", type: "bytes32" },
    ],
    outputs: [
      { name: "matches", type: "bool" },
      { name: "status", type: "uint8" },
      { name: "expired", type: "bool" },
    ],
  },
] as const satisfies Abi;
