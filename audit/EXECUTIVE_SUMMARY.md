# CredChain (ProofID) — Executive Audit Summary

**Commit Audited:** `1b945f7f5be8737bc0cda029b7943337ac7344a2`
**Audit Date:** `2026-11-30`
**Verdict:** **NO-GO FOR PRODUCTION — Overall Weighted Score: 28.8 / 100 (29 / 100)**

## 1. Executive Verdict

CredChain (ProofID) presents itself as a *"decentralized, user-owned, and verifiable credential platform"* backed by Polygon Amoy (`README.md:17`). Independent inspection and end-to-end execution show that **none of the core security, verification integrity, or decentralization claims hold in the running application**:

1. **All on-chain write operations in the frontend are mocked.** `useCreateProfile`, `useUpdateProfile`, and `useAdminActions` execute `setTimeout()` with `Math.random()` transaction hashes instead of submitting transactions. Read-only inspection of the hardcoded Polygon Amoy contract (`0x724e3F47ecB973d10386e1cb82EF2EFc112D0C23`) confirms `totalProfiles: 0`.
2. **Every profile appears "Verified" by default and tampering goes undetected.** `useProfile()` fabricates `isVerified: true` and a dummy hash (`0x1234567890abcdef...`) whenever on-chain lookup misses, and hardcodes `isHashVerified: true` without ever calling `verifyProfileIntegrity()`.
3. **Upload authentication is disabled.** `/api/ipfs/upload` has `verifySignature()` commented out (`upload/route.ts:63-67`), allowing unauthenticated callers with any `0x`-prefixed hex string to overwrite profiles and hijack any username in `mock-helper.ts`.
4. **The smart contract violates its central verification invariant.** Even if wired to the UI, `ProofIDRegistry.updateProfile()` allows an already-verified student to replace `profileHash`, `department`, and `graduationYear` while retaining `isVerified == true` (`SC-001`).
5. **Data is neither decentralized nor portable.** Without `PINATA_JWT`, data is stored in local `mock-db.json` and browser `localStorage`; simulating a serverless cold start causes third-party browsers to show `"Profile Not Found"`, and clearing browser `localStorage` destroys the profile.

## 2. Severity Breakdown (22 Total Deduplicated Findings)

| Severity | Count | Key Issue IDs |
|---|---:|---|
| **Critical** | 5 | `SC-001`, `FUNC-001`, `SEC-001`, `SC-002`, `DATA-001` |
| **High** | 10 | `FUNC-002`, `SC-003`, `FUNC-003`, `DATA-002`, `SEC-002`, `SEC-003`, `SEC-004`, `PERF-001`, `UI-001`, `A11Y-001` |
| **Medium** | 6 | `SEC-005`, `SEC-006`, `SC-004`, `ARCH-001`, `CODE-001`, `DEVOPS-001` |
| **Low** | 0 | — |
| **Informational** | 1 | `ARCH-002` |

See visual chart: [09-severity-distribution.svg](./diagrams/09-severity-distribution.svg) and [10-category-scorecard.svg](./diagrams/10-category-scorecard.svg).

## 3. Direct Answers to Key Audit Questions

| Question | Verdict & Evidence |
|---|---|
| **Is CredChain secure?** | **No.** Upload signature verification is commented out (`SEC-001`), admin auth signatures are replayable for 5 minutes (`SEC-002`), rate limiting is bypassed via `x-forwarded-for` (`SEC-003`), `/unauthorized` leaks `.env.local` setup hints (`SEC-005`), and `next@16.2.10` carries Critical advisories (`SEC-004`). |
| **Is it genuinely decentralized?** | **No.** A single `Ownable` key controls all verification (`SC-003`); all writes, reads, username lookups, and admin queries depend on centralized Next.js API routes, `mock-db.json`/`localStorage` or Pinata, and third-party RPCs. |
| **Can its credential verification mechanism be trusted?** | **No.** Frontend hooks fabricate `isVerified: true` and `isHashVerified: true` (`FUNC-001`); the smart contract retains `isVerified == true` after `updateProfile()` (`SC-001`); achievements are self-entered strings without issuer signatures (`SC-002`). |
| **Can students reliably use it?** | **No.** Profiles vanish across browsers after serverless wipes or `localStorage` clear (`DATA-001`), photo upload is a `"Coming Soon"` stub (`CODE-001`), `QRPlaceholder` is fake, and sidebar navigation highlights `Settings` instead of `Dashboard` (`UI-001`). |
| **Can universities independently adopt it?** | **No.** `ProofIDRegistry` uses a single global `owner()` with zero multi-university isolation (`SC-003`), and `/admin` has a race condition that kicks even the configured `ADMIN_WALLET` out to `/unauthorized` (`FUNC-002`). |
| **Can employers trust its verification results?** | **No.** `/verify` cannot look up any student without connecting a wallet (`FUNC-003`), and `/u/[username]` displays `"Verified on-chain"` with a dummy hash even when tampered (`FUNC-001`). |
| **Can it be deployed in production?** | **No.** Deployment would expose users to profile hijacking, fabricated verification badges, data loss, and Critical Next.js CVEs. |
| **Repair, partial refactor, or fundamental redesign?** | **Fundamental redesign of the trust/credential model + targeted refactoring of the web app.** Keep the UI design language, Next.js App Router shell, and Zod validation pattern, but replace the monolithic wallet-boolean contract and local mock DB with **issuer-signed Verifiable Credentials (W3C VC / EIP-712)**, durable PostgreSQL + IPFS persistence, SIWE session auth, and a non-wallet `/verify` flow. |
