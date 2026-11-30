# Remaining Issues (Deferred to Phase 2+)

Per Phase 1 scope boundaries, the following issues from the baseline audit remain open for subsequent phases:

1. **`SC-002` (Critical):** Self-attestation model — `ProofIDRegistry` still uses a single `owner()` approval on the profile hash rather than institution-signed W3C Verifiable Credentials / EIP-712 attestations. (UI now honestly labels approval as `Registry Approved` and achievements as `(Self-reported)`.)
2. **`SC-003` (High):** Single `Ownable` owner across all universities & `renounceOwnership()` risk (multi-university `AccessControl` + Multisig deferred to Phase 2).
3. **`DATA-001` (Critical — Serverless Durability):** While local SQLite enforces atomic username/profile ownership, distributed serverless hosting (e.g., Vercel) still requires a managed PostgreSQL database + Pinata/IPFS migration in Phase 2.
4. **`DATA-002` (High):** Plaintext PII (`fullName`, `university`, `department`, `graduationYear`) is still written to `ProofIDRegistry.sol` storage and events.
5. **`SC-004` (Medium):** Unbounded on-chain string lengths and lack of `Revoked` vs `Pending` status enum.
6. **`UI-001` / `A11Y-001` / `PERF-001` / `DEVOPS-001`:** Visual/UX polish (invisible `whileInView` cards, sidebar `Settings` active pill, sticky bar overlap, transparent toasts, fake `QRPlaceholder`), WCAG 2.2 AA fixes (form `htmlFor` labels, footer `aria-label`s, badge contrast), Lighthouse bundle optimization, and GitHub Actions CI.
7. **Residual Dev/Transitive Dependencies:** 8 Moderate (`uuid` in MetaMask SDK) in `proofid`; 8 High dev-only in `proofid-contracts` (`hardhat@2.x`).
