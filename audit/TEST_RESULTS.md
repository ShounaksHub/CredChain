# Execution & Test Results Log

## 1. Phase 2 — Build, Lint, Typecheck & Contract Execution

| Step | Command | Classification | Observed Summary |
|---|---|---|---|
| Contract `npm ci` | `npm ci` (`proofid-contracts`) | **PASS** | 595 packages installed cleanly |
| Frontend `npm ci` | `npm ci` (`proofid`) | **PASS** | 480 packages installed cleanly |
| Contract Compile | `npx hardhat compile` | **PASS** | 3 Solidity files compiled; 16 typings generated |
| Existing Contract Tests | `npx hardhat test` | **PASS** | 38 / 38 passing (asserts broken `SC-001` invariant) |
| Contract Coverage | `npx hardhat coverage` | **PASS** | 100% Stmts / 97.37% Branch / 100% Funcs / 100% Lines |
| Local Contract Deploy | `npx hardhat run scripts/deploy.ts --network hardhat` | **PASS** | Deployed to `0x5FbDB2315678afecb367f032d93F642f64180aa3` |
| Frontend ESLint | `npx eslint .` | **FAIL** | Exit 1: **4 errors, 44 warnings** (`footer.tsx`, `use-profile.ts`) |
| Frontend Typecheck | `npx tsc --noEmit` | **PASS** | Exit 0 (0 TypeScript errors) |
| Frontend Prod Build | `npm run build` | **PASS** | 17 static/dynamic routes built (Next 16.2.10 Turbopack) |
| Contract `npm audit` | `npm audit --json` | **FAIL (Vulns)** | 50 vulns (1 Critical, 17 High, 13 Moderate, 19 Low) |
| Frontend `npm audit` | `npm audit --json` | **FAIL (Vulns)** | 25 vulns (1 Critical, 8 High, 16 Moderate) |

## 2. Audit Test Suite Execution Summary

| Suite | Total Checks | Passed (Secure/Expected) | Confirmed Defects / Failures | Evidence File |
|---|---:|---:|---:|---|
| Contract Invariant, Gas & Fuzz | 12 | 6 (incl. 4 gas benchmarks) | **6** (`SC-001`, `SC-002`, `SC-003`, `DATA-002`, `SC-004`, `FUZZ-100`) | `audit/evidence/contract_audit_results.json` |
| API Security Audit | 10 | 4 (`401`/`403`/path traversal/IPFS roundtrip) | **6** (`SEC-001` x2, `SEC-002`, `SEC-003`, `SEC-005`, `SEC-006`, `API-CHAIN-01`) | `audit/evidence/api_security_results.json` |
| Playwright Functional & Portability | 10 (9 func + portability) | 3 (connect, non-admin redirect, kbd tab) | **7** (`FUNC-001` x2, `FUNC-002`, `FUNC-003`, `DATA-001`, `CODE-001` x2) | `audit/evidence/playwright_e2e_a11y_results.json` |
| Responsive Overflow Checks | 8 | 8 (`scrollWidth === innerWidth`) | 0 horizontal overflow (visual overlaps captured in PNGs) | `audit/evidence/playwright_e2e_a11y_results.json` |
| `axe-core` WCAG 2.2 AA Scans | 10 | 3 (`/404`, `/unauthorized`, `/admin`-redirect) | **7** (`label` Critical on `/profile/edit`, `color-contrast` Serious on `/dashboard`, `link-name` Serious x5) | `audit/evidence/playwright_e2e_a11y_results.json` |
| Lighthouse Performance Runs | 4 (3 on `/`, 1 on `/verify`) | 0 meeting perf threshold | **4** (`/` Perf 36, 32, 29; LCP 5.5–6.2s; 97 CORS console errors) | `audit/evidence/performance_results.json` |
