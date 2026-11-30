# Top 10 Critical & High-Impact Issues

1. **[SC-001 | Critical] Verified Status Survives Arbitrary Profile Edits (`ProofIDRegistry.sol:180-200`)**
   - `updateProfile(newProfileHash, newDepartment, newGraduationYear)` mutates the student's off-chain commitment, department, and graduation year without clearing `student.isVerified`. Confirmed via `INV-01-CONCERN-A` and 13 violations in `FUZZ-100`.
2. **[FUNC-001 | Critical] Mocked Contract Write Hooks & Fabricated Verification (`use-profile.ts:81-98,138`)**
   - `useCreateProfile`, `useUpdateProfile`, and `useAdminActions` simulate transactions via `setTimeout` and random `txHash` strings. `useProfile()` fabricates `isVerified: true` and `profileHash: "0x1234567890abcdef..."`, and hardcodes `isHashVerified: true`. Confirmed via Playwright (`FUNC-MOCK-AUTO-VERIFY`, `FUNC-TAMPER-DETECTION`) and Amoy `totalProfiles: 0`.
3. **[SEC-001 | Critical] Signature Verification Commented Out on `/api/ipfs/upload` (`upload/route.ts:63-67`)**
   - Any unauthenticated request with a valid 42-char address and dummy `0x`-hex `x-signature` receives HTTP 200 and overwrites any wallet's profile or hijacks any username in `mock-helper.ts:64`. Confirmed via `SEC-UPLOAD-01` and `SEC-UPLOAD-02`.
4. **[SC-002 | Critical] Self-Attestation Without Issuer Signatures or Per-Credential Verification (`ProofIDRegistry.sol:141-171`)**
   - Any wallet can self-declare `"Harvard University"` or copy another wallet's `profileHash` (`INV-05-CONCERN-D-SELF-ATTEST`). All self-entered achievements inherit the single `profile.isVerified` boolean (`app/u/[username]/page.tsx:149`).
5. **[DATA-001 | Critical] Non-Portable, Ephemeral Persistence (`mock-helper.ts`, `client.ts:81-132`)**
   - Profiles rely on local `mock-db.json` and Browser A `localStorage`. Simulating a serverless wipe breaks `/u/[username]` in Browser B (`"Profile Not Found"`), and clearing Browser A `localStorage` destroys the profile completely (`portabilityTest`).
6. **[FUNC-002 | High] Admin Portal Auth Guard Race Condition (`app/admin/page.tsx:473-515`)**
   - On mount, `walletAddress` is `undefined`, causing `isCheckingAdmin` to flip `false` while `isAdmin` is `false`. Once `wagmi` reconnects `isConnected = true`, the guard redirects even the configured `ADMIN_WALLET` to `/unauthorized` before `/api/auth/me` finishes (`annotated_admin_auth_race.png`).
7. **[SC-003 | High] Single Centralized Owner & Permanent `renounceOwnership()` Brick Risk (`ProofIDRegistry.sol:15,127`)**
   - One `Ownable` key controls verification across all universities globally (`INV-03-CONCERN-B-MULTI-UNI`), and calling `renounceOwnership()` permanently sets `owner()` to `address(0)`, irreversibly bricking all verification (`INV-06-RENOUNCE-BRICK`).
8. **[FUNC-003 | High] Public `/verify` Page Fails Without a Connected Wallet (`app/verify/page.tsx:24-27`)**
   - `/verify` takes no `?wallet=` or `?username=` parameter and reads `useAccount()`, showing `"No Profile Found: Connect your wallet and create a profile first"` to recruiters (`verify_unauthenticated_1366x768.png`).
9. **[DATA-002 | High] Permanent Public On-Chain PII Exposure (`ProofIDRegistry.sol:64-94`)**
   - `fullName`, `university`, `department`, `graduationYear`, and `walletAddress` are stored permanently on-chain and emitted in `ProfileCreated`/`ProfileUpdated` events with no deletion mechanism (`INV-04-CONCERN-C-PII`).
10. **[SEC-002 / SEC-003 | High] Replayable Admin Auth & Spoofable Rate Limiting (`utils/auth.ts:21-28`, `utils/rate-limit.ts`)**
    - Admin signatures lack single-use nonces and can be replayed for 5 minutes (`AUTH-REPLAY-01`). Rate limiting trusts client-supplied `x-forwarded-for`, allowing complete bypass (`SEC-RL-01`).
