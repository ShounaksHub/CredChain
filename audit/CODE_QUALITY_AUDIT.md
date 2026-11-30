# Code Quality Audit

**Evidence:** `audit/logs/frontend_lint.log`, `audit/logs/frontend_tsc.log`

---

## 1. Static Checks Summary
- **TypeScript (`npx tsc --noEmit`):** **PASS** (0 errors; note `eslint.config.mjs:11` disables `@typescript-eslint/no-explicit-any` and codebase uses `any` widely in `client.ts`, `validation.ts`, `admin/students/route.ts`, `upload/route.ts`).
- **ESLint (`npx eslint .`):** **FAIL — 48 problems (4 errors, 44 warnings)**:
  - **2 `@next/next/no-html-link-for-pages` errors:** `proofid/components/layout/footer.tsx:25-26` uses `<a href="/#features">` instead of `<Link>`.
  - **2 `react-hooks/purity` errors:** `proofid/hooks/contracts/use-profile.ts:90-91` calls `Date.now()` directly during render.
  - **44 warnings:** Unused imports/variables across `admin/page.tsx`, `api/auth/me/route.ts`, `api/ipfs/upload/route.ts`, `create-profile/page.tsx`, `dashboard/page.tsx`, `profile/edit/page.tsx`, `u/[username]/page.tsx`, `verify/page.tsx`, `wallet-card.tsx`, `sidebar.tsx`, `use-admin-actions.ts`, `use-create-profile.ts`, `use-profile.ts`, `use-update-profile.ts`, plus `react-hooks/exhaustive-deps` at `admin/page.tsx:138`.

## 2. AI/Hackathon Artifacts, Dead Code & Inconsistencies (`CODE-001`)

| Artifact / Defect | Exact Location | Consequence |
|---|---|---|
| Mocked transaction hooks | `hooks/contracts/use-create-profile.ts`, `use-update-profile.ts`, `use-admin-actions.ts` | No real blockchain transactions ever occur |
| Commented-out auth check | `app/api/ipfs/upload/route.ts:63-67` | Complete unauthenticated upload bypass (`SEC-001`) |
| Fabricated verification & error suppression | `hooks/contracts/use-profile.ts:81-98,135-138` | Hardcodes `isVerified: true`, `isHashVerified: true`, `isError: false`, `ipfsError: null` |
| Fake QR code generator | `components/shared/qr-placeholder.tsx:5-16` | Renders deterministic pseudo-random squares (`seed=42`), not a scannable QR |
| `"Coming Soon"` stub | `app/profile/edit/page.tsx:431` | Photo upload button does nothing |
| Mismatched graduation year bounds | `utils/validation.ts:55` (`min(1950)`) vs `ProofIDRegistry.sol:50` & `create-profile/page.tsx:263` (`2000`) | Server accepts 1950–1999 payloads that contract & UI reject |
| Native vs JS form validation conflict | `app/create-profile/page.tsx:507` vs `230-236` | `required` on `#fullName` blocks submit before JS toast validates `#username` |
| Unused contract error | `ProofIDRegistry.sol:43` (`NotProfileOwner`) | Dead code in contract |
| Unused UI types & component | `types/index.ts:29-59`, `components/shared/empty-state.tsx` | Dead legacy types (`ActivityItem`, `StudentProfile`) |
| Relaxed ESLint rules | `eslint.config.mjs:10-12` | Disables `react-hooks/set-state-in-effect`, `no-explicit-any`, `no-unescaped-entities` |
