-- CredChain Phase 2 Relational Schema (SQLite WAL & PostgreSQL-compatible)

CREATE TABLE IF NOT EXISTS institutions (
  id TEXT PRIMARY KEY,
  institution_id_bytes32 TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  did TEXT NOT NULL UNIQUE,
  domain TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Pending', 'Active', 'Suspended', 'Deactivated')),
  metadata_json TEXT NOT NULL,
  tx_hash TEXT,
  reconciliation_state TEXT NOT NULL DEFAULT 'confirmed' CHECK (reconciliation_state IN ('draft', 'tx_submitted', 'anchored', 'failed', 'confirmed')),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS institution_admins (
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  wallet_address TEXT NOT NULL,
  added_by TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (institution_id, wallet_address)
);

CREATE TABLE IF NOT EXISTS issuers (
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  wallet_address TEXT NOT NULL,
  display_name TEXT NOT NULL,
  title TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  authorized_at INTEGER NOT NULL,
  revoked_at INTEGER,
  tx_hash TEXT,
  PRIMARY KEY (institution_id, wallet_address)
);

CREATE TABLE IF NOT EXISTS signing_keys (
  key_id TEXT PRIMARY KEY,
  key_id_bytes32 TEXT NOT NULL UNIQUE,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  algorithm TEXT NOT NULL CHECK (algorithm IN ('EdDSA', 'ES256')),
  public_jwk_json TEXT NOT NULL,
  private_jwk_json TEXT NOT NULL,
  public_key_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  compromised INTEGER NOT NULL DEFAULT 0,
  authorized_at INTEGER NOT NULL,
  revoked_at INTEGER,
  compromised_at INTEGER,
  tx_hash TEXT
);

CREATE TABLE IF NOT EXISTS credentials (
  id TEXT PRIMARY KEY,
  credential_id_bytes32 TEXT NOT NULL UNIQUE,
  institution_id TEXT NOT NULL REFERENCES institutions(id),
  issuer_wallet TEXT NOT NULL,
  holder_wallet TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  degree_title TEXT NOT NULL,
  program TEXT NOT NULL,
  major TEXT,
  graduation_year INTEGER NOT NULL,
  honors TEXT,
  key_id TEXT NOT NULL REFERENCES signing_keys(key_id),
  commitment TEXT NOT NULL,
  commitment_salt TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  vc_jwt TEXT NOT NULL,
  vc_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('Active', 'Suspended', 'Revoked', 'Superseded')),
  reconciliation_state TEXT NOT NULL CHECK (reconciliation_state IN ('draft', 'signed', 'tx_submitted', 'anchored', 'failed', 'reconciled')),
  superseded_by TEXT,
  replaced_from TEXT,
  issued_at INTEGER NOT NULL,
  anchored_at INTEGER,
  expires_at INTEGER,
  tx_hash TEXT,
  student_visible INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_credentials_holder ON credentials(holder_wallet);
CREATE INDEX IF NOT EXISTS idx_credentials_inst ON credentials(institution_id);

CREATE TABLE IF NOT EXISTS credential_shares (
  share_token TEXT PRIMARY KEY,
  credential_id TEXT NOT NULL REFERENCES credentials(id) ON DELETE CASCADE,
  holder_wallet TEXT NOT NULL,
  label TEXT,
  expires_at INTEGER,
  revoked_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS issuance_requests (
  id TEXT PRIMARY KEY,
  institution_id TEXT NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  student_wallet TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  requested_degree TEXT NOT NULL,
  requested_program TEXT NOT NULL,
  graduation_year INTEGER NOT NULL,
  notes TEXT,
  status TEXT NOT NULL CHECK (status IN ('Pending', 'Approved', 'Rejected')),
  reviewed_by TEXT,
  credential_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tx_publications (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  tx_hash TEXT,
  chain_id INTEGER NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending', 'submitted', 'confirmed', 'failed')),
  error_message TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY,
  actor_wallet TEXT NOT NULL,
  institution_id TEXT,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
