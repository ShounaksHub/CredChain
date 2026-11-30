# Database, Storage & Privacy Audit

## 1. Data Storage Lifecycle Mapping

| Data Category | Browser `localStorage` | Local Server (`mock-db.json`) | Pinata IPFS | Blockchain (`ProofIDRegistry.sol`) |
|---|---|---|---|---|
| **Full Profile JSON** (bio, skills, projects, achievements, socials) | `mock_profile_<wallet>` (`lib/ipfs/client.ts:84`) | Written when `PINATA_JWT` is unset (`mock-helper.ts:45-68`) | Written ONLY when `PINATA_JWT` is set (`upload/route.ts:89`) | **Never stored** (only `bytes32 profileHash`) |
| **Username -> Wallet Map** | `mock_username_<username>` (`client.ts:86`) | Written in `mock-db.json` array | Stored in Pinata `metadata.keyvalues` | **Never stored** |
| **Core Identity PII** (`fullName`, `university`, `department`, `graduationYear`) | Yes (inside JSON) | Yes (inside JSON) | Yes (inside public IPFS JSON) | Yes — plaintext in storage + `ProfileCreated` / `ProfileUpdated` events (intended; currently mocked in UI) |
| **Uploaded Certificates / Photos** | N/A | N/A | N/A | N/A (`Upload photo` is a `"Coming Soon"` stub) |

---

## 2. Mandatory Portability Test Results (`audit/evidence/playwright_e2e_a11y_results.json`)

Executed step-by-step against the local production server (`next start -p 3098`):

| Step | Action | Observed Result |
|---|---|---|
| 1 | Create synthetic student profile `@audit_student` (`Alex Synthetic`) in Browser A | Succeeded; written to Browser A `localStorage` and server `mock-db.json` |
| 2 | Open `/u/audit_student` in Browser B (fresh context, no wallet, empty `localStorage`) while `mock-db.json` exists | Profile rendered (`profileVisible: true`) and falsely showed `Verified on-chain` (`showsVerifiedBadge: true`) |
| 3 | Delete server `mock-db.json` (simulating Vercel serverless lambda cold start / ephemeral disk wipe) and reload Browser B | **FAILED:** Browser B rendered **`Profile Not Found`** (`profileVisible: false, showsNotFound: true`, see `audit/screenshots/portability_browserB_after_wipe.png`) |
| 4 | Reload Browser A (with `mock-db.json` deleted) | Still visible ONLY via Browser A's `localStorage` fallback (`browserA_before_localStorage_clear: true`) |
| 5 | Clear Browser A `localStorage` and reload `/u/audit_student` | **PERMANENT DATA LOSS:** Browser A also rendered **`Profile Not Found`** (`browserA_after_localStorage_clear: true`) |

---

## 3. Data Integrity, Consistency & Concurrency Defects
- **Three-way Desynchronization:** `localStorage`, `mock-db.json`, and Polygon Amoy (`totalProfiles: 0`) are disconnected. `useProfile()` reads `localStorage` first (`client.ts:104-132`), masking server/IPFS updates or tampering.
- **No Concurrency Locking (`mock-helper.ts:23-68`):** Synchronous `readMockDb()` + `writeMockDb()` suffers lost updates under concurrent writes.
- **CID Regex Mismatch (`client.ts:113,145`):** `QmMockIPFSGatewayHash...` (~29 chars) fails the 46-char CIDv0 regex, misrouting CID lookups to `/api/ipfs/resolve-username`.

---

## 4. Technical Privacy Findings (DPDP Act & GDPR Considerations)

*Note: This section identifies technical privacy architecture gaps; formal legal compliance requires qualified legal counsel.*

1. **Right to Erasure / Deletion (GDPR Art. 17 / India DPDP Act Sec. 12):** Plaintext `fullName`, `university`, `department`, `graduationYear`, and `walletAddress` are designed to be permanently stored on a public ledger (`ProofIDRegistry.sol:64-94`) with no deletion or unpinning mechanism. Public Pinata IPFS JSON is similarly immutable and publicly readable by CID.
2. **Data Minimization:** Full names, institutions, and graduation years do not need to be stored in plaintext on-chain; salted commitments or off-chain signed credentials eliminate public PII exposure.
3. **Consent & Retention:** There is no privacy notice, consent capture, or retention/erasure workflow before writing user data to public IPFS or blockchain logs.
4. **Logs:** API routes do not log full student profile PII, though `/api/admin/chain-status` returns raw RPC request payloads/errors in HTTP 200 JSON responses.

See diagrams: [06-data-flow.mmd](./diagrams/06-data-flow.mmd) and [07-trust-boundaries.mmd](./diagrams/07-trust-boundaries.mmd).
