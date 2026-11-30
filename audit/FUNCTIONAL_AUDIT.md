# Functional Audit & Workflow Test Matrix

**Test Environment:** Local production server (`next start -p 3098`), headless Google Chrome (Playwright), synthetic Hardhat wallet provider (`0x7099...79C8` student, `0xf39f...2266` admin).
**Evidence:** `audit/evidence/playwright_e2e_a11y_results.json`

---

## 1. Discovered User Roles

| Role | Intended Capability | Actual Implemented State |
|---|---|---|
| **Student** | Connect MetaMask, create/edit profile, anchor hash on Polygon Amoy, share `/u/[username]` | Partial/Mocked: uploads to local `mock-db.json` + `localStorage`; `createProfile`/`updateProfile` simulate tx with `setTimeout` |
| **University / Admin** | Access `/admin`, view pending students, call `verifyStudent` / `removeVerification` | Broken: `/admin` auth guard race redirects even `ADMIN_WALLET` to `/unauthorized`; `useAdminActions` is mocked (`setTimeout`) |
| **Recruiter / Public Visitor** | Open `/u/[username]` & `/verify` without a wallet, inspect authentic credentials | Broken: `/u/[username]` fails across browsers after server wipe (`DATA-001`) and fakes `Verified` status (`FUNC-001`); `/verify` requires connected wallet (`FUNC-003`) |
| **Unauthorized User** | Blocked from `/admin` and modifying others' profiles | Partial: `/admin` API returns 401/403, but `/api/ipfs/upload` allows unauthenticated hijacking (`SEC-001`) |

---

## 2. Complete Workflow & Failure Scenario Matrix

| Workflow / Scenario | Expected Behavior | Actual Tested Behavior | Status | Issue ID |
|---|---|---|---|---|
| Landing -> Connect MetaMask -> Redirect | Connect wallet and route to `/create-profile` or `/dashboard` | Connected synthetic wallet and navigated to `/create-profile` | **PASS** | — |
| Create Profile: Empty Form Submit | Show username validation toast | Native `required` on `#fullName` intercepted submit before `#username` toast ran | **FAIL** | `CODE-001` |
| Create Profile: Valid Submit | Upload JSON + write `ProofIDRegistry.createProfile` on-chain | Uploaded to `/api/ipfs/upload`; `useCreateProfile` ran 3.7s `setTimeout` fake tx; redirected to `/dashboard` | **PARTIAL (MOCKED)** | `FUNC-001` |
| Dashboard: Verification Status | New profile shows `Not Verified` until admin verifies | Fabricated `isVerified: true` & dummy `profileHash: 0x123456...` immediately | **FAIL** | `FUNC-001` |
| Edit Profile: Photo Upload | Upload avatar image | Displays `"Coming Soon"` toast | **NOT IMPLEMENTED** | `CODE-001` |
| Edit Profile: Sticky Bar & Layout | Submit bar stays clear of inputs | `sticky bottom-5` bar overlaps Department/Grad Year inputs when scrolling | **FAIL** | `UI-001` |
| Public Profile: Tamper Detection | Modifying `localStorage` JSON triggers `Data Integrity Failed` | Tampered `"Tampered MIT PhD"` still rendered green `Verified` badge (`isHashVerified` hardcoded `true`) | **FAIL** | `FUNC-001` |
| Public Profile: Cross-Browser Portability | Browser B resolves `/u/[username]` independently | Returned `"Profile Not Found"` after server wipe (`mock-db.json` deleted) | **FAIL** | `DATA-001` |
| Recruiter: `/verify` Without Wallet | Look up and verify student credential | Shows `"No Profile Found: Connect your wallet and create a profile first"` | **FAIL** | `FUNC-003` |
| Admin: Non-Admin Access | Redirect to `/unauthorized` | Redirected to `/unauthorized` (but leaked `.env.local` instructions) | **PARTIAL** | `SEC-005` |
| Admin: Legitimate Admin Access | Load student verification table | Auth guard race condition redirected `ADMIN_WALLET` to `/unauthorized` | **FAIL** | `FUNC-002` |
| Admin: Verify/Remove Action | Execute `verifyStudent` / `removeVerification` on-chain | `useAdminActions` uses `setTimeout` + random `txHash`; no on-chain tx | **FAIL (MOCKED)** | `FUNC-001` |
| Duplicate Username Check | Prevent claiming another user's username | Client checks `/api/ipfs/resolve-username`, but server `/api/ipfs/upload` allows overwrite (`SEC-001`) | **FAIL** | `SEC-001` |
| Wrong Network Handling | Show `WrongNetworkBanner` and disable submit | Implemented in `WrongNetworkBanner` & submit button `disabled={... \|\| isWrongNetwork}` | **PASS (Code)** | — |
| 404 & Unknown Username Routes | Render clean error pages | `/nonexistent-route-audit` renders custom 404; `/u/nonexistent_student_999` renders `Profile Not Found` | **PASS** | — |
| Certificate Upload / Account Recovery / Wallet Switching / Expiration | Documented/expected lifecycle features | Not implemented anywhere in frontend or contract | **MISSING** | `SC-002`, `SC-004` |
