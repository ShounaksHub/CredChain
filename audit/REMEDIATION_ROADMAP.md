# Prioritized Remediation Roadmap

Visual Matrix: [11-remediation-matrix.svg](./diagrams/11-remediation-matrix.svg)

## Priority 0 — Critical Blockers (Trust, Auth & Integrity)
1. **Fix `SEC-001` & `SEC-002` (Upload & Admin Authentication):**
   - *Change:* Uncomment and enforce `verifySignature()` in `proofid/app/api/ipfs/upload/route.ts`, add single-use SIWE nonces (`/api/auth/nonce` + `HttpOnly` cookie session), and enforce atomic username ownership checks (reject duplicate username from another wallet with HTTP 409). Also fixes `SEC-005` (`/api/auth/me` unauthenticated enumeration).
   - *Complexity:* Medium | *Dependencies:* Redis/DB nonce store | *Regression Risk:* Frontend signing flow must fetch nonce first.
   - *Acceptance & Tests:* Invalid/replayed signatures return 401; cross-wallet username claim returns 409.
2. **Fix `SC-001` (Contract Verification Integrity):**
   - *Change:* In `ProofIDRegistry.sol:updateProfile()`, reset `student.isVerified = false` (or bind verification to `verifiedProfileHash == profileHash`) and emit `VerificationRemoved` / `VerificationInvalidated`. Update `ProofIDRegistry.test.ts:397-405`.
   - *Complexity:* Low | *Dependencies:* Contract redeployment | *Regression Risk:* Students editing profiles must re-verify (intended).
   - *Acceptance & Tests:* Fuzz & invariant tests confirm `updateProfile()` never leaves prior verification active for unverified hashes.
3. **Fix `FUNC-001` (Remove Frontend Mocks & Fabricated Verification):**
   - *Change:* Replace `setTimeout` mocks in `use-create-profile.ts`, `use-update-profile.ts`, `use-admin-actions.ts` with real `wagmi` `useWriteContract`/`useWaitForTransactionReceipt`; remove fabricated `OnChainProfile` fallback and hardcoded `isVerified: true`/`isHashVerified: true` in `use-profile.ts`; wire `verifyProfileIntegrity()`.
   - *Complexity:* Medium | *Dependencies:* Working Amoy/local RPC & real storage | *Regression Risk:* Requires test POL / gasless relayer for student UX.
   - *Acceptance & Tests:* E2E test against local Hardhat node confirms unverified profile stays `Not Verified` and tampered JSON shows `Data Integrity Failed`.
4. **Fix `SEC-003` & `SEC-004` (Rate Limiting & Critical Next.js CVEs):**
   - *Change:* Upgrade `next`, `zod`, `sharp`, `postcss`; derive rate-limit IP from trusted proxy headers only and bound fallback memory cache.
   - *Complexity:* Low | *Acceptance & Tests:* `npm audit --audit-level=high` clean; XFF rotation triggers HTTP 429.

## Priority 1 — Core Functionality & Persistence
5. **Fix `DATA-001` & `ARCH-001` (Durable Shared Off-Chain Storage):**
   - *Change:* Replace `mock-db.json` + `localStorage` primary reads with PostgreSQL (indexed `wallet_address`, unique `username`, `cid`) + durable Pinata IPFS pinning; fix CID regex or store standard CIDv0/v1.
   - *Complexity:* High | *Acceptance & Tests:* Cross-browser portability test passes after server restart & `localStorage.clear()`.
6. **Fix `FUNC-002` (`/admin` Auth Guard Race) & `FUNC-003` (Wallet-Free `/verify`):**
   - *Change:* Keep `isCheckingAdmin = true` until `walletAddress` stabilizes and `/api/auth/me` finishes; add `?wallet=` / `?username=` search & lookup to `/verify` and link `/u/[username]` -> `/verify?wallet=...`.
   - *Complexity:* Low | *Acceptance & Tests:* Admin loads `/admin` directly; unauthenticated recruiter verifies `/verify?username=...`.

## Priority 2 — Architecture, Governance & Privacy Redesign
7. **Fix `SC-002`, `SC-003`, `SC-004`, `DATA-002` (Per-Credential Issuer Signatures, Multi-Uni Governance & Privacy):**
   - *Change:* Transition from monolithic wallet-boolean `ProofIDRegistry` to W3C Verifiable Credentials (or EIP-712/EAS attestations) signed by per-university `AccessControl` + Multisig keys; remove plaintext PII from on-chain storage/events; add `Revoked` vs `Pending` states, string byte caps, and disable `renounceOwnership()`.
   - *Complexity:* High | *Acceptance & Tests:* University A cannot verify/revoke University B students; zero plaintext PII on-chain; unattested achievements never show verified shields.

## Priority 3 — Product Experience, Accessibility & DevOps
8. **Fix `UI-001`, `A11Y-001`, `CODE-001`, `SEC-005`, `DEVOPS-001`:**
   - Remove `whileInView` `opacity: 0` on `FeatureCard`, fix `CredentialCard` header wrapping, fix `Sidebar` active link logic, fix `/profile/edit` sticky bar overlap & opaque error/success `Toaster` with `aria-live="polite"`, add `htmlFor`/`id` to all form controls, add Footer `aria-label`s, fix `Badge` contrast, replace fake `QRPlaceholder` with real `qrcode`, fix 4 ESLint errors, remove `.env.local` hint on `/unauthorized`, add GitHub Actions CI + `proofid/.env.example` + `/api/health`.

## Priority 4 — Performance & Future Improvements
9. **Fix `PERF-001` & `SEC-006`:**
   - Split `<Web3Provider>` out of static landing page, remove Alchemy `/v2/demo` from `wagmi-config.ts`, wire fallback RPCs in `/api/admin/chain-status`, implement nonce-based CSP, and evaluate ERC-4337/ERC-2771 gasless UX or off-chain VC wallets (`ARCH-002`).
