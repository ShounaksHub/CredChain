# Web Application Security Audit (OWASP Top 10 & ASVS)

**Target:** `proofid/` (Next.js `16.2.10` production server via `next start -p 3099`)
**Evidence File:** `audit/evidence/api_security_results.json`, `audit/evidence/frontend_npm_audit.json`

---

## 1. Confirmed Vulnerabilities & Weaknesses

### 1.1 [SEC-001 | Critical] Authentication Bypass on `POST /api/ipfs/upload` (CVSS 3.1: 9.1)
- **Vector:** `AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:H/A:H`
- **Location:** `proofid/app/api/ipfs/upload/route.ts:62-68`; `proofid/lib/ipfs/mock-helper.ts:64`
- **Root Cause:** `verifySignature(walletAddress, message, signature)` is commented out (`// TEMPORARY FIX FOR HACKATHON: Bypass signature verification due to viem yParityOrV bug`). Only format regex (`^0x[a-fA-F0-9]+$`) and timestamp freshness (`5 min`) are checked. Furthermore, `saveMockProfile()` executes `db.filter((x) => x.walletAddress !== cleanWallet && x.username !== username)`, deleting any other wallet's entry sharing the claimed `username`.
- **Reproducible Test (`SEC-UPLOAD-01`, `SEC-UPLOAD-02`):**
  1. `POST /api/ipfs/upload` with `walletAddress = 0x7099...`, `username = "alice_audit"`, `x-signature = 0xabab...` (forged 65-byte hex) -> **HTTP 200** (`{"cid":"QmMockIPFSGatewayHash28170321"}`).
  2. `POST /api/ipfs/upload` with `walletAddress = 0xf39f...` (different wallet), `username = "alice_audit"`, `x-signature = 0xcdcd...` -> **HTTP 200**; `/api/ipfs/resolve-username?username=alice_audit` now resolves to `0xf39f...`.
- **Remediation:** Re-enable `verifySignature()` immediately (note: `viem`'s `verifyMessage` works cleanly on EIP-191 signatures as demonstrated in `/api/admin/students` and our `studentAcct.signMessage` test), enforce single-use SIWE nonces, and reject username claims already owned by another wallet (`HTTP 409 Conflict`).

### 1.2 [SEC-002 | High] Replayable Admin Auth Signatures (CVSS 3.1: 5.3)
- **Location:** `proofid/utils/auth.ts:21-28`; `proofid/app/api/admin/students/route.ts:44-58`
- **Behavior:** `generateAuthMessage` includes only `walletAddress` and `timestamp`, valid for `5 * 60 * 1000` ms (+60s clock skew). No nonce is generated or tracked.
- **Reproducible Test (`AUTH-REPLAY-01`):** Identical headers sent twice to `GET /api/admin/students` both returned **HTTP 200**.
- **Remediation:** Issue one-time server nonces via `/api/auth/nonce` stored in Redis/DB, mark consumed on verification, and issue `HttpOnly; Secure; SameSite=Strict` session cookies.

### 1.3 [SEC-003 | High] Spoofable Rate Limiting via `x-forwarded-for` & Unbounded Memory Map
- **Location:** `proofid/utils/rate-limit.ts:4-5, 54-73`; all API routes (`request.headers.get("x-forwarded-for") || "unknown"`)
- **Behavior:** Client-controlled `x-forwarded-for` is trusted directly. Also, without `UPSTASH_REDIS_REST_URL`, `memoryCache` is a single-process `Map` with no max size or periodic pruning.
- **Reproducible Test (`SEC-RL-01`):** 7 sequential requests to `/api/auth/me` (auth limit = 5/60s) with rotating `x-forwarded-for: 198.51.100.1..7` all returned **HTTP 200**.
- **Remediation:** Derive client IP only from trusted proxy/platform metadata, require Redis in production, and replace `memoryCache` with a bounded LRU cache.

### 1.4 [SEC-004 | High] Critical & High Dependency Vulnerabilities (`npm audit`)
- **Location:** `proofid/package-lock.json`, `proofid-contracts/proofid-contracts/package-lock.json`
- **Observed Output:**
  - `proofid`: **25 vulnerabilities** — **1 Critical** (`next@16.2.10` <= `16.4.4`: multiple App Router/Server Actions/SSR/Image Optimization/Cache poisoning advisories), **8 High** (`zod <4.6.6`, `postcss <=8.5.22`, `sharp <=0.35.5-rc.1`, `js-yaml`, `nanoid`, `browserslist`, `brace-expansion`, `source-map-js`), **16 Moderate**.
  - `proofid-contracts`: **50 vulnerabilities** — **1 Critical**, **17 High**, **13 Moderate**, **19 Low** (dev/build toolchain).
- **Remediation:** Upgrade `next`, `zod`, `sharp`, and `postcss` to patched releases and gate CI with `npm audit --audit-level=high`.

### 1.5 [SEC-005 | Medium] Information Disclosure on `/unauthorized` & `/api/auth/me`
- **Location:** `proofid/app/unauthorized/page.tsx:86-93`; `proofid/app/api/auth/me/route.ts:6-56`
- **Observed Evidence:** `/unauthorized` renders instructions telling any user to edit `.env.local` and set `ADMIN_WALLET=<wallet>`. `/api/auth/me?wallet=0xf39f...` returns `{"isAdmin":true}` with no signature (`AUTH-ME-01`), allowing admin wallet enumeration.
- **Remediation:** Remove `.env.local` instructions from UI and require an authenticated session on `/api/auth/me`.

### 1.6 [SEC-006 | Medium] Weak Content-Security-Policy (`next.config.ts:10-13`)
- **Observed Header (`SEC-HDR-01`):** `script-src 'self' 'unsafe-eval' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; ... connect-src 'self' https: wss:;`
- **Note:** Positive headers are present (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security`, `Permissions-Policy`), and `productionBrowserSourceMaps: false` is set. However, `'unsafe-eval'`, `'unsafe-inline'`, and wildcard `https:` weaken XSS containment.

---

## 2. Checks That Passed / Mitigated Risks
- `/api/admin/students` rejects missing auth headers (`HTTP 401`, `AUTHZ-ADMIN-01`) and rejects valid signatures from non-admin wallets (`HTTP 403`, `AUTHZ-ADMIN-02`).
- `/api/ipfs/cat` validates alphanumeric CID length (20–100 chars via `cidSchema`) and rejects path traversal (`../../etc/passwd` -> `HTTP 400`, `SEC-INPUT-01`).
- `/api/ipfs/upload` enforces a 50,000-byte payload cap (`HTTP 413`) and Zod `.strict()` schema validation (`HTTP 400`).
- React escapes rendered JSX strings (`<script>alert(1)</script>` in `fullName` is served as `application/json` by `/api/ipfs/cat` and escaped by React on `/u/[username]`, though `SocialCard` URLs lack `https://` protocol allowlisting on `socials` — note `SocialCard.tsx:15` prepends `https://` only if `!url.startsWith("http")`, so `javascript:` wouldn't start with `http` and would become `https://javascript:...`, avoiding `javascript:` XSS!).
