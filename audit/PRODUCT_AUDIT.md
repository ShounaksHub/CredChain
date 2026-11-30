# Product & Business Logic Audit

## 1. Stakeholder Assessment

| Stakeholder | Real-World Need | CredChain Reality | Adoption Verdict |
|---|---|---|---|
| **Students** | Easy, portable proof of degrees/skills shared via link/QR without losing access if a device breaks. | Requires MetaMask + Polygon POL gas (if un-mocked); `localStorage` profiles vanish across browsers (`DATA-001`); `QRPlaceholder` doesn't scan (`CODE-001`); photo upload is a stub. | **High Friction / Unusable** |
| **Universities** | Independent control to issue, sign, update, and revoke specific degrees/transcripts with institutional branding and compliance. | Zero institutional onboarding; single global `owner()` key (`SC-003`); no degree-level issuance or expiration; `/admin` auth guard locks out even `ADMIN_WALLET` (`FUNC-002`). | **Non-Viable** |
| **Employers / Recruiters** | Instant, wallet-free verification of whether a candidate's degree or award was genuinely issued and unmodified. | `/verify` requires connecting a wallet (`FUNC-003`); `/u/[username]` displays `"Verified on-chain"` with a dummy hash even when tampered (`FUNC-001`); verified students can alter claims post-verification (`SC-001`). | **Untrustworthy** |

## 2. Demo-Only vs Real Product Features
- **Impressive in demos, misleading in practice:** Holographic tilting `CredentialCard` with pseudo-random `QRPlaceholder`, `"Verified on-chain"` green badges fabricated client-side, and `setTimeout` `"Transaction confirmed!"` modals.
- **Missing MVP essentials:** Durable shared database/IPFS pinning, authentic institutional signatures per credential, wallet-free verification lookup on `/verify`, revocation vs pending state separation, and account/key recovery.
- **Missing enterprise essentials:** Multi-tenant university issuer registry, SIS/registrar API integration, W3C Verifiable Credentials / OpenBadges 3.0 interoperability, and DPDP/GDPR data deletion workflows.
