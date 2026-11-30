# Phase 1 Architecture & Security Decisions

1. **Verification Integrity Binding (`SC-001`):**
   - `ProofIDRegistry.sol` will store `bytes32 verifiedProfileHash` alongside `bool isVerified` (and `bool exists` / `profileHash`).
   - `verifyStudent(address wallet)` sets `isVerified = true` and `verifiedProfileHash = student.profileHash`.
   - `updateProfile(bytes32 newProfileHash, ...)` sets `isVerified = false` and `verifiedProfileHash = bytes32(0)` whenever a verified student updates their profile, emitting `VerificationInvalidated(wallet, previousHash, newHash, timestamp)`.
   - `getProfile()` and `isCurrentlyVerified(address wallet)` return `verified = student.isVerified && student.verifiedProfileHash == student.profileHash && student.profileHash != bytes32(0)`. Even if a historical hash is resubmitted, because `verifiedProfileHash` was cleared to `bytes32(0)` on update, historical verification is never auto-restored.

2. **Atomic Local Storage & Session/Nonce Store (`SEC-001`, `SEC-002`, `SEC-003`):**
   - Use Node's built-in `node:sqlite` (`DatabaseSync`) in `WAL` mode with `UNIQUE` constraints and `BEGIN IMMEDIATE` transactions for local/single-instance atomic nonce consumption, session management, username reservation, profile persistence, and bounded rate-limiting — avoiding new external DB dependencies while supporting Upstash Redis when configured for distributed production.
   - Production mode (`NODE_ENV === "production"` without `ALLOW_LOCAL_DB=1` and without `PINATA_JWT` / `UPSTASH_REDIS_REST_URL`) will explicitly fail closed on security-sensitive write/auth operations rather than silently falling back to insecure mocks.

3. **SIWE Authentication (`SEC-002`, `SEC-005`):**
   - Implement EIP-4361 Sign-In with Ethereum via `/api/auth/nonce`, `/api/auth/verify`, `/api/auth/me`, `/api/auth/logout`.
   - Sessions stored server-side with `HttpOnly`, `SameSite=Lax` (or `Strict` with `Origin`/`Referer` CSRF check on all state-changing `POST`/`PUT`/`DELETE` routes), `Secure` in HTTPS/production, and rotated on login / wallet switch.

4. **Contract Configuration Separation (`Task 8`):**
   - Support `NEXT_PUBLIC_PROOFID_REGISTRY_ADDRESS`, `NEXT_PUBLIC_CHAIN_ID` (`31337` for local Hardhat, `80002` for Polygon Amoy), and `NEXT_PUBLIC_RPC_URL` / server `RPC_URL`, keeping Polygon Amoy as default when env vars are unset while allowing clean isolated local Hardhat execution.
