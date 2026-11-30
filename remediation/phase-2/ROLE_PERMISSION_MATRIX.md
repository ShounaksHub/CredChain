# CredChain Phase 2 — Role & Permission Matrix

| Capability | Platform Governance | Institution Admin | Authorized Issuer | Student (Holder) | Public Verifier |
|---|---|---|---|---|---|
| Register / Activate / Suspend / Deactivate Institution | **Yes** (2-step admin) | No | No | No | No |
| Add / Remove Institution Admin | Bootstrap / Emergency | **Yes** (own inst.) | No | No | No |
| Authorize / Revoke Issuer | No | **Yes** (own inst.) | No | No | No |
| Register / Rotate / Revoke / Mark Compromised Signing Key | Emergency only | **Yes** (own inst.) | No | No | No |
| Issue / Anchor Academic Credential | **No** | No (unless also Issuer) | **Yes** (own active inst.) | **No** | No |
| Revoke / Suspend / Replace Credential | No | **Yes** (own inst.) | **Yes** (own inst.) | No | No |
| View Own Credentials & Download Signed VC | No | Scoped to inst. | Scoped to inst. | **Yes** (own only) | Only if shared |
| Create / Revoke Share Link & Visibility | No | No | No | **Yes** (own only) | No |
| Edit Self-Reported Profile (`ProofIDRegistry` v1) | No | No | No | **Yes** (own only) | Read-only |
| Verify Credential (Link / ID / File / QR) | Yes | Yes | Yes | Yes | **Yes (Wallet-Free)** |
