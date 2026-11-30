import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const PROOFID_DIR = path.resolve("../../../proofid");
const TEST_DB_PATH = path.resolve("./test_rl.db");

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error("Server failed to start");
}

async function testRateLimit() {
  for (const f of [TEST_DB_PATH, `${TEST_DB_PATH}-wal`, `${TEST_DB_PATH}-shm`]) {
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }
  const PORT = 3095;
  const BASE = `http://127.0.0.1:${PORT}`;
  const nextBin = path.join(PROOFID_DIR, "node_modules", "next", "dist", "bin", "next");
  const server = spawn(process.execPath, [nextBin, "start", "-p", String(PORT), "-H", "127.0.0.1"], {
    cwd: PROOFID_DIR,
    env: {
      ...process.env,
      ALLOW_LOCAL_DB: "1",
      CREDCHAIN_DB_PATH: TEST_DB_PATH,
      RATE_LIMIT_AUTH_REQ: "5",
      RATE_LIMIT_AUTH_WINDOW: "60 s",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  try {
    await waitForServer(`${BASE}/`);
    const statuses = [];
    for (let i = 0; i < 8; i++) {
      const r = await fetch(`${BASE}/api/auth/nonce`, {
        headers: { "x-forwarded-for": `198.51.100.${i + 10}` },
      });
      statuses.push(r.status);
    }
    const rlPass = statuses.slice(0, 5).every((s) => s === 200) && statuses.slice(5).every((s) => s === 429);
    return { id: "SEC-RL-01", statuses, pass: rlPass };
  } finally {
    server.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 400));
    for (const f of [TEST_DB_PATH, `${TEST_DB_PATH}-wal`, `${TEST_DB_PATH}-shm`]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  }
}

async function testProdFailClosed() {
  const PORT = 3094;
  const BASE = `http://127.0.0.1:${PORT}`;
  const nextBin = path.join(PROOFID_DIR, "node_modules", "next", "dist", "bin", "next");
  // Production mode WITHOUT ALLOW_LOCAL_DB, PINATA_JWT, or UPSTASH_REDIS_REST_URL
  const server = spawn(process.execPath, [nextBin, "start", "-p", String(PORT), "-H", "127.0.0.1"], {
    cwd: PROOFID_DIR,
    env: {
      ...process.env,
      NODE_ENV: "production",
      ALLOW_LOCAL_DB: "0",
      PINATA_JWT: "",
      UPSTASH_REDIS_REST_URL: "",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  try {
    await waitForServer(`${BASE}/`);
    const nonceRes = await fetch(`${BASE}/api/auth/nonce`);
    const uploadRes = await fetch(`${BASE}/api/ipfs/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    // Both must fail closed (429/503 on nonce when Redis absent, 401 on unauthenticated upload)
    return {
      id: "PROD-FAIL-CLOSED",
      nonceStatus: nonceRes.status,
      uploadStatus: uploadRes.status,
      pass: (nonceRes.status === 429 || nonceRes.status === 503) && uploadRes.status === 401,
    };
  } finally {
    server.kill("SIGTERM");
  }
}

async function run() {
  const rl = await testRateLimit();
  const prod = await testProdFailClosed();
  const out = [rl, prod];
  fs.writeFileSync(path.resolve("./ratelimit_prod_results.json"), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
