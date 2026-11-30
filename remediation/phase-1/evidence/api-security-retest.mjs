import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { privateKeyToAccount } = require(path.resolve("../../../proofid/node_modules/viem/accounts"));
const { getAddress } = require(path.resolve("../../../proofid/node_modules/viem"));

const ADMIN_PK = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const STUDENT_A_PK = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
const STUDENT_B_PK = "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a";

const adminAcct = privateKeyToAccount(ADMIN_PK);
const acctA = privateKeyToAccount(STUDENT_A_PK);
const acctB = privateKeyToAccount(STUDENT_B_PK);

const PORT = 3096;
const BASE = `http://127.0.0.1:${PORT}`;
const PROOFID_DIR = path.resolve("../../../proofid");
const TEST_DB_PATH = path.resolve("./test_api_retest.db");

async function waitForServer(url, timeoutMs = 25000) {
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

function buildSiwe(challenge, address, overrides = {}) {
  return [
    `${overrides.domain ?? challenge.domain} wants you to sign in with your Ethereum account:`,
    getAddress(address),
    "",
    overrides.statement ?? challenge.statement,
    "",
    `URI: ${overrides.uri ?? challenge.uri}`,
    `Version: 1`,
    `Chain ID: ${overrides.chainId ?? challenge.chainId}`,
    `Nonce: ${overrides.nonce ?? challenge.nonce}`,
    `Issued At: ${overrides.issuedAt ?? new Date().toISOString()}`,
    `Expiration Time: ${overrides.expirationTime ?? new Date(challenge.expiresAt).toISOString()}`,
  ].join("\n");
}

function makeProfile(username, fullName) {
  return {
    username,
    fullName,
    university: "Test University",
    department: "Computer Science",
    graduationYear: 2026,
    bio: "Phase 1 security regression profile",
    skills: ["Solidity"],
    achievements: [{ title: "Fellowship", issuer: "Test Uni", date: "2026" }],
    projects: [{ title: "Proj", description: "Desc", tags: ["Web3"] }],
    socials: { github: "", linkedin: "", portfolio: "" },
  };
}

function extractCookie(res) {
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) return "";
  return setCookie.split(";")[0];
}

async function loginAccount(acct) {
  const nRes = await fetch(`${BASE}/api/auth/nonce`);
  const ch = await nRes.json();
  const msg = buildSiwe(ch, acct.address);
  const sig = await acct.signMessage({ message: msg });
  const vRes = await fetch(`${BASE}/api/auth/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: msg, signature: sig }),
  });
  return { status: vRes.status, cookie: extractCookie(vRes), body: await vRes.json(), msg, sig, ch };
}

async function run() {
  for (const f of [TEST_DB_PATH, `${TEST_DB_PATH}-wal`, `${TEST_DB_PATH}-shm`]) {
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }

  const nextBin = path.join(PROOFID_DIR, "node_modules", "next", "dist", "bin", "next");
  const server = spawn(process.execPath, [nextBin, "start", "-p", String(PORT), "-H", "127.0.0.1"], {
    cwd: PROOFID_DIR,
    env: {
      ...process.env,
      ADMIN_WALLET: adminAcct.address,
      ALLOW_LOCAL_DB: "1",
      ALLOW_INSECURE_LOCAL_COOKIE: "1",
      CREDCHAIN_DB_PATH: TEST_DB_PATH,
      RATE_LIMIT_AUTH_REQ: "50",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const results = [];
  const rec = (id, origResult, expected, actual, pass, evidence) => {
    results.push({ id, origResult, expected, actual, status: pass ? "PASS" : "FAIL", evidence });
  };

  try {
    await waitForServer(`${BASE}/`);

    // 1. SEC-UPLOAD-01: Unauthenticated upload & forged signature -> 401
    const upUnauth = await fetch(`${BASE}/api/ipfs/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-signature": "0x" + "ab".repeat(65) },
      body: JSON.stringify({ walletAddress: acctA.address, profile: makeProfile("alice_sec", "Alice") }),
    });
    rec("SEC-UPLOAD-01", "HTTP 200 bypass", "HTTP 401", `HTTP ${upUnauth.status}`, upUnauth.status === 401, { status: upUnauth.status });

    // 2. AUTH-ME-01: Unauthenticated /api/auth/me -> 401
    const meUnauth = await fetch(`${BASE}/api/auth/me?wallet=${adminAcct.address}`);
    rec("AUTH-ME-01", "HTTP 200 {isAdmin:true}", "HTTP 401", `HTTP ${meUnauth.status}`, meUnauth.status === 401, { status: meUnauth.status });

    // 3. SIWE negative tests: wrong domain, wrong chainId, invalid sig, replay, concurrent nonce
    const n1 = await (await fetch(`${BASE}/api/auth/nonce`)).json();
    const badDomMsg = buildSiwe(n1, acctA.address, { domain: "evil.example" });
    const badDomSig = await acctA.signMessage({ message: badDomMsg });
    const badDomRes = await fetch(`${BASE}/api/auth/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: badDomMsg, signature: badDomSig }),
    });
    rec("SIWE-DOMAIN", "N/A", "HTTP 401", `HTTP ${badDomRes.status}`, badDomRes.status === 401, {});

    const badChainMsg = buildSiwe(n1, acctA.address, { chainId: 1 });
    const badChainSig = await acctA.signMessage({ message: badChainMsg });
    const badChainRes = await fetch(`${BASE}/api/auth/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: badChainMsg, signature: badChainSig }),
    });
    rec("SIWE-CHAIN", "N/A", "HTTP 401", `HTTP ${badChainRes.status}`, badChainRes.status === 401, {});

    // Bad signature
    const goodMsg = buildSiwe(n1, acctA.address);
    const wrongWalletSig = await acctB.signMessage({ message: goodMsg });
    const mismatchRes = await fetch(`${BASE}/api/auth/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: goodMsg, signature: wrongWalletSig }),
    });
    rec("SIWE-MISMATCH", "N/A", "HTTP 401", `HTTP ${mismatchRes.status}`, mismatchRes.status === 401, {});

    // Concurrent same-nonce race test
    const validSig = await acctA.signMessage({ message: goodMsg });
    const [race1, race2] = await Promise.all([
      fetch(`${BASE}/api/auth/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: goodMsg, signature: validSig }),
      }),
      fetch(`${BASE}/api/auth/verify`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: goodMsg, signature: validSig }),
      }),
    ]);
    const raceStatuses = [race1.status, race2.status].sort();
    rec("SIWE-CONCURRENT-NONCE", "N/A", "Exactly one 200 and one 401", raceStatuses.join(","), raceStatuses[0] === 200 && raceStatuses[1] === 401, { raceStatuses });

    // AUTH-REPLAY-01: Replaying the consumed SIWE message
    const replayRes = await fetch(`${BASE}/api/auth/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: goodMsg, signature: validSig }),
    });
    rec("AUTH-REPLAY-01", "HTTP 200 replay", "HTTP 401", `HTTP ${replayRes.status}`, replayRes.status === 401, { status: replayRes.status });

    // Cross-site CSRF check
    const csrfRes = await fetch(`${BASE}/api/auth/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Origin": "https://evil.example" },
      body: JSON.stringify({ message: goodMsg, signature: validSig }),
    });
    rec("CSRF-ORIGIN-01", "N/A", "HTTP 403", `HTTP ${csrfRes.status}`, csrfRes.status === 403, {});

    // 4. Login A and B properly
    const sessA = await loginAccount(acctA);
    const sessB = await loginAccount(acctB);

    // Legitimate upload by A
    const upA = await fetch(`${BASE}/api/ipfs/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessA.cookie },
      body: JSON.stringify({ profile: makeProfile("alice_sec", "Alice A") }),
    });
    rec("UPLOAD-LEGIT-A", "N/A", "HTTP 200", `HTTP ${upA.status}`, upA.status === 200, {});

    // Authenticated B tries to modify A's walletAddress -> 403
    const upBForA = await fetch(`${BASE}/api/ipfs/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessB.cookie },
      body: JSON.stringify({ walletAddress: acctA.address, profile: makeProfile("bob_sec", "Bob B") }),
    });
    rec("UPLOAD-CROSS-WALLET", "HTTP 200", "HTTP 403", `HTTP ${upBForA.status}`, upBForA.status === 403, {});

    // SEC-UPLOAD-02: Authenticated B tries to claim A's username "alice_sec" -> 409
    const upHijack = await fetch(`${BASE}/api/ipfs/upload`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: sessB.cookie },
      body: JSON.stringify({ profile: makeProfile("alice_sec", "Hijacked") }),
    });
    const resolvedAfter = await (await fetch(`${BASE}/api/ipfs/resolve-username?username=alice_sec`)).json();
    rec(
      "SEC-UPLOAD-02",
      "HTTP 200 hijack",
      "HTTP 409 & owner unchanged",
      `HTTP ${upHijack.status}, owner=${resolvedAfter.walletAddress}`,
      upHijack.status === 409 && resolvedAfter.walletAddress === acctA.address.toLowerCase(),
      { status: upHijack.status, owner: resolvedAfter.walletAddress }
    );

    // Concurrent duplicate username claim
    const [cu1, cu2] = await Promise.all([
      fetch(`${BASE}/api/ipfs/upload`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: sessA.cookie },
        body: JSON.stringify({ profile: makeProfile("race_user", "Race A") }),
      }),
      fetch(`${BASE}/api/ipfs/upload`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: sessB.cookie },
        body: JSON.stringify({ profile: makeProfile("race_user", "Race B") }),
      }),
    ]);
    const cuStatuses = [cu1.status, cu2.status].sort();
    rec("UPLOAD-CONCURRENT-USERNAME", "N/A", "Exactly one 200 and one 409", cuStatuses.join(","), cuStatuses[0] === 200 && cuStatuses[1] === 409, { cuStatuses });

    // 5. Admin authorization checks
    const admUnauth = await fetch(`${BASE}/api/admin/students`);
    rec("AUTHZ-ADMIN-01", "HTTP 401", "HTTP 401", `HTTP ${admUnauth.status}`, admUnauth.status === 401, {});

    const admNonAdmin = await fetch(`${BASE}/api/admin/students`, { headers: { Cookie: sessA.cookie } });
    rec("AUTHZ-ADMIN-02", "HTTP 403", "HTTP 403", `HTTP ${admNonAdmin.status}`, admNonAdmin.status === 403, {});

    const sessAdmin = await loginAccount(adminAcct);
    const admOk = await fetch(`${BASE}/api/admin/students`, { headers: { Cookie: sessAdmin.cookie } });
    rec("AUTHZ-ADMIN-OK", "N/A", "HTTP 200", `HTTP ${admOk.status}`, admOk.status === 200, {});

    // 6. Logout invalidates session
    await fetch(`${BASE}/api/auth/logout`, { method: "POST", headers: { Cookie: sessA.cookie } });
    const meAfterLogout = await fetch(`${BASE}/api/auth/me`, { headers: { Cookie: sessA.cookie } });
    rec("AUTH-LOGOUT", "N/A", "HTTP 401 after logout", `HTTP ${meAfterLogout.status}`, meAfterLogout.status === 401, {});

    fs.writeFileSync(
      path.resolve("./api_security_retest_results.json"),
      JSON.stringify({ timestamp: new Date().toISOString(), results }, null, 2)
    );
    console.log(JSON.stringify(results, null, 2));
  } finally {
    server.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 500));
    for (const f of [TEST_DB_PATH, `${TEST_DB_PATH}-wal`, `${TEST_DB_PATH}-shm`]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
  }
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
