# Phase 2 Tasks — Credential Trust Architecture

- [x] **Step 1:** Baseline validation & Phase 2 workspace setup (`BASELINE.md`, `TASKS.md`, `PROGRESS.md`, `DECISIONS.md`, `THREAT_MODEL.md`, `TRUST_ARCHITECTURE.md`, `ROLE_PERMISSION_MATRIX.md`)
- [x] **Step 2:** Smart Contracts (`InstitutionRegistry.sol` & `CredentialRegistry.sol`), Hardhat unit/security tests, and 1,000+ iteration randomized invariant tests (48/48 passing)
- [x] **Step 3:** W3C Verifiable Credentials 2.0 (`jose@6.2.18` VC-JWT / JWS), privacy-preserving commitment hashing, institutional key manager interface, and standalone offline CLI verifier
- [x] **Step 4:** Durable relational database schema (`001_phase2_schema.sql`), transactional repositories (`db.ts`), blockchain-DB reconciliation, and legacy `ProofIDRegistry` versioned isolation
- [x] **Step 5:** Backend APIs (Governance, Institution Admin/Issuer, Student Credential Wallet, Public Wallet-Free Verifier, extended `/api/auth/me` roles) with SIWE, CSRF, RBAC, and rate limiting
- [x] **Step 6:** Frontend portals (`/governance`, `/institution`, `/credentials`, `/dashboard` Student Credential Wallet separation, `/verify` wallet-free link/ID/file verification)
- [x] **Step 7:** Full local Hardhat + multi-university Playwright E2E suite (20/20 passing), Phase 1 regression checks, `eslint` (0 errors), `tsc` (0 errors), `next build` (29 routes)
- [x] **Step 8:** Phase 2 reports, diagrams, `test-results.json`, and sample credentials finalized
