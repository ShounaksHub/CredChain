# Accessibility Audit (WCAG 2.2 AA)

**Tools Used:** `@axe-core/playwright` (`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`) + Playwright keyboard Tab focus inspection + manual source inspection.
**Evidence:** `audit/evidence/playwright_e2e_a11y_results.json`

---

## 1. Automated `axe-core` Results by Page

| Page | Viewport | Violations | Passes | Violated Rules |
|---|---|---:|---:|---|
| `/` | `360x800` | **1** (Serious) | 22 | `link-name` (3 footer icon links) |
| `/` | `1920x1080` | **1** (Serious) | 22 | `link-name` (3 footer icon links) |
| `/verify` | `1366x768` | **1** (Serious) | 22 | `link-name` (3 footer icon links) |
| `/create-profile` | `1366x768` | **1** (Serious) | 22 | `link-name` (3 footer icon links) |
| `/u/audit_student` | `1366x768` | **1** (Serious) | 22 | `link-name` (3 footer icon links) |
| `/dashboard` | `1366x768` | **1** (Serious) | 21 | `color-contrast` (verified badge `.px-2.5`) |
| `/profile/edit` | `1366x768` | **1** (Critical) | 24 | `label` (6 unlabeled Project/Achievement inputs & textareas) |
| `/404` | `1366x768` | **0** | 17 | None |
| `/unauthorized` | `1366x768` | **0** | 21 | None |
| `/admin` (redirected) | `1366x768` | **0** | 21 | None |

---

## 2. Confirmed Accessibility Defects (Automated + Manual)

1. **[Critical] Unlabeled Dynamic Form Controls (`A11Y-001`):**
   - `proofid/app/profile/edit/page.tsx:622-728` and `proofid/app/create-profile/page.tsx:648-758`: Project (`Title`, `Tags`, `Description`) and Achievement (`Title`, `Issuer`, `Date`) render `<Label>Title</Label>` without `htmlFor` or matching `id` on `<Input>` / `<Textarea>`, and remove buttons (`X` icon at lines 613, 689 in `edit`; 638, 717 in `create-profile`) lack `aria-label`. Flagged as **Critical** (`6 nodes`) by `axe-core` on `/profile/edit`.
2. **[Serious] Footer Social Links Without Accessible Names:**
   - `proofid/components/layout/footer.tsx:35-44`: Renders `<a href="#">` wrapping `<Icon />` with no `aria-label` or `sr-only` text (`link-name` on all 5 public routes).
3. **[Serious] Verified Badge Contrast Failure:**
   - `proofid/components/ui/badge.tsx:12` & `proofid/app/dashboard/page.tsx:274`: `#34d399` (`--verified`) or translucent green text on dark surface fails WCAG AA 4.5:1 contrast threshold (`color-contrast` flagged by `axe-core` on `/dashboard`).
4. **[Manual] Toast Notifications Lack `aria-live` Region:**
   - `proofid/components/ui/toaster.tsx:11`: Container `<div className="... fixed bottom-5 right-5 ...">` has no `role="status"` or `aria-live="polite"`, so screen readers miss validation and transaction status announcements.
5. **[Manual] Keyboard Focus Outline Suppression:**
   - `A11Y-KBD-01` recorded `outline: "none"` on focused buttons (`button.tsx:9` applies `focus-visible:outline-none focus-visible:ring-2`).
6. **[Positive Finding] Reduced Motion Support:**
   - `proofid/app/globals.css:142-149` includes `@media (prefers-reduced-motion: reduce)` CSS overrides (though JS Framer Motion `repeat: Infinity` animations in `verify/page.tsx:59` and `credential-card.tsx` should also use `<MotionConfig reducedMotion="user">`).
