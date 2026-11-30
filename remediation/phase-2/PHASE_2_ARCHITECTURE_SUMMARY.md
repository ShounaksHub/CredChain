# CredChain Phase 2 — Credential Trust Architecture Summary

## 1. Transformation Achieved
CredChain has been transformed from a single-owner student profile approval registry (`ProofIDRegistry.sol`) into a multi-institution, W3C Verifiable Credentials Data Model 2.0 platform:

- **Platform Governance (`InstitutionRegistry.sol`, `/governance`, `/api/governance/institutions`):**
  - Uses OpenZeppelin `AccessControlDefaultAdminRules` for 2-step governance transfer.
  - Manages institution lifecycle (`Pending` -> `Active` -> `Suspended` -> `Deactivated`).
  - Explicitly prevented from issuing academic credentials or authorizing institution issuers directly.
- **Institutional Authority (`/institution`, `/api/institution/{overview,issuers,keys,credentials}`):**
  - Institution Admins manage their own authorized issuers and cryptographic signing keys (`EdDSA` Ed25519 / `ES256`), including clean key rotation (`rotateSigningKey`) and emergency compromise marking (`revokeSigningKey`).
  - Authorized Issuers sign W3C Verifiable Credentials 2.0 (`application/vc+jwt` via `jose@6.2.18`) and anchor privacy-preserving salted commitments (`CredentialRegistry.sol`).
- **Privacy-Preserving On-Chain Anchoring (`CredentialRegistry.sol`):**
  - Zero plaintext student PII (names, emails, grades, degree titles, student IDs) is stored in `InstitutionRegistry.sol` or `CredentialRegistry.sol`.
  - Stores only `bytes32` identifiers, salted `keccak256` commitments, key IDs, timestamps, expiration, replacement links (`supersededBy`, `replacedFrom`), and lifecycle status (`Active`, `Suspended`, `Revoked`, `Superseded`).
- **Student Credential Wallet (`/dashboard`, `/credentials`, `/api/credentials/{my,share}`):**
  - Clearly separates institution-issued W3C Verifiable Credentials from self-reported legacy v1 profile data.
  - Supports `.vc.json` export, share token creation/revocation, and public ID visibility controls.
- **Wallet-Free Public Verification (`/verify`, `/api/verify`, `proofid/scripts/verify-credential-cli.mjs`):**
  - Employers/verifiers verify credentials without a wallet via share links (`?share=`), credential IDs (`?credentialId=`), uploaded `.vc.json`/`.jwt` files, or the standalone offline CLI verifier.
  - Returns 10 distinct outcomes (`VALID`, `REVOKED`, `EXPIRED`, `SUSPENDED`, `SUPERSEDED`, `INVALID_SIGNATURE`, `TAMPERED_PAYLOAD`, `UNTRUSTED_OR_SUSPENDED_ISSUER`, `KEY_COMPROMISED_OR_REVOKED`, `LEGACY_UNVERIFIED_OR_SELF_REPORTED`).
