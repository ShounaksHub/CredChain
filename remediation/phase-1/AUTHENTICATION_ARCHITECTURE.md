# Authentication Architecture (SIWE / EIP-4361)

See diagrams: [01-siwe-auth-flow.mmd](./diagrams/01-siwe-auth-flow.mmd) and [02-session-lifecycle.mmd](./diagrams/02-session-lifecycle.mmd).

## Endpoints
- `GET /api/auth/nonce`: Issues a 128-bit random hex nonce (`5 min` TTL) bound to the expected `domain`, `uri`, and `chainId`.
- `POST /api/auth/verify`: Enforces CSRF `Origin`/`Referer` check, validates EIP-4361 fields (`domain`, `uri`, `chainId`, `statement`, `issuedAt`, `expirationTime`), verifies EIP-191 signature (`viem.verifyMessage`), atomically consumes the nonce (`BEGIN IMMEDIATE DELETE`), rotates any existing session, and sets `credchain_session` (`HttpOnly`, `SameSite=Lax`, `Secure` in HTTPS/prod, `24h` TTL).
- `GET /api/auth/me`: Validates `credchain_session` cookie (returns `401` if absent/expired) and reconciles `ADMIN_WALLET` with `ProofIDRegistry.owner()`.
- `POST /api/auth/logout`: Enforces CSRF check, deletes server-side session record, and clears cookie.

## Wallet Switch & Admin Guard
- `WalletProvider` (`context/wallet-context.tsx`) compares connected `address` to `/api/auth/me`; if the user switches MetaMask accounts, it automatically calls `POST /api/auth/logout` to prevent cross-account session leakage.
- `app/admin/page.tsx` waits for `isCheckingAuth` to settle, prompts SIWE sign-in if unauthenticated, and redirects non-admins to `/unauthorized`.
