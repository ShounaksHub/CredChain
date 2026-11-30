# Smart Contract Changes (`ProofIDRegistry.sol`)

**File:** `proofid-contracts/proofid-contracts/contracts/ProofIDRegistry.sol`

## Storage & Interface Changes
1. **Added `bytes32 verifiedProfileHash` to `struct Student`** (slot 5, shifting `createdAt`/`updatedAt` to slot 6).
2. **Added event `VerificationInvalidated(address indexed wallet, bytes32 previousVerifiedHash, bytes32 newProfileHash, uint40 invalidatedAt)`.**
3. **Updated `verifyStudent(address wallet)`:** Sets `student.isVerified = true` AND `student.verifiedProfileHash = student.profileHash`.
4. **Updated `removeVerification(address wallet)`:** Sets `student.isVerified = false` AND `student.verifiedProfileHash = bytes32(0)`.
5. **Updated `updateProfile(...)`:** If `student.isVerified || student.verifiedProfileHash != bytes32(0)`, resets both to `false`/`bytes32(0)` and emits `VerificationInvalidated`.
6. **Added view getters:** `isProfileVerified(address wallet)` and `getVerifiedProfileHash(address wallet)`.
7. **Updated `getProfile(address wallet)`:** Returns `_isCurrentlyVerified(student)` (`isVerified && profileHash != 0 && verifiedProfileHash == profileHash`).

## Deployment & Migration Note
- `ProofIDRegistry.sol` is non-upgradeable; **a fresh contract deployment is required** on Polygon Amoy (previous Amoy contract `0x724e3F...C23` had `totalProfiles: 0`).
- Historical verification records must never be auto-migrated or trusted without re-verifying against the current `profileHash`.
- Updated frontend ABI & config in `proofid/lib/contracts/config.ts`.
