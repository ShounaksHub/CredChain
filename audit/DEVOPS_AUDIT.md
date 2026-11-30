# Deployment & DevOps Audit

## 1. Environment & Build Verification
- **Lockfiles:** Both `proofid/package-lock.json` and `proofid-contracts/proofid-contracts/package-lock.json` installed deterministically via `npm ci` (`PASS`).
- **Production Build (`npm run build`):** `next build` (Turbopack) compiled all 17 static/dynamic pages in 5.2s + TypeScript in 12.9s (`PASS`), **even though `npx eslint .` fails with 4 errors and 44 warnings** (`FAIL`).
- **Contract Compilation & Local Deploy:** `hardhat compile` and `hardhat run scripts/deploy.ts --network hardhat` succeeded (`PASS`).
- **Live Deployment Verification:** No live Vercel URL is documented in `README.md`, `features_and_roadmap.md`, or `proofid/README.md` (commit `963a300`/`b96fe40` removed root Vercel config files). Live Amoy contract `0x724e3F47ecB973d10386e1cb82EF2EFc112D0C23` was verified read-only (`code.length = 8228`, `totalProfiles = 0`).

## 2. Configuration & Operational Gaps (`DEVOPS-001`)

| Area | Finding | Risk |
|---|---|---|
| **CI/CD Pipelines** | No `.github/workflows/` directory exists anywhere in `CredChain`. | Failing ESLint, security audits, and broken contract invariants merge unchecked. |
| **Frontend `.env.example`** | `proofid-contracts` has `.env.example`, but `proofid/` has **none** despite requiring `ADMIN_WALLET`, `PINATA_JWT`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`, and `RATE_LIMIT_*`. | Misconfigured deployments silently fall back to ephemeral `mock-db.json` and unconfigured `ADMIN_WALLET`. |
| **Contract Address Management** | `PROOFID_REGISTRY_ADDRESS` is hardcoded in `lib/contracts/config.ts:9-10`, while `chain-status/route.ts:42` still checks `"0xYOUR_DEPLOYED_CONTRACT_ADDRESS_HERE"`. | Requires code edits to switch between local Hardhat, Amoy testnet, and mainnet; dead placeholder check. |
| **Health Checks & Observability** | No `/api/health` endpoint, no structured logging, and no error monitoring (Sentry/OpenTelemetry). | Silent RPC failures (`API-CHAIN-01`) and mocked writes go undetected. |
| **Backup & Migrations** | No database or Pinata backup/rollback strategy; Ignition deployment artifacts are gitignored without committed address registry per chain. | Risk of lost deployment provenance and unrecoverable off-chain state. |
