# Before & After Comparison

See diagram: [07-before-after-security.mmd](./diagrams/07-before-after-security.mmd).

| Area | Before Phase 1 | After Phase 1 |
|---|---|---|
| **Upload Auth (`SEC-001`)** | `verifySignature()` commented out; anyone could overwrite profiles/usernames | SIWE `HttpOnly` session required; cross-wallet `403`; atomic `409` username lock |
| **Wallet Auth (`SEC-002`, `SEC-005`)** | 5-min replayable sigs; `/api/auth/me` leaked admin status; `/unauthorized` leaked `.env.local` | EIP-4361 SIWE + atomic single-use nonces + CSRF protection + session rotation & logout |
| **Contract Integrity (`SC-001`)** | Verified student retained `isVerified=true` after `updateProfile()` | `verifiedProfileHash` binding; `updateProfile()` clears verification & emits `VerificationInvalidated` |
| **Blockchain Writes (`FUNC-001`)** | `setTimeout` + random `txHash` mocks in 3 hooks | Real `wagmi`/`viem` `simulateContract`, `writeContractAsync`, receipt confirmation & cache invalidation |
| **Verification Display (`FUNC-001`)** | `useProfile()` fabricated `isVerified=true`, `isHashVerified=true`, dummy hash | Canonical SHA-256 check; honest `Registry Approved` / `Not Verified` / `Integrity Failed` / `Verification Unavailable` |
| **Rate Limiting (`SEC-003`)** | Spoofable `x-forwarded-for`, unbounded `Map`, failed open | Untrusted XFF ignored; bounded atomic SQLite store; fails closed in prod without Redis |
| **Dependencies (`SEC-004`)** | `next@16.2.10` Critical CVE; 25 frontend / 50 contract vulns | `next@16.4.6`, `zod@4.6.7`; **0 Critical / 0 High** in frontend & contract prod deps |
| **Admin & Recruiter Flows (`FUNC-002`, `FUNC-003`)** | `/admin` auth guard kicked out `ADMIN_WALLET`; `/verify` required wallet | `/admin` SIWE sign-in works cleanly; `/verify?wallet=` & `?username=` work wallet-free |
