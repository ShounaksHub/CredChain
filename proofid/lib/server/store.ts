import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

export class UsernameTakenError extends Error {
  constructor(username: string) {
    super(`Username "${username}" is already claimed by another wallet`);
    this.name = "UsernameTakenError";
  }
}

export class StorageUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StorageUnavailableError";
  }
}

export interface StoredSession {
  sid: string;
  walletAddress: string;
  chainId: number;
  issuedAt: number;
  expiresAt: number;
}

export interface StoredProfile {
  walletAddress: string;
  username: string;
  cid: string;
  profile: Record<string, unknown>;
  updatedAt: string;
}

export function isLocalDbAllowed(): boolean {
  return process.env.NODE_ENV !== "production" || process.env.ALLOW_LOCAL_DB === "1";
}

let dbInstance: DatabaseSync | null = null;
let dbPathInUse: string | null = null;

function getDb(): DatabaseSync {
  const targetPath =
    process.env.CREDCHAIN_DB_PATH ||
    path.join(process.cwd(), ".data", "credchain.db");

  if (dbInstance && dbPathInUse === targetPath) {
    return dbInstance;
  }

  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA synchronous = NORMAL;

    CREATE TABLE IF NOT EXISTS nonces (
      nonce TEXT PRIMARY KEY,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      sid TEXT PRIMARY KEY,
      wallet_address TEXT NOT NULL,
      chain_id INTEGER NOT NULL,
      issued_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS profiles (
      wallet_address TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      cid TEXT NOT NULL,
      profile_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rate_limits (
      rl_key TEXT PRIMARY KEY,
      count INTEGER NOT NULL,
      reset_at INTEGER NOT NULL
    );
  `);

  dbInstance = db;
  dbPathInUse = targetPath;
  return db;
}

function runImmediate<T>(db: DatabaseSync, fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const res = fn();
    db.exec("COMMIT");
    return res;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

// ── Nonces ─────────────────────────────────────────────────────────────

export function createNonceRecord(ttlMs = 5 * 60 * 1000): { nonce: string; expiresAt: number } {
  if (!isLocalDbAllowed() && !process.env.UPSTASH_REDIS_REST_URL) {
    throw new StorageUnavailableError("Auth nonce store is not configured for production");
  }
  const db = getDb();
  const nonce = crypto.randomBytes(16).toString("hex");
  const now = Date.now();
  const expiresAt = now + ttlMs;

  runImmediate(db, () => {
    db.prepare("DELETE FROM nonces WHERE expires_at <= ?").run(now);
    db.prepare("INSERT INTO nonces (nonce, expires_at) VALUES (?, ?)").run(nonce, expiresAt);
  });

  return { nonce, expiresAt };
}

export function consumeNonceAtomic(nonce: string): boolean {
  if (!isLocalDbAllowed() && !process.env.UPSTASH_REDIS_REST_URL) {
    throw new StorageUnavailableError("Auth nonce store is not configured for production");
  }
  const db = getDb();
  const now = Date.now();

  return runImmediate(db, () => {
    const result = db
      .prepare("DELETE FROM nonces WHERE nonce = ? AND expires_at > ?")
      .run(nonce, now);
    return Number(result.changes) === 1;
  });
}

// ── Sessions ───────────────────────────────────────────────────────────

export function createSessionRecord(
  walletAddress: string,
  chainId: number,
  ttlMs = 24 * 60 * 60 * 1000
): StoredSession {
  const db = getDb();
  const sid = crypto.randomBytes(32).toString("hex");
  const now = Date.now();
  const expiresAt = now + ttlMs;
  const cleanWallet = walletAddress.toLowerCase();

  runImmediate(db, () => {
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(now);
    db.prepare(
      "INSERT INTO sessions (sid, wallet_address, chain_id, issued_at, expires_at) VALUES (?, ?, ?, ?, ?)"
    ).run(sid, cleanWallet, chainId, now, expiresAt);
  });

  return { sid, walletAddress: cleanWallet, chainId, issuedAt: now, expiresAt };
}

export function getSessionRecord(sid: string): StoredSession | null {
  if (!sid || !/^[a-f0-9]{64}$/.test(sid)) return null;
  const db = getDb();
  const now = Date.now();
  const row = db
    .prepare(
      "SELECT sid, wallet_address, chain_id, issued_at, expires_at FROM sessions WHERE sid = ?"
    )
    .get(sid) as
    | {
        sid: string;
        wallet_address: string;
        chain_id: number;
        issued_at: number;
        expires_at: number;
      }
    | undefined;

  if (!row) return null;
  if (row.expires_at <= now) {
    db.prepare("DELETE FROM sessions WHERE sid = ?").run(sid);
    return null;
  }

  return {
    sid: row.sid,
    walletAddress: row.wallet_address,
    chainId: row.chain_id,
    issuedAt: row.issued_at,
    expiresAt: row.expires_at,
  };
}

export function deleteSessionRecord(sid: string): void {
  if (!sid) return;
  const db = getDb();
  db.prepare("DELETE FROM sessions WHERE sid = ?").run(sid);
}

// ── Profiles (Atomic local persistence when PINATA_JWT is absent) ──────

export function saveLocalProfileAtomic(
  walletAddress: string,
  username: string,
  profile: Record<string, unknown>
): string {
  if (!isLocalDbAllowed()) {
    throw new StorageUnavailableError("Local profile fallback is disabled in production");
  }

  const db = getDb();
  const cleanWallet = walletAddress.toLowerCase();
  const cleanUsername = username.trim().toLowerCase();
  const now = new Date().toISOString();
  const hashHex = crypto
    .createHash("sha256")
    .update(`${cleanWallet}:${cleanUsername}:${now}`)
    .digest("hex")
    .slice(0, 24);
  // 46-char Qm-prefixed alphanumeric identifier compatible with cidSchema
  const cid = `QmLocalCredChain${hashHex}000000`.slice(0, 46);
  const jsonStr = JSON.stringify(profile);

  runImmediate(db, () => {
    const existing = db
      .prepare("SELECT wallet_address FROM profiles WHERE username = ?")
      .get(cleanUsername) as { wallet_address: string } | undefined;

    if (existing && existing.wallet_address !== cleanWallet) {
      throw new UsernameTakenError(cleanUsername);
    }

    db.prepare(
      `INSERT INTO profiles (wallet_address, username, cid, profile_json, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(wallet_address) DO UPDATE SET
         username = excluded.username,
         cid = excluded.cid,
         profile_json = excluded.profile_json,
         updated_at = excluded.updated_at`
    ).run(cleanWallet, cleanUsername, cid, jsonStr, now);
  });

  return cid;
}

export function getLocalProfileByUsername(username: string): StoredProfile | null {
  if (!isLocalDbAllowed()) return null;
  const db = getDb();
  const row = db
    .prepare(
      "SELECT wallet_address, username, cid, profile_json, updated_at FROM profiles WHERE username = ?"
    )
    .get(username.trim().toLowerCase()) as
    | {
        wallet_address: string;
        username: string;
        cid: string;
        profile_json: string;
        updated_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    walletAddress: row.wallet_address,
    username: row.username,
    cid: row.cid,
    profile: JSON.parse(row.profile_json),
    updatedAt: row.updated_at,
  };
}

export function getLocalProfileByWallet(walletAddress: string): StoredProfile | null {
  if (!isLocalDbAllowed()) return null;
  const db = getDb();
  const row = db
    .prepare(
      "SELECT wallet_address, username, cid, profile_json, updated_at FROM profiles WHERE wallet_address = ?"
    )
    .get(walletAddress.trim().toLowerCase()) as
    | {
        wallet_address: string;
        username: string;
        cid: string;
        profile_json: string;
        updated_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    walletAddress: row.wallet_address,
    username: row.username,
    cid: row.cid,
    profile: JSON.parse(row.profile_json),
    updatedAt: row.updated_at,
  };
}

export function getLocalProfileByCid(cid: string): StoredProfile | null {
  if (!isLocalDbAllowed()) return null;
  const db = getDb();
  const row = db
    .prepare(
      "SELECT wallet_address, username, cid, profile_json, updated_at FROM profiles WHERE cid = ?"
    )
    .get(cid) as
    | {
        wallet_address: string;
        username: string;
        cid: string;
        profile_json: string;
        updated_at: string;
      }
    | undefined;
  if (!row) return null;
  return {
    walletAddress: row.wallet_address,
    username: row.username,
    cid: row.cid,
    profile: JSON.parse(row.profile_json),
    updatedAt: row.updated_at,
  };
}

export function listLocalProfiles(): StoredProfile[] {
  if (!isLocalDbAllowed()) return [];
  const db = getDb();
  const rows = db
    .prepare(
      "SELECT wallet_address, username, cid, profile_json, updated_at FROM profiles ORDER BY updated_at DESC"
    )
    .all() as Array<{
    wallet_address: string;
    username: string;
    cid: string;
    profile_json: string;
    updated_at: string;
  }>;
  return rows.map((row) => ({
    walletAddress: row.wallet_address,
    username: row.username,
    cid: row.cid,
    profile: JSON.parse(row.profile_json),
    updatedAt: row.updated_at,
  }));
}

// ── Bounded Atomic Rate Limiting ───────────────────────────────────────

export function checkLocalRateLimitAtomic(
  key: string,
  limit: number,
  windowMs: number
): { success: boolean; limit: number; remaining: number; resetTime: number } {
  const db = getDb();
  const now = Date.now();

  return runImmediate(db, () => {
    // Periodic bound: remove expired rows and cap total table size at 10,000 keys
    db.prepare("DELETE FROM rate_limits WHERE reset_at <= ?").run(now);
    const row = db
      .prepare("SELECT count, reset_at FROM rate_limits WHERE rl_key = ?")
      .get(key) as { count: number; reset_at: number } | undefined;

    if (!row) {
      const countRow = db.prepare("SELECT COUNT(*) as c FROM rate_limits").get() as { c: number };
      if (countRow.c >= 10000) {
        db.prepare(
          "DELETE FROM rate_limits WHERE rl_key IN (SELECT rl_key FROM rate_limits ORDER BY reset_at ASC LIMIT 1000)"
        ).run();
      }
      const resetAt = now + windowMs;
      db.prepare("INSERT INTO rate_limits (rl_key, count, reset_at) VALUES (?, 1, ?)").run(
        key,
        resetAt
      );
      return { success: true, limit, remaining: Math.max(0, limit - 1), resetTime: resetAt };
    }

    if (row.count >= limit) {
      return { success: false, limit, remaining: 0, resetTime: row.reset_at };
    }

    const nextCount = row.count + 1;
    db.prepare("UPDATE rate_limits SET count = ? WHERE rl_key = ?").run(nextCount, key);
    return {
      success: true,
      limit,
      remaining: Math.max(0, limit - nextCount),
      resetTime: row.reset_at,
    };
  });
}
