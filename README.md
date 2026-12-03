<div align="center">
  <img src="docs/assets/hero-banner.svg" alt="CredChain / ProofID Hero Banner" width="100%" />

  <br />
  <br />

  <p>
    <img src="https://img.shields.io/badge/Next.js-16.4-black?style=for-the-badge&logo=next.js" alt="Next.js 16" />
    <img src="https://img.shields.io/badge/Solidity-0.8.24-363636?style=for-the-badge&logo=solidity" alt="Solidity 0.8.24" />
    <img src="https://img.shields.io/badge/W3C_VC-2.0_EdDSA-10b981?style=for-the-badge" alt="W3C VC 2.0" />
    <img src="https://img.shields.io/badge/Contract_Tests-48%2F48_Passing-10b981?style=for-the-badge" alt="48/48 Contract Tests" />
    <img src="https://img.shields.io/badge/E2E_Suite-20%2F20_Passing-38bdf8?style=for-the-badge" alt="20/20 E2E Suite" />
  </p>

  <p>
    <a href="#-live-walkthrough">Walkthrough</a> •
    <a href="#-trust-architecture">Trust Architecture</a> •
    <a href="#-real-ui-captures">UI Captures</a> •
    <a href="#-quick-start">Quick Start</a> •
    <a href="#-offline-cli-verifier">Offline Verifier</a>
  </p>
</div>

---

## 🎯 Why CredChain?

Paper transcripts take days. PDFs are trivial to edit. Self-reported profiles aren't academic proof.

**CredChain (ProofID)** separates **identity**, **academic authority**, and **verification** cleanly:

> **Students** own & share their credentials. **Universities** cryptographically sign them. **Blockchains** anchor trust & revocation status with zero plaintext PII. **Employers** verify everything **wallet-free**.

---

## 🎬 Live Walkthrough

Real browser captures from the end-to-end Playwright + Hardhat test suite:

<div align="center">
  <img src="docs/assets/credchain-walkthrough.gif" alt="CredChain Real UI Walkthrough" width="90%" />
</div>

---

## 🔐 Trust Architecture

<div align="center">
  <img src="docs/assets/trust-flow.svg" alt="CredChain Animated Trust Architecture" width="100%" />
</div>

| Layer | Component | Responsibility |
| :--- | :--- | :--- |
| **Governance** | [`InstitutionRegistry.sol`](proofid-contracts/proofid-contracts/contracts/InstitutionRegistry.sol) & `/governance` | 2-step `AccessControlDefaultAdminRules` registers & activates/suspends institutions. **Cannot forge or issue degrees.** |
| **University Portal** | `/institution` & [`vc-jose.ts`](proofid/lib/credentials/vc-jose.ts) | Institution Admins manage issuers & `EdDSA` / `ES256` keys (with rotation & compromise isolation). Issuers sign **W3C VC 2.0 (`application/vc+jwt`)**. |
| **Zero-PII Anchor** | [`CredentialRegistry.sol`](proofid-contracts/proofid-contracts/contracts/CredentialRegistry.sol) | Stores only opaque `bytes32` IDs, salted `keccak256` commitments, key IDs, expiration, replacement chains, and revocation status. **No student names or grades on-chain.** |
| **Student Wallet** | `/dashboard` & `/credentials` | Separates institution-issued W3C VCs from self-reported legacy v1 profiles. Export `.vc.json` or create/revoke share links (`shr_...`). |
| **Public Verifier** | `/verify` & `/api/verify` | **Wallet-free** verification by share link, credential ID, or uploaded `.vc.json` / `.jwt`, returning 10 distinct cryptographic & status outcomes. |

---

## 📸 Real UI Captures

<table>
  <tr>
    <td width="50%" align="center">
      <img src="remediation/phase-2/screenshots/verify-valid.png" alt="Wallet-Free Valid Credential Verification" />
      <br />
      <sub><strong>Wallet-Free Verification (<code>VALID</code>)</strong> — JWS signature, key validity at anchor, and on-chain commitment verified.</sub>
    </td>
    <td width="50%" align="center">
      <img src="remediation/phase-2/screenshots/verify-legacy-warning.png" alt="Legacy v1 Profile Separation Warning" />
      <br />
      <sub><strong>Legacy v1 Separation</strong> — Self-reported profiles are explicitly distinguished from university-issued credentials.</sub>
    </td>
  </tr>
</table>

---

## 🚀 Quick Start

### Prerequisites
- **Node.js v20+** (tested on `v24.18.0` using built-in `node:sqlite`)
- **npm**

### 1. Clone & Compile Smart Contracts
```bash
git clone https://github.com/ShounaksHub/CredChain.git
cd CredChain/proofid-contracts/proofid-contracts
npm install
npx hardhat test
```
*Runs 48 tests across `ProofIDRegistry`, `InstitutionRegistry`, and `CredentialRegistry`, including two 1,000-iteration seeded randomized invariant suites.*

### 2. Run the Web App (`/proofid`)
```bash
cd ../../proofid
npm install
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) (or jump straight to `/verify`, `/credentials`, `/institution`, or `/governance`).

---

## 🖥️ Offline CLI Verifier

Employers and auditors can check the signature and JWT time claims of an exported `.vc.json` credential offline against a trusted university public JWK. The CLI does not query the blockchain, verify the institution's current authorization, check revocation or replacement status, or compare the on-chain commitment. Use the online verifier for those checks; obtain the public key through a trusted channel.

```bash
cd proofid
node scripts/verify-credential-cli.mjs \
  --vc ../remediation/phase-2/sample-credentials/mit-alice-bs.vc.json \
  --jwk ../remediation/phase-2/sample-credentials/mit-public-jwk.json
```

---

## 📚 Audit & Remediation Reports

- **Initial End-to-End Audit:** [`audit/`](audit/EXECUTIVE_SUMMARY.md)
- **Phase 1 Security Remediation:** [`remediation/phase-1/`](remediation/phase-1/IMPLEMENTATION_REPORT.md) (SIWE auth, single-use nonces, CSRF, atomic SQLite store, real `wagmi`/`viem` transactions)
- **Phase 2 Credential Trust Architecture:** [`remediation/phase-2/`](remediation/phase-2/PHASE_2_ARCHITECTURE_SUMMARY.md) & [`TEST_REPORT.md`](remediation/phase-2/TEST_REPORT.md)
