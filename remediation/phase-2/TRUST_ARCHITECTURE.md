# CredChain Phase 2 — Trust Architecture

## Core Principle
**Students own and share their credentials. Universities issue and authenticate credentials. Blockchain records trust and credential status. Employers independently verify credentials.**

## Architectural Layers

1. **Governance Layer (`InstitutionRegistry.sol`)**
   - Two-step platform governance (`AccessControlDefaultAdminRules`) registers institutions, transitions lifecycle (`Pending -> Active -> Suspended -> Deactivated`), and enforces emergency suspension.
   - Governance **cannot** forge or issue academic credentials for any institution.

2. **Institutional Authority Layer (`InstitutionRegistry.sol` + Institutional KMS Boundary)**
   - Institution Admins manage their own `Issuer` accounts (`Active` / `Revoked`), register cryptographic signing keys (`keyId`, `publicKeyJwkHash`, `algorithm`, `authorizedAt`, `revokedAt`, `compromised`), and rotate or revoke compromised keys.
   - Signing private keys never leave the server-side `InstitutionalKeyManager` boundary (isolated per institution/issuer; local env/dev provider strictly marked non-production, interface ready for AWS KMS / GCP Cloud KMS / Vault).

3. **Cryptographic Credential Layer (`proofid/lib/credentials/`)**
   - W3C Verifiable Credentials Data Model 2.0 (`application/vc+jwt`, `alg: EdDSA` / `ES256`) signed by an authorized institutional key (`kid`).
   - Privacy-preserving salted commitment (`keccak256`) anchored on-chain in `CredentialRegistry.sol`.
   - Zero plaintext student PII (name, email, GPA, student ID, wallet) is written to `InstitutionRegistry` or `CredentialRegistry`.

4. **Transactional Persistence & Reconciliation Layer (`proofid/lib/server/db.ts`)**
   - Relational tables (`institutions`, `institution_admins`, `issuers`, `signing_keys`, `credentials`, `credential_statuses`, `credential_replacements`, `credential_shares`, `issuance_requests`, `audit_events`, `tx_publications`) with `BEGIN IMMEDIATE` transactions and `PRAGMA foreign_keys = ON`.
   - Explicit blockchain-DB reconciliation state machine (`draft` -> `signed` -> `tx_submitted` -> `anchored` / `failed` -> `reconciled`).

5. **Student & Public Verifier Layer**
   - **Students (`/dashboard`):** View institution-issued credentials separately from self-reported profile info, download signed W3C VC files, generate/revoke share tokens & QR codes, and control visibility.
   - **Public Verifiers (`/verify` & CLI `verifier.ts`):** Wallet-free verification via share link, credential ID, uploaded VC JSON/JWT, or QR code, returning 10 distinct, cryptographically grounded verification outcomes.
