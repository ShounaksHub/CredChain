# Smart Contract Security Audit — `ProofIDRegistry.sol`

**Contract:** `proofid-contracts/proofid-contracts/contracts/ProofIDRegistry.sol` (307 lines, Solidity `^0.8.24`, OpenZeppelin `Ownable` v5.6.1)
**Hardhat Config:** `optimizer: enabled (runs: 200)`, `viaIR: true`, `evm target: paris`
**Deployed Address Referenced in Frontend:** `0x724e3F47ecB973d10386e1cb82EF2EFc112D0C23` (Polygon Amoy; read-only check via `publicnode` RPC: `code.length = 8228`, `totalProfiles = 0`)

---

## 1. Execution & Static/Dynamic Test Results

| Check | Command | Result | Notes |
|---|---|---|---|
| Compile | `npx hardhat compile` | **PASS** | 3 Solidity files compiled, 16 TypeChain typings generated |
| Existing Unit Tests | `npx hardhat test` | **PASS (38/38)** | Note: Test at `ProofIDRegistry.test.ts:397-405` asserts the broken invariant (`keeps verification status through profile updates`) |
| Coverage | `npx hardhat coverage` | **PASS** | 100% Stmts, 97.37% Branch, 100% Funcs, 100% Lines |
| Local Deploy | `npx hardhat run scripts/deploy.ts --network hardhat` | **PASS** | Deployed to `0x5FbDB2315678afecb367f032d93F642f64180aa3` |
| Isolated Invariant & Fuzz Suite | `npx hardhat run ../../audit/test-scripts/contract-audit.ts --network hardhat` | **6 CONFIRMED VULNS** | Tested Concerns A–E, gas usage, unbounded strings, and 100-iteration fuzzing |
| Slither / Foundry | — | **NOT TESTED** | Neither `slither` nor `forge` is installed in the local Windows environment |

### Measured Gas Profile (`audit/evidence/contract_audit_results.json`)
- Contract deployment (`GAS-DEPLOY`): **968,984 gas**
- `createProfile` standard inputs (`GAS-CREATE`): **185,939 gas**
- `updateProfile` (`INV-01-CONCERN-A`): **46,556 gas**
- `verifyStudent` (`GAS-VERIFY`): **31,065 gas**
- `removeVerification` (`GAS-REMOVE-VERIFY`): **31,116 gas**
- `createProfile` with 3× 5,000-byte strings (`INV-07-UNBOUNDED-STRINGS`): **10,949,393 gas**

---

## 2. Independent Verification of Concerns A–E

### Concern A — Verification Integrity (`SC-001`, Critical)
- **Hypothesis:** Can a verified student edit profile information while retaining verified status?
- **Verification:** **CONFIRMED.** Verification (`isVerified`) is a boolean on `Student` keyed solely by `walletAddress` (`mapping(address => Student) private _students`, line 78), NOT bound to `profileHash` or a snapshot version.
- **Reproducible Result (`INV-01-CONCERN-A` & `FUZZ-100`):** After `owner` called `verifyStudent(studentA)`, `studentA` called `updateProfile(hashFraudV2, "Quantum PhD", 2025)`. `getProfile(studentA).verified` remained `true` across all 13 verified-update cases in the 100-iteration fuzz run.

### Concern B — Centralized Ownership (`SC-003`, High)
- **Hypothesis:** Does a single contract owner control the entire verification system without institutional isolation?
- **Verification:** **CONFIRMED.** `ProofIDRegistry is Ownable` (line 15) grants global `verifyStudent` (line 206) and `removeVerification` (line 217) powers exclusively to `owner()`.
- **Consequences Tested:**
  - *Multi-university isolation (`INV-03-CONCERN-B-MULTI-UNI`):* An independent university wallet cannot verify students claiming to belong to its institution.
  - *Lost/renounced owner key (`INV-06-RENOUNCE-BRICK`):* Calling inherited `renounceOwnership()` sets `owner()` to `0x0000000000000000000000000000000000000000`, permanently bricking verification and revocation.
  - *Single-step transfer:* Inherited `transferOwnership` (not `Ownable2Step`) risks permanent loss on typo.

### Concern C — On-Chain Personal Information (`DATA-002`, High)
- **Hypothesis:** Does personal information remain publicly recoverable on-chain?
- **Verification:** **CONFIRMED (`INV-04-CONCERN-C-PII`).** `createProfile` writes `walletAddress`, `fullName`, `university`, `department`, `graduationYear`, and `profileHash` to storage and emits `ProfileCreated(wallet, fullName, university, profileHash, createdAt)` (lines 88–94). `updateProfile` emits `ProfileUpdated(wallet, profileHash, department, graduationYear, updatedAt)` (lines 97–103). No deletion function exists, and event logs/calldata are permanently immutable.

### Concern D — Credential Authenticity (`SC-002`, Critical)
- **Hypothesis:** Does the blockchain prove credential authenticity or merely self-submission?
- **Verification:** **CONFIRMED (`INV-05-CONCERN-D-SELF-ATTEST`).** Any wallet can call `createProfile("Fake Dean", "Harvard University", "Law", 2024, hashV1)`, even duplicating another student's `profileHash` (`0xa5253ed9046a...`). There is zero EIP-712 issuer signature check, zero university allowlist, and zero hash-uniqueness check.

### Concern E — Credential Lifecycle (`SC-004`, Medium)
- **Findings:**
  - No credential expiration timestamp or renewal flow.
  - `removeVerification` resets `isVerified` to `false`, making a **revoked** student indistinguishable from a **never-verified pending** student.
  - Neither `verifyStudent` nor `removeVerification` checks current state before mutating and emitting `StudentVerified` / `VerificationRemoved`, allowing duplicate event spam.
  - `updateProfile` checks `newDepartment` and `newGraduationYear` inline instead of sharing a helper with `_validateProfileInputs`.

---

## 3. Security Checklist Summary

| Check | Status | Details |
|---|---|---|
| Reentrancy | Safe | No external ETH transfers or external contract calls |
| Integer Overflow/Underflow | Safe | Solidity `0.8.24`; `unchecked { ++totalProfiles; }` cannot overflow 256-bit uint in practice; `uint40(block.timestamp)` safe until year 36,812 |
| Access Control (`verifyStudent`/`removeVerification`) | Flawed Design | `onlyOwner` blocks strangers (`INV-02-UNAUTH-VERIFY` passed), but lacks institutional scoping and 2-step/multisig safety |
| Unbounded Loops | Safe | No arrays or loops in contract |
| Input Bounds (`SC-004`) | Weak | Strings (`fullName`, `university`, `department`) have zero upper length bound (`10.95M` gas test) |
| Dead Code | Present | `error NotProfileOwner(address caller, address owner);` (line 43) is never used |
| Invariant: Unauthorized cannot verify/revoke | **PASS** | `OwnableUnauthorizedAccount` reverts |
| Invariant: Modified credential cannot stay verified | **FAIL (`SC-001`)** | `isVerified` persists through `updateProfile` |
| Invariant: Revoked distinguishable from pending | **FAIL (`SC-004`)** | Both return `verified == false` |
| Invariant: Multi-institution isolation | **FAIL (`SC-003`)** | Single global owner only |
