# Phase 1 Tasks Checklist

- [x] **Task 1 (`SEC-001`):** Fix upload authentication, derive wallet from verified SIWE session, enforce atomic username ownership (HTTP 409) & profile ownership (HTTP 403)
- [x] **Task 2 (`SEC-002`, `SEC-005`, `FUNC-002`):** Implement SIWE authentication (`/api/auth/nonce`, `/api/auth/verify`, `/api/auth/me`, `/api/auth/logout`), HttpOnly sessions, CSRF protection, remove `.env.local` leak on `/unauthorized`, fix `/admin` auth guard race, reconcile admin privilege with contract `owner()`
- [x] **Task 3 (`SC-001`):** Fix `ProofIDRegistry.sol` verification integrity (bind verification to `verifiedProfileHash`, invalidate on `updateProfile`, emit `VerificationInvalidated`, update ABI/typings, 1,000+ invariant iterations, deploy locally)
- [x] **Task 4 (`FUNC-001`):** Remove all `setTimeout`/random `txHash` mocks in `use-create-profile.ts`, `use-update-profile.ts`, `use-admin-actions.ts`; wire genuine `wagmi`/`viem` transactions & full tx lifecycle
- [x] **Task 5 (`FUNC-001`):** Remove fabricated `isVerified: true` / `isHashVerified: true` / dummy hash in `use-profile.ts`; wire deterministic canonical serialization + `verifyProfileIntegrity()` + honest verification states
- [x] **Task 6 (`SEC-003`):** Fix `rate-limit.ts` (`x-forwarded-for` trust boundary, bounded expiring SQLite cache, Redis prod support + fail-closed behavior)
- [x] **Task 7 (`SEC-004`):** Upgrade vulnerable dependencies in `proofid` & `proofid-contracts`, re-run `npm audit` & `npm audit --omit=dev`
- [x] **Task 8 (Config & Errors):** Add `proofid/.env.example`, separate local vs public chain config, sanitize API errors & logs
- [x] **Local E2E & Regression Testing:** Full local Hardhat + Next.js + Playwright 11-step E2E suite + all original audit security reproductions
