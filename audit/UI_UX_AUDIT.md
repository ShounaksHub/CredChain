# UI/UX & Visual Design Audit

**Tested Viewports (Playwright Chromium):** `360x800`, `390x844`, `768x1024`, `1366x768`, `1920x1080`
**Screenshots:** `audit/screenshots/` (including 5 annotated issue captures)

---

## 1. Multi-Viewport Layout Measurements

| Route | Viewport | `scrollWidth` / `innerWidth` | Horizontal Overflow | `scrollHeight` |
|---|---|---:|---|---:|
| `/` | `360x800` | `360 / 360` | No | `4300px` |
| `/` | `390x844` | `390 / 390` | No | `4212px` |
| `/` | `768x1024` | `768 / 768` | No | `2906px` |
| `/` | `1366x768` | `1366 / 1366` | No | `2341px` |
| `/` | `1920x1080` | `1920 / 1920` | No | `2341px` |
| `/create-profile` | `390x844` | `390 / 390` | No | `3455px` |
| `/dashboard` | `390x844` | `390 / 390` | No | `2094px` |
| `/admin` (redirected) | `390x844` | `390 / 390` | No | `844px` |

---

## 2. Confirmed Visual & UX Defects (Annotated Screenshot Evidence)

1. **Invisible Landing Page Feature Cards (`annotated_landing_issues.png`):**
   - `FeatureCard` (`components/landing/feature-card.tsx:19-22`) sets `initial={{ opacity: 0, y: 24 }}` with `whileInView={{ opacity: 1, y: 0 }}`. Before scrolling into the intersection threshold (and in full-page renders/captures), the entire 6-card "Why CredChain" section appears as an empty black void (`landing_laptop_1366x768.png`, `landing_mobile_360x800.png`).
2. **Clipped Text on Hero `CredentialCard` (`annotated_landing_issues.png`):**
   - `"Verifiable Student Credential"` clips/collides with the adjacent `QRPlaceholder` (`components/shared/credential-card.tsx:63-71`).
3. **Sidebar Highlights Wrong Active Item (`annotated_dashboard_issues.png`):**
   - On `/dashboard`, `Sidebar` (`components/layout/sidebar.tsx:70,86`) highlights **`Settings`** instead of **`Dashboard`** because four links share pathname `/dashboard` (`/dashboard`, `/dashboard#projects`, `/dashboard#achievements`, `/dashboard#settings`) and all match `pathname === item.href.split("#")[0]` with shared `layoutId="active-nav"`.
4. **Transparent Toasts Overlap Content & Mislead on Errors (`annotated_dashboard_issues.png`, `create_profile_1366x768.png`):**
   - `Toaster` (`components/ui/toaster.tsx:20-22`) uses `.glass` (`rgba(255,255,255,0.02)`) which is nearly transparent, causing toast text to collide illegibly with underlying buttons/links, and always renders `<CheckCircle2 />` even on error toasts.
5. **Sticky Submit Bar Covers Form Fields (`annotated_profile_edit_issues.png`):**
   - In `/profile/edit` (`page.tsx:796`), `sticky bottom-5` covers `Department` and `Graduation Year` inputs directly beneath it while scrolling.
6. **Hard Background Gradient Seam:**
   - `body::before` (`globals.css:52-64`) uses `position: fixed`, producing a visible horizontal discontinuity across scrolled/tall pages (`public_profile_1366x768.png`).
7. **Misleading Trust & Dead UI Affordances:**
   - `QRPlaceholder` (`components/shared/qr-placeholder.tsx`) renders a static non-scannable pseudo-random pattern (`seed=42`).
   - `Upload photo` on `/profile/edit` triggers `"Coming Soon"`.
   - Footer social links (`footer.tsx:38-39`) are dead `#` anchors calling `e.preventDefault()`.

---

## 3. AI-Generated Design Pattern Assessment (Context-Specific Impact)
- **Excessive glowing/floating/pulsing elements:** `WalletCard` (`wallet-card.tsx:38,43`) applies `animate-pulse` simultaneously to the wallet icon box and the `"Connected"` badge, and `VerifyPage` pulses continuously — distracting attention from actual verification warnings and reducing visual hierarchy.
- **Gratuitous glassmorphism on overlays:** Using `.glass` (`2%` white opacity) for `Toaster` makes critical error/success feedback unreadable over dark cards.
- **Unnecessary placeholder card chrome:** Every page relies on identical dark translucent cards with glowing radial blobs, while the central trust artifact (`QRPlaceholder` + `Profile Hash` + `Verified` badge) presents fake data cleanly, creating a **"trust illusion"** that looks polished on the surface but deceives recruiters.
