# Architecture Audit

See visual diagrams:
- [01-system-architecture.mmd](./diagrams/01-system-architecture.mmd)
- [06-data-flow.mmd](./diagrams/06-data-flow.mmd)
- [07-trust-boundaries.mmd](./diagrams/07-trust-boundaries.mmd)

## 1. Documented vs Actual Architecture

| Layer | Documented (`README.md`) | Actual Codebase (`commit 1b945f7`) |
|---|---|---|
| **Frontend** | Next.js 16 (React 19) + Tailwind + Framer Motion + `wagmi`/`viem` | Implemented UI, but write hooks (`useCreateProfile`, `useUpdateProfile`, `useAdminActions`) are `setTimeout` mocks (`FUNC-001`) |
| **Smart Contract** | `ProofIDRegistry.sol` on Polygon Amoy (`0x724e3F...C23`) | Deployed on Amoy with `totalProfiles: 0`; never called by UI; `updateProfile()` fails to reset `isVerified` (`SC-001`) |
| **Off-Chain Storage** | Browser cache + IPFS roadmap / Pinata | `mock-db.json` + `localStorage` fallback when `PINATA_JWT` is unset (`DATA-001`); upload signature check disabled (`SEC-001`) |
| **Verification** | Institutional on-chain verification | `useProfile()` hardcodes `isVerified: true` and `isHashVerified: true` (`FUNC-001`) |

## 2. Structural Architectural Weaknesses

1. **Mocked Blockchain Layer Masked as Live On-Chain State:** End-to-end flows simulate transaction confirmations and display fabricated hashes (`0x123456...`), creating complete divergence between UI state, `localStorage`, `mock-db.json`, and Polygon Amoy.
2. **Broken Data Ownership & Pointer Architecture:** `ProofIDRegistry.sol` stores `profileHash` (`bytes32`) but NOT the IPFS CID, making it impossible to resolve a student's off-chain profile from the blockchain alone without CredChain's centralized API.
3. **Monolithic Single-Key Contract Governance:** `Ownable` grants global verify/revoke power to one key across all universities (`SC-003`).
4. **Synchronous File-Backed Mock Store (`mock-helper.ts`):** Uses `fs.readFileSync`/`writeFileSync` with O(N) scan and no locking (`ARCH-001`), plus ephemeral storage loss on serverless hosts (`DATA-001`).
5. **Coupled Client-Side Web3 Provider:** Wrapping `app/layout.tsx` in `<Web3Provider>` forces heavy Web3 dependencies onto static marketing and public verification pages (`PERF-001`).
