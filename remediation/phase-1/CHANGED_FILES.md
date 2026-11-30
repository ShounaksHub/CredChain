# Changed Files Inventory

## Modified Files
- `proofid-contracts/proofid-contracts/contracts/ProofIDRegistry.sol`
- `proofid-contracts/proofid-contracts/test/ProofIDRegistry.test.ts`
- `proofid-contracts/proofid-contracts/package-lock.json`
- `proofid/package.json` & `proofid/package-lock.json`
- `proofid/next.config.ts`
- `proofid/lib/contracts/config.ts`
- `proofid/lib/web3/chains.ts` & `proofid/lib/web3/wagmi-config.ts`
- `proofid/lib/ipfs/client.ts`
- `proofid/utils/rate-limit.ts` & `proofid/utils/validation.ts`
- `proofid/context/wallet-context.tsx`
- `proofid/hooks/contracts/use-create-profile.ts`
- `proofid/hooks/contracts/use-update-profile.ts`
- `proofid/hooks/contracts/use-admin-actions.ts`
- `proofid/hooks/contracts/use-profile.ts`
- `proofid/hooks/contracts/use-profile-exists.ts`
- `proofid/hooks/contracts/use-resolve-username.ts`
- `proofid/hooks/contracts/use-verification.ts`
- `proofid/app/api/auth/me/route.ts`
- `proofid/app/api/admin/students/route.ts`
- `proofid/app/api/admin/chain-status/route.ts`
- `proofid/app/api/ipfs/upload/route.ts`
- `proofid/app/api/ipfs/resolve-username/route.ts`
- `proofid/app/api/ipfs/resolve-wallet/route.ts`
- `proofid/app/api/ipfs/cat/route.ts`
- `proofid/app/create-profile/page.tsx`
- `proofid/app/profile/edit/page.tsx`
- `proofid/app/dashboard/page.tsx`
- `proofid/app/u/[username]/page.tsx`
- `proofid/app/verify/page.tsx`
- `proofid/app/admin/page.tsx`
- `proofid/app/unauthorized/page.tsx`
- `proofid/components/dashboard/wallet-card.tsx`
- `proofid/components/layout/footer.tsx`

## Created Application & Config Files
- `proofid/lib/server/store.ts` (atomic `node:sqlite` nonce/session/profile/rate-limit store)
- `proofid/lib/server/siwe.ts` (EIP-4361 parser & verifier)
- `proofid/lib/server/csrf.ts` (origin check, session cookie helpers, sanitized errors)
- `proofid/lib/server/chain-admin.ts` (server RPC client & contract `owner()` reconciliation)
- `proofid/lib/auth/client.ts` (client SIWE challenge/verify/logout helpers)
- `proofid/app/api/auth/nonce/route.ts`
- `proofid/app/api/auth/verify/route.ts`
- `proofid/app/api/auth/logout/route.ts`
- `proofid/types/node-sqlite.d.ts`
- `proofid/.env.example`

## Created Remediation Artifacts
- `remediation/phase-1/` (all reports, `test-results.json`, `diagrams/`, `screenshots/`, `evidence/`, `logs/`)
