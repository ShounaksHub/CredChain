# Production Deployment Requirements (Blockers & Prerequisites)

CredChain is **NOT yet production-ready** until the following infrastructure and Phase 2 items are provisioned:

1. **Redeploy `ProofIDRegistry.sol`:** The updated contract (`verifiedProfileHash` binding) must be deployed to Polygon Amoy (or mainnet) with `NEXT_PUBLIC_PROOFID_REGISTRY_ADDRESS` updated to the new address.
2. **Provision Durable IPFS / Database (`PINATA_JWT`):** In `NODE_ENV=production` without `ALLOW_LOCAL_DB=1`, local SQLite profile fallback is intentionally disabled. `PINATA_JWT` (and ideally a persistent PostgreSQL database in Phase 2) must be configured.
3. **Provision Upstash Redis (`UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`):** Required for distributed rate limiting and multi-instance production session/nonce storage (local SQLite store is single-node only).
4. **Configure `ADMIN_WALLET` & `RPC_URL`:** `ADMIN_WALLET` must match the deployed `ProofIDRegistry.owner()` address.
5. **HTTPS Termination:** `credchain_session` sets `Secure: true` in production (`ALLOW_INSECURE_LOCAL_COOKIE` must remain unset).
