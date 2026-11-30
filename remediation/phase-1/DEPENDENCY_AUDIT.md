# Dependency Vulnerability Audit (`SEC-004`)

## Before vs After Comparison

| Project | Scope | Before | After |
|---|---|---:|---:|
| `proofid/` | All (`npm audit`) | **25** (1 Crit, 8 High, 16 Mod) | **8** (0 Crit, 0 High, 8 Mod) |
| `proofid/` | Production (`--omit=dev`) | **15** (1 Crit, 5 High, 9 Mod) | **8** (0 Crit, 0 High, 8 Mod) |
| `proofid-contracts/` | All (`npm audit`) | **50** (1 Crit, 17 High, 13 Mod, 19 Low) | **45** (0 Crit, 8 High, 11 Mod, 26 Low) |
| `proofid-contracts/` | Production (`--omit=dev`) | — | **0** (0 Crit, 0 High, 0 Mod, 0 Low) |

## Upgraded Packages
- `proofid/package.json`: `next` `16.2.10` -> `16.4.6`, `eslint-config-next` `16.2.10` -> `16.4.6`, `zod` `^4.4.3` -> `^4.6.7`, plus `npm audit fix` on transitive packages (`postcss`, `sharp`, `brace-expansion`, `js-yaml`, `nanoid`, `browserslist`, `source-map-js`).

## Residual Vulnerabilities Documented
1. **`proofid/` (8 Moderate — `uuid <11.1.1`, GHSA-w5hq-g745-h8pq):** Transitive inside `@metamask/utils` <- `@metamask/connect-evm` <- `@wagmi/connectors` <- `wagmi`. Remediation via `npm audit fix --force` would downgrade `wagmi` to `3.5.0` (breaking change). Risk is low in browser runtime (missing buffer bounds check only when `buf` arg is passed to `uuid` v3/v5/v6).
2. **`proofid-contracts/` (8 High dev-only — `lodash`, `serialize-javascript`, `tmp`, `ws`):** Strictly inside `devDependencies` (`hardhat@2.28.6`, `@nomicfoundation/hardhat-ignition@0.15.x`, `solc`). Zero production contract runtime exposure (`@openzeppelin/contracts` has 0 vulnerabilities). Resolving requires upgrading to Hardhat v3 (breaking).
