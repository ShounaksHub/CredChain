# Phase 1 Progress Log

- **Checkpoint 0:** Baseline established (`1b945f7f5be8737bc0cda029b7943337ac7344a2`), `remediation/phase-1/` initialized.
- **Checkpoint 1 (Task 3):** Fixed `ProofIDRegistry.sol` (`verifiedProfileHash` binding + `VerificationInvalidated`), 42/42 Hardhat tests + 1,000-iteration seeded invariant test passed (0 violations).
- **Checkpoint 2 (Tasks 1, 2, 6, 8):** Implemented `lib/server/store.ts` (`node:sqlite` atomic transactions), `lib/server/siwe.ts`, `lib/server/csrf.ts`, `lib/server/chain-admin.ts`, SIWE endpoints (`/nonce`, `/verify`, `/me`, `/logout`), secured `/api/ipfs/upload`, fixed `rate-limit.ts`, removed `/unauthorized` `.env.local` leak.
- **Checkpoint 3 (Tasks 4, 5):** Replaced all mocked contract hooks with `simulateContract` + `writeContractAsync` + `useWaitForTransactionReceipt` + `queryClient.invalidateQueries()`, removed fabricated `isVerified: true`/`isHashVerified: true` fallbacks, wired deterministic canonical SHA-256 verification and wallet-free `/verify`.
- **Checkpoint 4 (Task 7 & Verification):** Upgraded `next@16.4.6`, `eslint-config-next@16.4.6`, `zod@4.6.7`, ran `npm audit fix`. All API security tests, rate-limit/fail-closed tests, 11/11 local Hardhat Playwright E2E steps, `eslint`, `tsc`, and `next build` passed.
