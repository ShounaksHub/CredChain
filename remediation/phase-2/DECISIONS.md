# Phase 2 Architectural Decisions

## ADR-001: Cryptographic Credential Format — W3C Verifiable Credentials 2.0 (`application/vc+jwt`) via `jose`
- **Decision:** Use W3C Verifiable Credentials Data Model 2.0 secured via JOSE (`VC-JWT` / JWS Compact Serialization, `alg: EdDSA` with Ed25519 keys or `ES256`, `typ: vc+jwt`) using the maintained `jose` (`6.2.18`) library.
- **Rationale:**
  - Zero custom cryptography: `jose` is a widely audited, zero-dependency WebCrypto/Node-crypto JOSE implementation.
  - Strict algorithm allowlisting (`algorithms: ['EdDSA', 'ES256']`) prevents `alg: none` and HMAC/RSA key-confusion attacks.
  - Self-contained portable artifact: students can download `.jwt` / `.vc.json` envelopes and any employer/recruiter can verify them offline with the institution's public JWK or online against `CredentialRegistry` & `InstitutionRegistry`.
  - `kid` header binds each credential to a specific registered institutional signing key, enabling clean key rotation and historical timestamp verification (`issuedAt` vs `key.authorizedAt` / `key.revokedAt` / `key.compromisedAt`).

## ADR-002: Privacy-Preserving On-Chain Anchoring (Zero Plaintext PII)
- **Decision:** Store **only** opaque identifiers (`bytes32 credentialId`, `bytes32 institutionId`, `bytes32 commitment`, `bytes32 keyId`, `uint64 issuedAt`, `uint64 expiresAt`, `CredentialStatus`, `bytes32 supersededBy`, `bytes32 replacedFrom`) on-chain in `InstitutionRegistry.sol` and `CredentialRegistry.sol`.
- **Commitment Scheme:** `commitment = keccak256(abi.encodePacked("CREDCHAIN_VC_V2", credentialId, institutionId, canonicalPayloadHash, commitmentSalt))` where `commitmentSalt` is a 256-bit cryptographically random value stored inside the off-chain signed VC (`credentialSubject` / `evidence` metadata) and never exposed as plaintext PII on-chain.
- **Rationale:** Even if a student's name, email, or grades are sensitive, the blockchain reveals zero plaintext PII and resists dictionary/rainbow-table correlation without the signed credential or shared link.

## ADR-003: Separation of Governance, Institution Admin, Issuer, Student, and Verifier Roles
- **Decision:** `InstitutionRegistry.sol` uses OpenZeppelin `AccessControlDefaultAdminRules` (2-step governance transfer) for platform governance. Governance can register, activate, suspend, or deactivate institutions, **but cannot issue credentials on behalf of an institution**. Only an institution's `Active` admin can authorize/revoke issuers and signing keys, and only an `Active` authorized issuer belonging to an `Active` institution can anchor credentials in `CredentialRegistry.sol`.
- **Rationale:** Eliminates single-owner omnipotence (`SC-003`) and separates platform trust-anchoring from academic authority (`SC-002`).

## ADR-004: Durable Transactional Storage + PostgreSQL-Compatible Schema
- **Decision:** Keep zero-infra local execution working out of the box using Node 24's built-in `node:sqlite` (`WAL` mode, `PRAGMA foreign_keys = ON`, `BEGIN IMMEDIATE` atomic transactions) while maintaining 100% SQL-standard / PostgreSQL-compatible migration files in `proofid/db/migrations/` and a clean repository abstraction (`proofid/lib/server/db.ts`).
- **Rationale:** Preserves local reproducibility without requiring external cloud databases, while providing a documented, production-ready relational schema with foreign keys, uniqueness constraints, and reconciliation state tracking (`pending_tx` -> `confirmed` / `failed` / `reconciled`).

## ADR-005: Legacy `ProofIDRegistry` Isolation
- **Decision:** Keep `ProofIDRegistry.sol` deployed/readable strictly as `legacy_v1_profile_approval` (`ProfileRegistry`) for self-reported profiles. Legacy profile approvals are explicitly labeled **"Self-Reported Profile (Legacy v1)"** and are **never** presented or verified as institution-issued academic credentials.
