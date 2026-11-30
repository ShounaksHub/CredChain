# Regression Test Report

## 1. Security & Contract Regression Matrix

| Test ID | Original Result | Expected Secure Result | Actual Result | Status | Evidence |
|---|---|---|---|---|---|
| `SEC-UPLOAD-01` | HTTP 200 bypass | HTTP 401 | HTTP 401 | **PASS** | `api_security_retest_results.json` |
| `SEC-UPLOAD-02` | HTTP 200 username hijack | HTTP 409 & owner unchanged | HTTP 409, owner unchanged | **PASS** | `api_security_retest_results.json` |
| `UPLOAD-CROSS-WALLET` | HTTP 200 | HTTP 403 | HTTP 403 | **PASS** | `api_security_retest_results.json` |
| `UPLOAD-CONCURRENT-USERNAME` | N/A | Exactly one 200, one 409 | `200,409` | **PASS** | `api_security_retest_results.json` |
| `AUTH-REPLAY-01` | HTTP 200 replay | HTTP 401 | HTTP 401 | **PASS** | `api_security_retest_results.json` |
| `SIWE-CONCURRENT-NONCE` | N/A | Exactly one 200, one 401 | `200,401` | **PASS** | `api_security_retest_results.json` |
| `SIWE-DOMAIN` / `CHAIN` / `MISMATCH` | N/A | HTTP 401 | HTTP 401 | **PASS** | `api_security_retest_results.json` |
| `CSRF-ORIGIN-01` | N/A | HTTP 403 | HTTP 403 | **PASS** | `api_security_retest_results.json` |
| `AUTH-ME-01` | HTTP 200 `{isAdmin:true}` | HTTP 401 | HTTP 401 | **PASS** | `api_security_retest_results.json` |
| `AUTHZ-ADMIN-01` | HTTP 401 | HTTP 401 | HTTP 401 | **PASS** | `api_security_retest_results.json` |
| `AUTHZ-ADMIN-02` | HTTP 403 | HTTP 403 | HTTP 403 | **PASS** | `api_security_retest_results.json` |
| `AUTHZ-ADMIN-OK` (Hardhat E2E) | Redirected to `/unauthorized` | HTTP 200 & table renders | Table renders `Alex E2E` | **PASS** | `e2e_results.json` (`E2E-04-ADMIN-AUTH`) |
| `AUTH-LOGOUT` | N/A | HTTP 401 after logout | HTTP 401 | **PASS** | `api_security_retest_results.json` |
| `SEC-RL-01` | 7x 200 with rotating XFF | 429 after limit (5) | `5x 200, 3x 429` | **PASS** | `ratelimit_prod_results.json` |
| `PROD-FAIL-CLOSED` | Silent mock fallback | Fails closed (`429/503/401`) | `nonce=429, upload=401` | **PASS** | `ratelimit_prod_results.json` |
| `INV-01-CONCERN-A` | `isVerified` stayed `true` | `isVerified` becomes `false` | `isVerified` became `false` | **PASS** | `logs/contracts_audit_recheck.log` |
| `FUZZ-100` | 13 violations | 0 violations | 0 violations | **PASS** | `logs/contracts_audit_recheck.log` |

## 2. Contract Unit, Invariant & Build Checks
- `npx hardhat test`: **42/42 PASS** (includes 1,000-iteration seeded invariant test with 0 violations).
- `npx eslint .`: **PASS** (0 errors, 27 warnings; down from 4 errors, 44 warnings).
- `npx tsc --noEmit`: **PASS** (0 errors).
- `npm run build`: **PASS** (20/20 routes built with Next.js `16.4.6`).

## 3. Local Hardhat + Playwright 11-Step E2E Results (`e2e_results.json`)
- **11 / 11 PASS** (`E2E-DEPLOY`, `E2E-01-CONNECT` through `E2E-10-LOGOUT`), with screenshots in `remediation/phase-1/screenshots/`.
