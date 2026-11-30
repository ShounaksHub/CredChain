# Remaining Production Prerequisites

While Phase 2 is fully functional and verified against a local Hardhat node, SQLite WAL database, and local server-isolated key manager, the following infrastructure upgrades are required before public mainnet/testnet production deployment:

1. **Managed Institutional KMS / HSM:**
   - Replace `LocalServerKeyManager` (`proofid/lib/credentials/key-manager.ts`) with an enterprise KMS/HSM adapter (AWS KMS, GCP Cloud KMS, Azure Key Vault, or HashiCorp Vault) per institution.
2. **Managed Relational Database (PostgreSQL):**
   - Apply `proofid/db/migrations/001_phase2_schema.sql` to a managed PostgreSQL instance and wire a `pg` driver behind `proofid/lib/server/db.ts` (current `node:sqlite` WAL store requires `ALLOW_LOCAL_DB=1` when `NODE_ENV=production`).
3. **Distributed Rate Limiting (Upstash Redis):**
   - Configure `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` in production (already supported by `proofid/utils/rate-limit.ts`).
4. **Public Testnet / Mainnet Contract Deployment:**
   - Deploy `InstitutionRegistry.sol` and `CredentialRegistry.sol` to Polygon Amoy / Polygon PoS with a multisig governance address (`initialGovernance`) and non-zero `initialGovernanceDelay`.
5. **External Professional Smart Contract Audit:**
   - Conduct an independent third-party audit of `InstitutionRegistry.sol` and `CredentialRegistry.sol` prior to mainnet launch.
