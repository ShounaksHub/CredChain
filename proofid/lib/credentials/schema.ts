export type SupportedVcAlgorithm = "EdDSA" | "ES256";

export type VerificationOutcomeCode =
  | "VALID"
  | "REVOKED"
  | "EXPIRED"
  | "SUSPENDED"
  | "SUPERSEDED"
  | "INVALID_SIGNATURE"
  | "TAMPERED_PAYLOAD"
  | "UNTRUSTED_OR_SUSPENDED_ISSUER"
  | "KEY_COMPROMISED_OR_REVOKED"
  | "LEGACY_UNVERIFIED_OR_SELF_REPORTED";

export interface AcademicCredentialSubject {
  id: string; // e.g. did:pkh:eip155:31337:0x...
  holderWallet: string;
  recipientName: string;
  degreeTitle: string;
  program: string;
  major?: string;
  graduationYear: number;
  honors?: string;
  studentIdHash?: string;
}

export interface BlockchainAnchorEvidence {
  type: "BlockchainAnchorCommitment";
  credentialId: string; // bytes32 hex
  institutionId: string; // bytes32 hex
  keyId: string; // bytes32 hex
  commitmentSalt: string; // bytes32 hex
  commitment: string; // bytes32 hex
  payloadHash: string; // bytes32 hex
  chainId: number;
  contractAddress: string;
}

export interface W3CAcademicCredential {
  "@context": ["https://www.w3.org/ns/credentials/v2"];
  id: string; // urn:uuid:... or urn:credchain:cred:...
  type: ["VerifiableCredential", "AcademicCredential"];
  issuer: {
    id: string; // did:web:mit.edu
    name: string;
  };
  validFrom: string; // ISO-8601
  validUntil?: string; // ISO-8601
  credentialSubject: AcademicCredentialSubject;
  evidence?: BlockchainAnchorEvidence[];
}

export interface PortableVcEnvelope {
  format: "application/vc+jwt";
  mediaType: "application/vc+jwt";
  jwt: string;
  credential: W3CAcademicCredential;
}

export interface VerificationResult {
  valid: boolean;
  outcome: VerificationOutcomeCode;
  message: string;
  checks: {
    signatureValid: boolean;
    algorithmAllowed: boolean;
    commitmentMatches: boolean | null;
    issuerActive: boolean | null;
    keyValidAtAnchor: boolean | null;
    notExpired: boolean;
    onChainStatus: "Active" | "Suspended" | "Revoked" | "Superseded" | "NotAnchored" | "Unavailable";
  };
  credential?: W3CAcademicCredential;
  metadata?: {
    credentialIdBytes32?: string;
    institutionIdBytes32?: string;
    keyId?: string;
    anchoredAt?: number;
    expiresAt?: number;
    supersededBy?: string;
    replacedFrom?: string;
    txHash?: string;
    isLegacyProfile?: boolean;
  };
}
