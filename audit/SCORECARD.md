# 20-Category Application Scorecard

**Overall Weighted Score: 28.80 / 100 (Rounded: 29 / 100)**
Visual Chart: [10-category-scorecard.svg](./diagrams/10-category-scorecard.svg)

## Weighting Formula & Justification

$$\text{Overall Score} = \sum_{i=1}^{20} (\text{Score}_i \times \text{Weight}_i)$$

- **Security, Authenticity & Verification Integrity (55% total weight):** For a verifiable credential platform, cryptographic trust, smart contract invariants, authentication, and web security are existential. Cosmetic polish cannot compensate for fabricated verification (`FUNC-001`, `SC-001`, `SEC-001`).
- **Core Functionality, Data & Privacy Architecture (28% total weight):** Cross-device portability, data consistency, privacy minimization, and working user flows determine whether the platform functions at all.
- **UX, Accessibility, Performance, Code Quality & DevOps (17% total weight):** Engineering hygiene, responsiveness, WCAG 2.2 AA compliance, performance, and CI/CD.

| # | Category | Weight | Score (/10) | Weighted Pts | Evidence Basis |
|---:|---|---:|---:|---:|---|
| 1 | Functional correctness | 6% | 3.0 | 1.80 | `FUNC-001`, `FUNC-002`, `FUNC-003`, `CODE-001` |
| 2 | Smart contract security | 10% | 4.5 | 4.50 | 38/38 unit tests pass, but `SC-001`, `SC-003`, `SC-004` |
| 3 | Web application security | 10% | 2.0 | 2.00 | `SEC-001`, `SEC-002`, `SEC-003`, `SEC-004`, `SEC-005`, `SEC-006` |
| 4 | Authentication | 6% | 3.0 | 1.80 | `SEC-001`, `SEC-002`, `SEC-005` |
| 5 | Authorization | 6% | 3.5 | 2.10 | `/api/admin/students` 403 works; `/api/ipfs/upload` & contract governance fail |
| 6 | Credential authenticity | 10% | 1.5 | 1.50 | `SC-002`, `FUNC-001` |
| 7 | Verification integrity | 10% | 1.5 | 1.50 | `SC-001`, `FUNC-001` |
| 8 | Decentralization | 4% | 2.0 | 0.80 | `TRUST_MODEL_AUDIT.md`, `SC-003`, `DATA-001` |
| 9 | Privacy protection | 5% | 2.5 | 1.25 | `DATA-002`, `DATABASE_AND_PRIVACY_AUDIT.md` |
| 10 | Data persistence | 5% | 2.0 | 1.00 | `DATA-001` (mandatory portability test failed) |
| 11 | Data consistency | 5% | 2.0 | 1.00 | `DATA-001`, `ARCH-001`, Amoy `totalProfiles=0` |
| 12 | Visual design | 2% | 6.0 | 1.20 | Dark theme & typography vs `UI-001` defects |
| 13 | User experience | 3% | 3.5 | 1.05 | `FUNC-001`, `FUNC-002`, `FUNC-003`, `UI-001`, `CODE-001` |
| 14 | Mobile responsiveness | 2% | 7.5 | 1.50 | 0 horizontal overflow across 360–1920px; minor sticky overlap |
| 15 | Accessibility | 2% | 4.5 | 0.90 | `A11Y-001` (`label` Critical, `link-name` & `color-contrast` Serious) |
| 16 | Performance | 2% | 3.5 | 0.70 | `PERF-001` (Lighthouse 29–36, 1.45 MB JS, 97 CORS errors) |
| 17 | Scalability | 2% | 2.5 | 0.50 | `scalability_bench.json`, Pinata `pageLimit=1000` cap, N+2 fan-out |
| 18 | Code quality | 2% | 4.5 | 0.90 | `CODE-001` (4 ESLint errors, 44 warnings, mocks, dead code) |
| 19 | Test coverage | 2% | 4.0 | 0.80 | `TEST_COVERAGE_REPORT.md` (100% contract stmt, 0% frontend/API) |
| 20 | Production readiness | 6% | 1.5 | 0.90 | `DEVOPS-001`, `PRODUCTION_READINESS.md` |
| | **TOTAL** | **100%** | — | **28.80 / 100** | **29 / 100** |
