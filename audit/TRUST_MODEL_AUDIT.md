# Decentralization & Trust Model Audit

## 1. Is Blockchain Actually Necessary in the Current Design?

**Verdict:** In its current implementation, **no — blockchain provides neither decentralization nor authentic credential verification**, while imposing wallet/gas UX barriers and permanent PII privacy risks.

### Component Decentralization Assessment

| Component | Claimed | Actual Implementation | Single Point of Failure? |
|---|---|---|---|
| **Frontend UI** | Web3 dApp | Centralized Next.js App Router (`proofid/`) | Yes (if down, `/u/[username]` links fail) |
| **API & Auth** | Wallet-native | Centralized Next.js API routes (`/api/ipfs/*`, `/api/admin/*`) | Yes (upload, lookup, admin list fail) |
| **Off-Chain Storage** | IPFS | `mock-db.json` + `localStorage` by default; optional single Pinata account via `PINATA_JWT` | Yes (server wipe loses all profiles) |
| **Username Index** | Decentralized handle | `mock-db.json` / Pinata metadata keyvalues / `localStorage` | Yes (cannot resolve `@username` without CredChain API) |
| **Verification Authority** | Institutional | Single `Ownable` EOA (`owner()`), and UI currently mocks verification (`FUNC-001`) | Yes (compromised or renounced key breaks entire trust model) |
| **RPC Connectivity** | Polygon Amoy | Hardcoded public RPC URLs (Alchemy `/v2/demo` fails CORS; `rpc-amoy.polygon.technology` failed) | Yes (read-only checks fail when RPCs throttle) |

---

## 2. Critical Trust Questions Answered

1. **What happens if the frontend disappears?** Users lose `/create-profile`, `/dashboard`, `/u/[username]`, `/verify`, and `/admin`. Because usernames are not stored on-chain and UI writes are mocked, no profiles even exist on-chain (`totalProfiles: 0` on Amoy).
2. **What happens if the backend shuts down?** `/api/ipfs/upload`, `/api/ipfs/resolve-username`, `/api/ipfs/resolve-wallet`, `/api/admin/students`, and `/api/auth/me` all stop working. Only raw `getProfile(wallet)` via RPC remains — which yields only a `bytes32 profileHash` and self-reported `fullName`/`university` without any off-chain JSON pointer (`cid` is NOT stored on-chain!).
3. **Can credentials be verified independently of CredChain?** **No.** Even if `createProfile()` were un-mocked, the contract does NOT store an IPFS CID — only `profileHash`. Without CredChain's Pinata keyvalues/API, a third party given only a wallet address cannot locate the off-chain JSON to verify the hash!
4. **Can a university independently issue credentials?** **No.** Universities have zero on-chain identities or issuer keys; only the single `ProofIDRegistry.owner()` can call `verifyStudent`.
5. **Can a recruiter verify credentials without trusting the platform?** **No.** Recruiters must trust CredChain's frontend (`useProfile()` currently fabricates `isVerified: true`), CredChain's API (`resolve-username`), and CredChain's single `owner()` key.
6. **Who ultimately decides whether a credential is genuine?** Currently, **client-side mock fallback code** (`isVerified: true`), and in the contract design, **a single platform/admin EOA key**, NOT the issuing university.
7. **What happens if an institution issues fraudulent credentials or stops operating?** There is no multi-institution isolation, no institutional key rotation/revocation, and no way to distinguish a revoked institution from an active one.
8. **Can users migrate identity or recover from compromised keys?** **No.** `createProfile` allows one profile per wallet forever (`ProfileAlreadyExists`), with no key rotation, social recovery, or identity migration.
9. **Does blockchain offer meaningful advantages over a conventional signed credential database here?** **Not as currently designed.** A conventional PostgreSQL database storing **university-signed JSON/JWT credentials** (using Ed25519 / ES256 / DIDs) would be faster, free for students, GDPR-deletable, and cryptographically verifiable offline — whereas CredChain's current contract only stores mutable self-submitted hashes gated by one centralized admin boolean.

---

## 3. Recommended Architectural Alternatives

| Requirement | Recommended Standard / Pattern | Why It Solves an Identified Problem |
|---|---|---|
| Independent institutional issuance | **W3C Verifiable Credentials (VC Data Model 2.0)** + **DIDs** (`did:web` for universities, `did:key`/`did:pkh` for holders) | Lets universities sign individual degrees/achievements directly; employers verify signatures offline without trusting CredChain's server |
| Privacy & GDPR/DPDP erasure | **Off-chain VC storage + selective disclosure (SD-JWT)** | Zero PII on-chain; students reveal only required claims to employers |
| Tamper-evident revocation | **W3C Bitstring Status List** or **minimal on-chain revocation registry / EAS** | Separates credential issuance from revocation without storing student names on-chain |
| Multi-institution governance | **OpenZeppelin `AccessControl` + Multisig (Safe)** scoped per institution | Eliminates single-owner risk (`SC-003`) |

See diagrams: [07-trust-boundaries.mmd](./diagrams/07-trust-boundaries.mmd) and [08-centralization-dependencies.mmd](./diagrams/08-centralization-dependencies.mmd).
