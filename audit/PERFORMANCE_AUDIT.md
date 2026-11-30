# Performance Audit

**Environment:** Local Windows (`Node v24.18.0`), Next.js `16.2.10` production server (`next start -p 3097`), Google Chrome via Lighthouse (`formFactor: desktop`, `throttlingMethod: devtools`).
*Note: These are laboratory measurements on a local production build, not real-user field telemetry.*
**Evidence:** `audit/evidence/performance_results.json`, `audit/evidence/playwright_e2e_a11y_results.json`

---

## 1. Lighthouse Laboratory Benchmarks

| Route | Run | Perf | A11y | Best Practices | SEO | FCP (ms) | LCP (ms) | TBT (ms) | CLS | TTFB (ms) | Requests | Weight |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `/` | Run 1 | **36** | 96 | 100 | 100 | 2,104 | 5,496 | 684 | 0 | 563 | 31 | 446 KB |
| `/` | Run 2 | **32** | 96 | 100 | 100 | 2,042 | 5,722 | 1,420 | 0 | 563 | 31 | 446 KB |
| `/` | Run 3 | **29** | 96 | 100 | 100 | 2,862 | 6,156 | 1,203 | 0 | 563 | 31 | 446 KB |
| `/verify` | Run 1 | **0*** | 96 | 100 | 100 | 2,382 | 5,742 | 0 | 0 | 563 | 36 | 462 KB |

*\*Note: `/verify` reported `performance: 0` with `tbtMs: 0` in Lighthouse's JSON output while recording FCP/LCP/TTFB; treated as an anomalous Lighthouse scoring edge case rather than relying on the aggregate 0 score.*

---

## 2. Production Bundle Analysis (`proofid/.next/static/chunks`)

- **Total Static JS:** **1,447.70 KB** across 32 JS chunks
- **Total Static CSS:** **54.56 KB** (1 CSS bundle)
- **Top JS Chunks:** `222.21 KB`, `146.80 KB`, `131.34 KB`, `109.96 KB`, `72.77 KB`, `66.23 KB`, `53.37 KB`, `43.37 KB`, `42.02 KB`, `41.08 KB`, `36.94 KB`

---

## 3. Local API Endpoint Latency (10 sequential requests each)

| Endpoint | Min | Median | Max |
|---|---:|---:|---:|
| `GET /api/auth/me?wallet=0x7099...` | 6.49 ms | 14.95 ms | 27.26 ms |
| `GET /api/ipfs/resolve-username?username=nobody` | 5.54 ms | 16.05 ms | 24.04 ms |

---

## 4. Identified Performance Bottlenecks (`PERF-001`)

1. **Unconditional Web3 & Animation Bundle on Every Page (`app/layout.tsx:33`):** `<Web3Provider>` (`wagmi`, `viem`, `@tanstack/react-query`, `@metamask/connect-evm`) wraps the root layout, and `app/page.tsx` is `"use client"`, driving 1.45 MB of static JS chunks and 684–1,420 ms TBT on the landing page.
2. **97 Browser Console/CORS Errors (`wagmi-config.ts:20`):** Placing `https://polygon-amoy.g.alchemy.com/v2/demo` first in `fallback([...])` with `retryCount: 3` triggers repeated CORS preflight failures in the browser on every page load.
3. **Broken Default RPC in `/api/admin/chain-status` (`route.ts:47-50`):** `http()` defaults to `https://rpc-amoy.polygon.technology`, which failed with `HTTP request failed` during testing, whereas `polygon-amoy-bor-rpc.publicnode.com` succeeded.
4. **Landing Page Executes Profile Queries (`credential-card.tsx:19`):** `CredentialCard` on `/` calls `useProfile()` unconditionally even for unauthenticated visitors.
5. **Admin N+2 Fan-Out (`admin/page.tsx:568-617`):** For `N` students, `/admin` issues `N` `/api/ipfs/cat` + `N` `/api/admin/chain-status` calls via `Promise.all` (each opening a fresh `createPublicClient` RPC call).
