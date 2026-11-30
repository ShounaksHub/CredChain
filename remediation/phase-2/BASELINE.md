# Phase 2 Baseline Report

- **Repository:** `https://github.com/ShounaksHub/CredChain.git`
- **Git Commit:** `1b945f7f5be8737bc0cda029b7943337ac7344a2` (with local Phase 1 remediation modifications)
- **Date:** 2026-11-30
- **Environment:**
  - OS: Windows
  - Node.js: `v24.18.0` (native `node:sqlite` `DatabaseSync` available)
  - Docker: `Docker version 29.7.2, build a7dcaa6`
  - Playwright Chromium: installed in `audit/test-scripts/node_modules` + system Chrome at `C:\Program Files\Google\Chrome\Application\chrome.exe`

## Baseline Check Results

| Check | Command | Result | Log |
|---|---|---|---|
| Smart contract tests | `npx hardhat test` (`proofid-contracts/proofid-contracts`) | **PASS** (42/42 tests, including 1,000-iteration seeded invariant test) | `remediation/phase-2/logs/baseline.log` |
| Frontend lint | `npx eslint .` (`proofid`) | **PASS** (0 errors, 27 warnings) | `remediation/phase-2/logs/baseline.log` |
| TypeScript check | `npx tsc --noEmit` (`proofid`) | **PASS** (0 errors) | `remediation/phase-2/logs/baseline.log` |
| `jose` package lookup | `npm view jose version` | `6.2.18` | `remediation/phase-2/logs/phase1-regression-baseline.log` |

> Note: Phase 1 standalone `.mjs` scripts under `remediation/phase-1/evidence/` use relative `../../../proofid` resolution; Phase 2 will include a fresh, path-independent regression runner that re-verifies all Phase 1 security controls alongside Phase 2 checks.
