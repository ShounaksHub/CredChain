# Scalability & Reliability Audit

**Measured Local Benchmarks:** `audit/evidence/scalability_bench.json`
**Tested Load:** `100`, `1,000`, and `5,000` synthetic records in `mock-db.json` (anything above 5,000 and multi-university concurrent traffic is labeled as architectural estimate below).

---

## 1. Controlled Local `mock-db.json` Benchmark Results

| Synthetic Records | JSON Size | Sync Write (`writeFileSync`) | Sync Read + Linear Scan (`readFileSync` + `.find`) |
|---:|---:|---:|---:|
| 100 | 118.43 KB | 2.38 ms | 2.67 ms |
| 1,000 | 1,187.18 KB | 2.25 ms | 8.58 ms |
| 5,000 | 5,948.90 KB | 8.06 ms | 39.75 ms |

**Observed Bottlenecks:**
- Every `/api/ipfs/resolve-username`, `/api/ipfs/resolve-wallet`, `/api/ipfs/cat`, and `/api/ipfs/upload` performs synchronous event-loop-blocking JSON parsing and O(N) scanning (`mock-helper.ts:23-68`).
- `saveMockProfile` has zero file locking; simultaneous uploads overwrite one another.

---

## 2. Scale Assessment Across 100 to 100,000 Students (Architectural Estimates)

| Scale / Scenario | Bottleneck & Expected Behavior |
|---|---|
| **100 students** | Local `mock-db.json` (~118 KB) works in single-instance dev, but fails on serverless restarts (`DATA-001`). Pinata `pinList?pageLimit=1000` fits in 1 page, though `/admin` fires `100 × 2 = 200` client requests on mount. |
| **1,000 students** | `mock-db.json` reaches ~1.19 MB; `/admin` fires `2,000` parallel HTTP calls (`admin/page.tsx:568-617`), tripping rate limits (`read` = 100 req/min/IP) and public RPC rate limits. |
| **10,000 students** | **[Architectural Estimate]** `pinList?pageLimit=1000` (`admin/students/route.ts:75`) silently truncates after 1,000 pins — **90% of students become invisible in `/admin`!** `mock-db.json` would exceed 11 MB per synchronous read/write. |
| **100,000 students** | **[Architectural Estimate]** Pinata `pinList` without pagination fails completely; public RPC endpoints (`rpc-amoy.polygon.technology`, `publicnode`) throttle bulk `getProfile()` calls; in-memory `rate-limit.ts` `Map` grows unboundedly if Upstash Redis is not configured. |
| **Multiple universities** | **[Confirmed Limitation]** Single `owner()` key (`SC-003`) creates an operational bottleneck and prevents parallel institutional verification. |
| **Simulated Dependency Failures** | Tested: (a) Default Amoy RPC failure -> `/api/admin/chain-status` returns HTTP 200 with raw `viem` error text; (b) Alchemy `/v2/demo` CORS block -> 97 browser console errors; (c) Serverless `mock-db.json` wipe -> Browser B loses all profiles (`Profile Not Found`). |
