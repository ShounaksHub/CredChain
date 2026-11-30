import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomBytes } from "node:crypto";
import { isLocalDbAllowed, StorageUnavailableError } from "./store";

export type InstitutionLifecycleStatus = "Pending" | "Active" | "Suspended" | "Deactivated";
export type CredentialLifecycleStatus = "Active" | "Suspended" | "Revoked" | "Superseded";
export type ReconciliationState =
  | "draft"
  | "signed"
  | "tx_submitted"
  | "anchored"
  | "failed"
  | "reconciled";

export interface InstitutionRecord {
  id: string;
  institution_id_bytes32: string;
  name: string;
  did: string;
  domain: string;
  status: InstitutionLifecycleStatus;
  metadata_json: string;
  tx_hash: string | null;
  reconciliation_state: string;
  created_at: number;
  updated_at: number;
}

export interface IssuerDbRecord {
  institution_id: string;
  wallet_address: string;
  display_name: string;
  title: string;
  active: number;
  authorized_at: number;
  revoked_at: number | null;
  tx_hash: string | null;
}

export interface SigningKeyDbRecord {
  key_id: string;
  key_id_bytes32: string;
  institution_id: string;
  algorithm: "EdDSA" | "ES256";
  public_jwk_json: string;
  private_jwk_json: string;
  public_key_hash: string;
  active: number;
  compromised: number;
  authorized_at: number;
  revoked_at: number | null;
  compromised_at: number | null;
  tx_hash: string | null;
}

export interface CredentialDbRecord {
  id: string;
  credential_id_bytes32: string;
  institution_id: string;
  issuer_wallet: string;
  holder_wallet: string;
  recipient_name: string;
  degree_title: string;
  program: string;
  major: string | null;
  graduation_year: number;
  honors: string | null;
  key_id: string;
  commitment: string;
  commitment_salt: string;
  payload_hash: string;
  vc_jwt: string;
  vc_json: string;
  status: CredentialLifecycleStatus;
  reconciliation_state: ReconciliationState;
  superseded_by: string | null;
  replaced_from: string | null;
  issued_at: number;
  anchored_at: number | null;
  expires_at: number | null;
  tx_hash: string | null;
  student_visible: number;
  created_at: number;
  updated_at: number;
}

export interface ShareDbRecord {
  share_token: string;
  credential_id: string;
  holder_wallet: string;
  label: string | null;
  expires_at: number | null;
  revoked_at: number | null;
  created_at: number;
}

export interface IssuanceRequestDbRecord {
  id: string;
  institution_id: string;
  student_wallet: string;
  recipient_name: string;
  requested_degree: string;
  requested_program: string;
  graduation_year: number;
  notes: string | null;
  status: "Pending" | "Approved" | "Rejected";
  reviewed_by: string | null;
  credential_id: string | null;
  created_at: number;
  updated_at: number;
}

export interface AuditEventDbRecord {
  id: string;
  actor_wallet: string;
  institution_id: string | null;
  action: string;
  target_type: string;
  target_id: string;
  details_json: string;
  created_at: number;
}

const DB_FILE = process.env.CREDCHAIN_DB_PATH || join(process.cwd(), ".data", "credchain.db");
const MIGRATION_FILE = join(process.cwd(), "db", "migrations", "001_phase2_schema.sql");

let dbInstance: DatabaseSync | null = null;
let schemaInitialized = false;

function getDb(): DatabaseSync {
  if (!isLocalDbAllowed()) {
    throw new StorageUnavailableError(
      "Phase 2 relational DB is not configured for production without ALLOW_LOCAL_DEV_DB=true or PostgreSQL adapter."
    );
  }
  if (!dbInstance) {
    mkdirSync(dirname(DB_FILE), { recursive: true });
    dbInstance = new DatabaseSync(DB_FILE);
    dbInstance.exec("PRAGMA journal_mode = WAL;");
    dbInstance.exec("PRAGMA foreign_keys = ON;");
    dbInstance.exec("PRAGMA busy_timeout = 5000;");
  }
  if (!schemaInitialized) {
    const ddl = readFileSync(MIGRATION_FILE, "utf8");
    dbInstance.exec(ddl);
    schemaInitialized = true;
  }
  return dbInstance;
}

function runTx<T>(fn: (db: DatabaseSync) => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE;");
  try {
    const out = fn(db);
    db.exec("COMMIT;");
    return out;
  } catch (err) {
    db.exec("ROLLBACK;");
    throw err;
  }
}

export function getDbHealth(): { ok: boolean; error?: string } {
  try {
    const db = getDb();
    db.prepare("SELECT 1").get();
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "DB error" };
  }
}

export function appendAuditEvent(params: {
  actorWallet: string;
  institutionId?: string | null;
  action: string;
  targetType: string;
  targetId: string;
  details?: Record<string, unknown>;
}): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO audit_events (id, actor_wallet, institution_id, action, target_type, target_id, details_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    `evt_${randomBytes(8).toString("hex")}`,
    params.actorWallet.toLowerCase(),
    params.institutionId ?? null,
    params.action,
    params.targetType,
    params.targetId,
    JSON.stringify(params.details ?? {}),
    Math.floor(Date.now() / 1000)
  );
}

export function listAuditEvents(institutionId?: string, limit = 50): AuditEventDbRecord[] {
  const db = getDb();
  if (institutionId) {
    return db
      .prepare(
        `SELECT * FROM audit_events WHERE institution_id = ? ORDER BY created_at DESC LIMIT ?`
      )
      .all(institutionId, limit) as unknown as AuditEventDbRecord[];
  }
  return db
    .prepare(`SELECT * FROM audit_events ORDER BY created_at DESC LIMIT ?`)
    .all(limit) as unknown as AuditEventDbRecord[];
}

// ---- Institutions & Roles ----

export function createInstitutionRecord(input: {
  id: string;
  institutionIdBytes32: string;
  name: string;
  did: string;
  domain: string;
  status: InstitutionLifecycleStatus;
  initialAdminWallet: string;
  actorWallet: string;
  txHash?: string | null;
  metadata?: Record<string, unknown>;
}): InstitutionRecord {
  return runTx((db) => {
    const now = Math.floor(Date.now() / 1000);
    db.prepare(
      `INSERT INTO institutions (id, institution_id_bytes32, name, did, domain, status, metadata_json, tx_hash, reconciliation_state, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      input.id,
      input.institutionIdBytes32,
      input.name,
      input.did,
      input.domain,
      input.status,
      JSON.stringify(input.metadata ?? {}),
      input.txHash ?? null,
      input.txHash ? "confirmed" : "draft",
      now,
      now
    );

    db.prepare(
      `INSERT INTO institution_admins (institution_id, wallet_address, added_by, active, created_at)
       VALUES (?, ?, ?, 1, ?)`
    ).run(input.id, input.initialAdminWallet.toLowerCase(), input.actorWallet.toLowerCase(), now);

    db.prepare(
      `INSERT INTO audit_events (id, actor_wallet, institution_id, action, target_type, target_id, details_json, created_at)
       VALUES (?, ?, ?, 'INSTITUTION_REGISTERED', 'institution', ?, ?, ?)`
    ).run(
      `evt_${randomBytes(8).toString("hex")}`,
      input.actorWallet.toLowerCase(),
      input.id,
      input.id,
      JSON.stringify({ name: input.name, did: input.did, initialAdmin: input.initialAdminWallet }),
      now
    );

    return db
      .prepare(`SELECT * FROM institutions WHERE id = ?`)
      .get(input.id) as unknown as InstitutionRecord;
  });
}

export function updateInstitutionStatusRecord(
  id: string,
  status: InstitutionLifecycleStatus,
  actorWallet: string,
  txHash?: string | null
): InstitutionRecord | null {
  return runTx((db) => {
    const existing = db
      .prepare(`SELECT * FROM institutions WHERE id = ?`)
      .get(id) as unknown as InstitutionRecord | undefined;
    if (!existing) return null;
    const now = Math.floor(Date.now() / 1000);
    db.prepare(
      `UPDATE institutions SET status = ?, tx_hash = COALESCE(?, tx_hash), updated_at = ? WHERE id = ?`
    ).run(status, txHash ?? null, now, id);
    db.prepare(
      `INSERT INTO audit_events (id, actor_wallet, institution_id, action, target_type, target_id, details_json, created_at)
       VALUES (?, ?, ?, 'INSTITUTION_STATUS_UPDATED', 'institution', ?, ?, ?)`
    ).run(
      `evt_${randomBytes(8).toString("hex")}`,
      actorWallet.toLowerCase(),
      id,
      id,
      JSON.stringify({ from: existing.status, to: status, txHash: txHash ?? null }),
      now
    );
    return db
      .prepare(`SELECT * FROM institutions WHERE id = ?`)
      .get(id) as unknown as InstitutionRecord;
  });
}

export function getInstitutionById(id: string): InstitutionRecord | null {
  const db = getDb();
  return (
    (db.prepare(`SELECT * FROM institutions WHERE id = ?`).get(id) as unknown as InstitutionRecord) ??
    null
  );
}

export function getInstitutionByBytes32(bytes32: string): InstitutionRecord | null {
  const db = getDb();
  return (
    (db
      .prepare(`SELECT * FROM institutions WHERE institution_id_bytes32 = ?`)
      .get(bytes32.toLowerCase()) as unknown as InstitutionRecord) ?? null
  );
}

export function listInstitutions(): InstitutionRecord[] {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM institutions ORDER BY created_at DESC`)
    .all() as unknown as InstitutionRecord[];
}

export function getWalletInstitutionalRoles(walletAddress: string): {
  institutionAdminOf: string[];
  issuerOf: string[];
} {
  const db = getDb();
  const w = walletAddress.toLowerCase();
  const adminRows = db
    .prepare(`SELECT institution_id FROM institution_admins WHERE wallet_address = ? AND active = 1`)
    .all(w) as Array<{ institution_id: string }>;
  const issuerRows = db
    .prepare(`SELECT institution_id FROM issuers WHERE wallet_address = ? AND active = 1`)
    .all(w) as Array<{ institution_id: string }>;
  return {
    institutionAdminOf: adminRows.map((r) => r.institution_id),
    issuerOf: issuerRows.map((r) => r.institution_id),
  };
}

export function isWalletInstitutionAdmin(institutionId: string, walletAddress: string): boolean {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT 1 FROM institution_admins WHERE institution_id = ? AND wallet_address = ? AND active = 1`
    )
    .get(institutionId, walletAddress.toLowerCase());
  return Boolean(row);
}

export function isWalletAuthorizedIssuer(institutionId: string, walletAddress: string): boolean {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT 1 FROM issuers WHERE institution_id = ? AND wallet_address = ? AND active = 1`
    )
    .get(institutionId, walletAddress.toLowerCase());
  return Boolean(row);
}

export function authorizeIssuerRecord(input: {
  institutionId: string;
  walletAddress: string;
  displayName: string;
  title: string;
  actorWallet: string;
  txHash?: string | null;
}): IssuerDbRecord {
  return runTx((db) => {
    const now = Math.floor(Date.now() / 1000);
    const w = input.walletAddress.toLowerCase();
    db.prepare(
      `INSERT INTO issuers (institution_id, wallet_address, display_name, title, active, authorized_at, revoked_at, tx_hash)
       VALUES (?, ?, ?, ?, 1, ?, NULL, ?)
       ON CONFLICT(institution_id, wallet_address) DO UPDATE SET
         display_name = excluded.display_name,
         title = excluded.title,
         active = 1,
         authorized_at = excluded.authorized_at,
         revoked_at = NULL,
         tx_hash = excluded.tx_hash`
    ).run(input.institutionId, w, input.displayName, input.title, now, input.txHash ?? null);

    db.prepare(
      `INSERT INTO audit_events (id, actor_wallet, institution_id, action, target_type, target_id, details_json, created_at)
       VALUES (?, ?, ?, 'ISSUER_AUTHORIZED', 'issuer', ?, ?, ?)`
    ).run(
      `evt_${randomBytes(8).toString("hex")}`,
      input.actorWallet.toLowerCase(),
      input.institutionId,
      w,
      JSON.stringify({ displayName: input.displayName, title: input.title }),
      now
    );

    return db
      .prepare(`SELECT * FROM issuers WHERE institution_id = ? AND wallet_address = ?`)
      .get(input.institutionId, w) as unknown as IssuerDbRecord;
  });
}

export function revokeIssuerRecord(
  institutionId: string,
  walletAddress: string,
  actorWallet: string
): boolean {
  return runTx((db) => {
    const now = Math.floor(Date.now() / 1000);
    const w = walletAddress.toLowerCase();
    const res = db
      .prepare(
        `UPDATE issuers SET active = 0, revoked_at = ? WHERE institution_id = ? AND wallet_address = ? AND active = 1`
      )
      .run(now, institutionId, w);
    if (res.changes > 0) {
      db.prepare(
        `INSERT INTO audit_events (id, actor_wallet, institution_id, action, target_type, target_id, details_json, created_at)
         VALUES (?, ?, ?, 'ISSUER_REVOKED', 'issuer', ?, '{}', ?)`
      ).run(
        `evt_${randomBytes(8).toString("hex")}`,
        actorWallet.toLowerCase(),
        institutionId,
        w,
        now
      );
    }
    return res.changes > 0;
  });
}

export function listIssuersForInstitution(institutionId: string): IssuerDbRecord[] {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM issuers WHERE institution_id = ? ORDER BY authorized_at DESC`)
    .all(institutionId) as unknown as IssuerDbRecord[];
}

// ---- Signing Keys ----

export function insertSigningKeyRecord(input: {
  keyId: string;
  keyIdBytes32: string;
  institutionId: string;
  algorithm: "EdDSA" | "ES256";
  publicJwkJson: string;
  privateJwkJson: string;
  publicKeyHash: string;
  actorWallet: string;
  txHash?: string | null;
}): SigningKeyDbRecord {
  return runTx((db) => {
    const now = Math.floor(Date.now() / 1000);
    db.prepare(
      `INSERT INTO signing_keys (key_id, key_id_bytes32, institution_id, algorithm, public_jwk_json, private_jwk_json, public_key_hash, active, compromised, authorized_at, tx_hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`
    ).run(
      input.keyId,
      input.keyIdBytes32,
      input.institutionId,
      input.algorithm,
      input.publicJwkJson,
      input.privateJwkJson,
      input.publicKeyHash,
      now,
      input.txHash ?? null
    );
    db.prepare(
      `INSERT INTO audit_events (id, actor_wallet, institution_id, action, target_type, target_id, details_json, created_at)
       VALUES (?, ?, ?, 'SIGNING_KEY_REGISTERED', 'signing_key', ?, ?, ?)`
    ).run(
      `evt_${randomBytes(8).toString("hex")}`,
      input.actorWallet.toLowerCase(),
      input.institutionId,
      input.keyId,
      JSON.stringify({ algorithm: input.algorithm, publicKeyHash: input.publicKeyHash }),
      now
    );
    return db
      .prepare(`SELECT * FROM signing_keys WHERE key_id = ?`)
      .get(input.keyId) as unknown as SigningKeyDbRecord;
  });
}

export function updateSigningKeyStatusRecord(params: {
  institutionId: string;
  keyId: string;
  compromised: boolean;
  actorWallet: string;
}): SigningKeyDbRecord | null {
  return runTx((db) => {
    const existing = db
      .prepare(`SELECT * FROM signing_keys WHERE key_id = ? AND institution_id = ?`)
      .get(params.keyId, params.institutionId) as unknown as SigningKeyDbRecord | undefined;
    if (!existing) return null;
    const now = Math.floor(Date.now() / 1000);
    db.prepare(
      `UPDATE signing_keys
       SET active = 0,
           revoked_at = COALESCE(revoked_at, ?),
           compromised = CASE WHEN ? = 1 THEN 1 ELSE compromised END,
           compromised_at = CASE WHEN ? = 1 AND compromised_at IS NULL THEN ? ELSE compromised_at END
       WHERE key_id = ?`
    ).run(now, params.compromised ? 1 : 0, params.compromised ? 1 : 0, now, params.keyId);

    db.prepare(
      `INSERT INTO audit_events (id, actor_wallet, institution_id, action, target_type, target_id, details_json, created_at)
       VALUES (?, ?, ?, ?, 'signing_key', ?, ?, ?)`
    ).run(
      `evt_${randomBytes(8).toString("hex")}`,
      params.actorWallet.toLowerCase(),
      params.institutionId,
      params.compromised ? "SIGNING_KEY_COMPROMISED" : "SIGNING_KEY_REVOKED",
      params.keyId,
      JSON.stringify({ compromised: params.compromised }),
      now
    );

    return db
      .prepare(`SELECT * FROM signing_keys WHERE key_id = ?`)
      .get(params.keyId) as unknown as SigningKeyDbRecord;
  });
}

export function getSigningKeyById(keyId: string): SigningKeyDbRecord | null {
  const db = getDb();
  return (
    (db.prepare(`SELECT * FROM signing_keys WHERE key_id = ?`).get(keyId) as unknown as SigningKeyDbRecord) ??
    null
  );
}

export function getActiveSigningKeyForInstitution(institutionId: string): SigningKeyDbRecord | null {
  const db = getDb();
  return (
    (db
      .prepare(
        `SELECT * FROM signing_keys WHERE institution_id = ? AND active = 1 AND compromised = 0 ORDER BY authorized_at DESC LIMIT 1`
      )
      .get(institutionId) as unknown as SigningKeyDbRecord) ?? null
  );
}

export function listSigningKeysForInstitution(
  institutionId: string
): Array<Omit<SigningKeyDbRecord, "private_jwk_json">> {
  const db = getDb();
  return db
    .prepare(
      `SELECT key_id, key_id_bytes32, institution_id, algorithm, public_jwk_json, public_key_hash, active, compromised, authorized_at, revoked_at, compromised_at, tx_hash
       FROM signing_keys WHERE institution_id = ? ORDER BY authorized_at DESC`
    )
    .all(institutionId) as unknown as Array<Omit<SigningKeyDbRecord, "private_jwk_json">>;
}

// ---- Credentials & Reconciliation ----

export function saveIssuedCredentialAtomic(input: {
  id: string;
  credentialIdBytes32: string;
  institutionId: string;
  issuerWallet: string;
  holderWallet: string;
  recipientName: string;
  degreeTitle: string;
  program: string;
  major?: string | null;
  graduationYear: number;
  honors?: string | null;
  keyId: string;
  commitment: string;
  commitmentSalt: string;
  payloadHash: string;
  vcJwt: string;
  vcJson: string;
  reconciliationState: ReconciliationState;
  replacedFrom?: string | null;
  issuedAt: number;
  anchoredAt?: number | null;
  expiresAt?: number | null;
  txHash?: string | null;
}): CredentialDbRecord {
  return runTx((db) => {
    const now = Math.floor(Date.now() / 1000);
    if (input.replacedFrom) {
      db.prepare(
        `UPDATE credentials SET status = 'Superseded', superseded_by = ?, updated_at = ? WHERE id = ?`
      ).run(input.id, now, input.replacedFrom);
    }

    db.prepare(
      `INSERT INTO credentials (
        id, credential_id_bytes32, institution_id, issuer_wallet, holder_wallet,
        recipient_name, degree_title, program, major, graduation_year, honors,
        key_id, commitment, commitment_salt, payload_hash, vc_jwt, vc_json,
        status, reconciliation_state, superseded_by, replaced_from,
        issued_at, anchored_at, expires_at, tx_hash, student_visible, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, NULL, ?, ?, ?, ?, ?, 1, ?, ?)`
    ).run(
      input.id,
      input.credentialIdBytes32,
      input.institutionId,
      input.issuerWallet.toLowerCase(),
      input.holderWallet.toLowerCase(),
      input.recipientName,
      input.degreeTitle,
      input.program,
      input.major ?? null,
      input.graduationYear,
      input.honors ?? null,
      input.keyId,
      input.commitment,
      input.commitmentSalt,
      input.payloadHash,
      input.vcJwt,
      input.vcJson,
      input.reconciliationState,
      input.replacedFrom ?? null,
      input.issuedAt,
      input.anchoredAt ?? null,
      input.expiresAt ?? null,
      input.txHash ?? null,
      now,
      now
    );

    db.prepare(
      `INSERT INTO audit_events (id, actor_wallet, institution_id, action, target_type, target_id, details_json, created_at)
       VALUES (?, ?, ?, ?, 'credential', ?, ?, ?)`
    ).run(
      `evt_${randomBytes(8).toString("hex")}`,
      input.issuerWallet.toLowerCase(),
      input.institutionId,
      input.replacedFrom ? "CREDENTIAL_REPLACED" : "CREDENTIAL_ISSUED",
      input.id,
      JSON.stringify({
        holderWallet: input.holderWallet.toLowerCase(),
        degreeTitle: input.degreeTitle,
        replacedFrom: input.replacedFrom ?? null,
        txHash: input.txHash ?? null,
      }),
      now
    );

    return db
      .prepare(`SELECT * FROM credentials WHERE id = ?`)
      .get(input.id) as unknown as CredentialDbRecord;
  });
}

export function updateCredentialStatusDb(params: {
  id: string;
  institutionId: string;
  status: CredentialLifecycleStatus;
  actorWallet: string;
  txHash?: string | null;
  reason?: string;
}): CredentialDbRecord | null {
  return runTx((db) => {
    const existing = db
      .prepare(`SELECT * FROM credentials WHERE id = ? AND institution_id = ?`)
      .get(params.id, params.institutionId) as unknown as CredentialDbRecord | undefined;
    if (!existing) return null;
    const now = Math.floor(Date.now() / 1000);
    db.prepare(
      `UPDATE credentials SET status = ?, tx_hash = COALESCE(?, tx_hash), updated_at = ? WHERE id = ?`
    ).run(params.status, params.txHash ?? null, now, params.id);

    db.prepare(
      `INSERT INTO audit_events (id, actor_wallet, institution_id, action, target_type, target_id, details_json, created_at)
       VALUES (?, ?, ?, ?, 'credential', ?, ?, ?)`
    ).run(
      `evt_${randomBytes(8).toString("hex")}`,
      params.actorWallet.toLowerCase(),
      params.institutionId,
      `CREDENTIAL_${params.status.toUpperCase()}`,
      params.id,
      JSON.stringify({ reason: params.reason ?? null, txHash: params.txHash ?? null }),
      now
    );
    return db
      .prepare(`SELECT * FROM credentials WHERE id = ?`)
      .get(params.id) as unknown as CredentialDbRecord;
  });
}

export function getCredentialById(id: string): CredentialDbRecord | null {
  const db = getDb();
  return (
    (db.prepare(`SELECT * FROM credentials WHERE id = ?`).get(id) as unknown as CredentialDbRecord) ??
    null
  );
}

export function getCredentialByBytes32(bytes32: string): CredentialDbRecord | null {
  const db = getDb();
  return (
    (db
      .prepare(`SELECT * FROM credentials WHERE credential_id_bytes32 = ?`)
      .get(bytes32.toLowerCase()) as unknown as CredentialDbRecord) ?? null
  );
}

export function listCredentialsByInstitution(institutionId: string): CredentialDbRecord[] {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM credentials WHERE institution_id = ? ORDER BY created_at DESC`)
    .all(institutionId) as unknown as CredentialDbRecord[];
}

export function listCredentialsByHolder(holderWallet: string): CredentialDbRecord[] {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM credentials WHERE holder_wallet = ? ORDER BY created_at DESC`)
    .all(holderWallet.toLowerCase()) as unknown as CredentialDbRecord[];
}

export function setCredentialVisibility(
  credentialId: string,
  holderWallet: string,
  visible: boolean
): boolean {
  const db = getDb();
  const res = db
    .prepare(
      `UPDATE credentials SET student_visible = ?, updated_at = ? WHERE id = ? AND holder_wallet = ?`
    )
    .run(visible ? 1 : 0, Math.floor(Date.now() / 1000), credentialId, holderWallet.toLowerCase());
  return res.changes > 0;
}

// ---- Shares ----

export function createCredentialShare(params: {
  credentialId: string;
  holderWallet: string;
  label?: string | null;
  expiresInSeconds?: number | null;
}): ShareDbRecord | null {
  return runTx((db) => {
    const cred = db
      .prepare(`SELECT * FROM credentials WHERE id = ? AND holder_wallet = ?`)
      .get(params.credentialId, params.holderWallet.toLowerCase()) as unknown as
      | CredentialDbRecord
      | undefined;
    if (!cred) return null;

    const now = Math.floor(Date.now() / 1000);
    const token = `shr_${randomBytes(16).toString("hex")}`;
    const expiresAt = params.expiresInSeconds ? now + params.expiresInSeconds : null;

    db.prepare(
      `INSERT INTO credential_shares (share_token, credential_id, holder_wallet, label, expires_at, revoked_at, created_at)
       VALUES (?, ?, ?, ?, ?, NULL, ?)`
    ).run(token, params.credentialId, params.holderWallet.toLowerCase(), params.label ?? null, expiresAt, now);

    return db
      .prepare(`SELECT * FROM credential_shares WHERE share_token = ?`)
      .get(token) as unknown as ShareDbRecord;
  });
}

export function getShareByToken(token: string): ShareDbRecord | null {
  const db = getDb();
  return (
    (db
      .prepare(`SELECT * FROM credential_shares WHERE share_token = ?`)
      .get(token) as unknown as ShareDbRecord) ?? null
  );
}

export function listSharesForHolder(holderWallet: string): ShareDbRecord[] {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM credential_shares WHERE holder_wallet = ? ORDER BY created_at DESC`)
    .all(holderWallet.toLowerCase()) as unknown as ShareDbRecord[];
}

export function revokeShareToken(token: string, holderWallet: string): boolean {
  const db = getDb();
  const res = db
    .prepare(
      `UPDATE credential_shares SET revoked_at = ? WHERE share_token = ? AND holder_wallet = ? AND revoked_at IS NULL`
    )
    .run(Math.floor(Date.now() / 1000), token, holderWallet.toLowerCase());
  return res.changes > 0;
}

// ---- Issuance Requests ----

export function createIssuanceRequest(input: {
  institutionId: string;
  studentWallet: string;
  recipientName: string;
  requestedDegree: string;
  requestedProgram: string;
  graduationYear: number;
  notes?: string | null;
}): IssuanceRequestDbRecord {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  const id = `req_${randomBytes(8).toString("hex")}`;
  db.prepare(
    `INSERT INTO issuance_requests (id, institution_id, student_wallet, recipient_name, requested_degree, requested_program, graduation_year, notes, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?)`
  ).run(
    id,
    input.institutionId,
    input.studentWallet.toLowerCase(),
    input.recipientName,
    input.requestedDegree,
    input.requestedProgram,
    input.graduationYear,
    input.notes ?? null,
    now,
    now
  );
  return db
    .prepare(`SELECT * FROM issuance_requests WHERE id = ?`)
    .get(id) as unknown as IssuanceRequestDbRecord;
}

export function listIssuanceRequestsForInstitution(
  institutionId: string
): IssuanceRequestDbRecord[] {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM issuance_requests WHERE institution_id = ? ORDER BY created_at DESC`)
    .all(institutionId) as unknown as IssuanceRequestDbRecord[];
}

export function listIssuanceRequestsForStudent(studentWallet: string): IssuanceRequestDbRecord[] {
  const db = getDb();
  return db
    .prepare(`SELECT * FROM issuance_requests WHERE student_wallet = ? ORDER BY created_at DESC`)
    .all(studentWallet.toLowerCase()) as unknown as IssuanceRequestDbRecord[];
}

export function updateIssuanceRequestStatus(params: {
  id: string;
  institutionId: string;
  status: "Approved" | "Rejected";
  reviewedBy: string;
  credentialId?: string | null;
}): boolean {
  const db = getDb();
  const res = db
    .prepare(
      `UPDATE issuance_requests SET status = ?, reviewed_by = ?, credential_id = ?, updated_at = ? WHERE id = ? AND institution_id = ?`
    )
    .run(
      params.status,
      params.reviewedBy.toLowerCase(),
      params.credentialId ?? null,
      Math.floor(Date.now() / 1000),
      params.id,
      params.institutionId
    );
  return res.changes > 0;
}
