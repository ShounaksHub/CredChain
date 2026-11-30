import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { privateKeyToAccount } = require(path.resolve("../../proofid/node_modules/viem/accounts"));

// Publicly known Hardhat deterministic test accounts (synthetic, zero real value)
const ADMIN_PK = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const STUDENT_PK = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
const adminAcct = privateKeyToAccount(ADMIN_PK);
const studentAcct = privateKeyToAccount(STUDENT_PK);

const PORT = 3099;
const BASE = `http://127.0.0.1:${PORT}`;
const PROOFID_DIR = path.resolve("../../proofid");
const MOCK_DB_PATH = path.join(PROOFID_DIR, "lib", "ipfs", "mock-db.json");

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Server did not start in time");
}

function makeProfile(username, fullName) {
  return {
    username,
    fullName,
    university: "Test University",
    department: "Computer Science",
    graduationYear: 2026,
    bio: "Synthetic audit profile",
    skills: ["TypeScript", "Solidity"],
    achievements: [{ title: "Dean List", issuer: "Test Uni", date: "2026" }],
    projects: [{ title: "Audit Project", description: "Desc", tags: ["Web3"] }],
    socials: { github: "https://github.com/test", linkedin: "", portfolio: "" },
  };
}

async function run() {
  if (fs.existsSync(MOCK_DB_PATH)) fs.unlinkSync(MOCK_DB_PATH);

  const nextBin = path.join(PROOFID_DIR, "node_modules", "next", "dist", "bin", "next");
  const server = spawn(process.execPath, [nextBin, "start", "-p", String(PORT), "-H", "127.0.0.1"], {
    cwd: PROOFID_DIR,
    env: {
      ...process.env,
      ADMIN_WALLET: adminAcct.address,
      // Explicitly omit PINATA_JWT to test default local/mock mode
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  const results = [];
  const log = (id, name, expected, actual, status, evidence) => {
    results.push({ id, name, expected, actual, status, evidence });
  };

  try {
    await waitForServer(`${BASE}/`);

    // 1. Security Headers check on /
    const homeRes = await fetch(`${BASE}/`);
    const headers = Object.fromEntries(homeRes.headers.entries());
    log(
      "SEC-HDR-01",
      "HTTP Security Headers & CSP evaluation",
      "Strict CSP without unsafe-eval/unsafe-inline, X-Frame-Options, HSTS",
      `CSP=${headers["content-security-policy"] || "missing"}; XFO=${headers["x-frame-options"]}`,
      headers["content-security-policy"]?.includes("unsafe-eval") ? "CONFIRMED_WEAKNESS" : "PASS",
      {
        "content-security-policy": headers["content-security-policy"],
        "x-frame-options": headers["x-frame-options"],
        "x-content-type-options": headers["x-content-type-options"],
        "referrer-policy": headers["referrer-policy"],
        "strict-transport-security": headers["strict-transport-security"],
      }
    );

    // 2. /api/auth/me wallet check without signature
    const meAdminRes = await fetch(`${BASE}/api/auth/me?wallet=${adminAcct.address}`);
    const meAdminJson = await meAdminRes.json();
    log(
      "AUTH-ME-01",
      "/api/auth/me reveals admin wallet status without authentication",
      "Require authenticated session or avoid unauthenticated admin enumeration",
      `HTTP ${meAdminRes.status}: ${JSON.stringify(meAdminJson)}`,
      meAdminJson.isAdmin === true ? "CONFIRMED_WEAKNESS" : "PASS",
      meAdminJson
    );

    // 3. /api/ipfs/upload signature verification bypass check
    const ts = Date.now();
    const uploadBypassRes = await fetch(`${BASE}/api/ipfs/upload`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-signature": "0x" + "ab".repeat(65), // completely fabricated non-valid signature
        "x-timestamp": String(ts),
      },
      body: JSON.stringify({
        walletAddress: studentAcct.address,
        profile: makeProfile("alice_audit", "Alice Synthetic"),
      }),
    });
    const uploadBypassText = await uploadBypassRes.text();
    log(
      "SEC-UPLOAD-01",
      "/api/ipfs/upload signature verification check (invalid signature)",
      "HTTP 401 Unauthorized: Invalid signature",
      `HTTP ${uploadBypassRes.status}: ${uploadBypassText}`,
      uploadBypassRes.status === 200 ? "CONFIRMED_VULNERABILITY" : "PASS",
      { status: uploadBypassRes.status, body: uploadBypassText }
    );

    // 4. Cross-account username overwrite check via /api/ipfs/upload
    const overwriteRes = await fetch(`${BASE}/api/ipfs/upload`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-signature": "0x" + "cd".repeat(65),
        "x-timestamp": String(Date.now()),
      },
      body: JSON.stringify({
        walletAddress: adminAcct.address, // different wallet claiming same username
        profile: makeProfile("alice_audit", "Overwritten Name"),
      }),
    });
    const resolveAfterOverwrite = await fetch(`${BASE}/api/ipfs/resolve-username?username=alice_audit`);
    const resolvedJson = await resolveAfterOverwrite.json();
    log(
      "SEC-UPLOAD-02",
      "Username hijacking / cross-account overwrite in mock DB",
      "Reject upload attempting to claim an existing username owned by another wallet",
      `Overwrite HTTP ${overwriteRes.status}; resolve-username now points to ${resolvedJson.walletAddress}`,
      resolvedJson.walletAddress?.toLowerCase() === adminAcct.address.toLowerCase()
        ? "CONFIRMED_VULNERABILITY"
        : "PASS",
      resolvedJson
    );

    // 5. /api/admin/students access control & signature replay check
    const unauthAdminRes = await fetch(`${BASE}/api/admin/students`);
    log(
      "AUTHZ-ADMIN-01",
      "/api/admin/students rejects missing auth headers",
      "HTTP 401",
      `HTTP ${unauthAdminRes.status}`,
      unauthAdminRes.status === 401 ? "PASS" : "FAIL",
      { status: unauthAdminRes.status }
    );

    // Non-admin valid signature -> 403
    const studentTs = Date.now();
    const studentMsg = `Login to CredChain\nWallet: ${studentAcct.address.toLowerCase()}\nTimestamp: ${studentTs}`;
    const studentSig = await studentAcct.signMessage({ message: studentMsg });
    const nonAdminRes = await fetch(`${BASE}/api/admin/students`, {
      headers: {
        "x-wallet-address": studentAcct.address,
        "x-signature": studentSig,
        "x-timestamp": String(studentTs),
      },
    });
    log(
      "AUTHZ-ADMIN-02",
      "/api/admin/students rejects valid signature from non-admin wallet",
      "HTTP 403",
      `HTTP ${nonAdminRes.status}`,
      nonAdminRes.status === 403 ? "PASS" : "FAIL",
      { status: nonAdminRes.status }
    );

    // Admin valid signature + replay test
    const adminTs = Date.now();
    const adminMsg = `Login to CredChain\nWallet: ${adminAcct.address.toLowerCase()}\nTimestamp: ${adminTs}`;
    const adminSig = await adminAcct.signMessage({ message: adminMsg });
    const adminRes1 = await fetch(`${BASE}/api/admin/students`, {
      headers: {
        "x-wallet-address": adminAcct.address,
        "x-signature": adminSig,
        "x-timestamp": String(adminTs),
      },
    });
    const adminRes2 = await fetch(`${BASE}/api/admin/students`, {
      headers: {
        "x-wallet-address": adminAcct.address,
        "x-signature": adminSig,
        "x-timestamp": String(adminTs),
      },
    });
    log(
      "AUTH-REPLAY-01",
      "Signed admin auth token replay within 5-minute validity window",
      "Single-use nonce prevents replaying captured signature",
      `First request HTTP ${adminRes1.status}; Replay request HTTP ${adminRes2.status}`,
      adminRes1.status === 200 && adminRes2.status === 200 ? "CONFIRMED_VULNERABILITY" : "PASS",
      { firstStatus: adminRes1.status, replayStatus: adminRes2.status }
    );

    // 6. Rate-limit x-forwarded-for spoofing test on /api/auth/me (limit=5/60s)
    const rlStatuses = [];
    for (let i = 0; i < 7; i++) {
      const r = await fetch(`${BASE}/api/auth/me?wallet=${studentAcct.address}`, {
        headers: { "x-forwarded-for": `198.51.100.${i + 1}` },
      });
      rlStatuses.push(r.status);
    }
    log(
      "SEC-RL-01",
      "Rate limiter bypassable via client-supplied x-forwarded-for header",
      "Rate limit enforced regardless of spoofed x-forwarded-for",
      `7 requests with rotating x-forwarded-for returned statuses: ${rlStatuses.join(", ")}`,
      rlStatuses.every((s) => s === 200) ? "CONFIRMED_VULNERABILITY" : "PASS",
      { statuses: rlStatuses }
    );

    // 7. /api/admin/chain-status test (non-existent wallet on Amoy + invalid input)
    const csBad = await fetch(`${BASE}/api/admin/chain-status?wallet=invalid`);
    const csGood = await fetch(`${BASE}/api/admin/chain-status?wallet=${studentAcct.address}`);
    const csGoodJson = await csGood.json();
    log(
      "API-CHAIN-01",
      "/api/admin/chain-status behavior on invalid wallet and default Amoy RPC",
      "400 on invalid wallet; reliable RPC read",
      `Invalid=${csBad.status}; Valid=${csGood.status} body=${JSON.stringify(csGoodJson)}`,
      csBad.status === 400 ? (csGoodJson.error ? "CONFIRMED_WEAKNESS" : "PASS") : "FAIL",
      { invalidStatus: csBad.status, validBody: csGoodJson }
    );

    // 8. Check XSS payload storage in profile bio/title (returned as JSON, React escapes on render, verify response & headers)
    const xssRes = await fetch(`${BASE}/api/ipfs/upload`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-signature": "0x" + "ef".repeat(65),
        "x-timestamp": String(Date.now()),
      },
      body: JSON.stringify({
        walletAddress: studentAcct.address,
        profile: makeProfile("xss_test_user", "<script>alert(1)</script>"),
      }),
    });
    const xssUploadJson = await xssRes.json();
    const xssCatRes = await fetch(`${BASE}/api/ipfs/cat?cid=${xssUploadJson.cid}`);
    const xssCatCT = xssCatRes.headers.get("content-type");
    log(
      "SEC-XSS-01",
      "Profile input sanitization & Content-Type on /api/ipfs/cat",
      "Reject or sanitize script tags; serve JSON content-type",
      `Upload HTTP ${xssRes.status}; cat Content-Type=${xssCatCT}`,
      xssRes.status === 200 ? "INFO" : "PASS",
      { uploadStatus: xssRes.status, cid: xssUploadJson.cid, contentType: xssCatCT }
    );

    // 9. Check /api/ipfs/cat rejects path traversal / SSRF
    const catBad = await fetch(`${BASE}/api/ipfs/cat?cid=../../etc/passwd`);
    log(
      "SEC-INPUT-01",
      "/api/ipfs/cat path traversal / malformed CID rejection",
      "HTTP 400",
      `HTTP ${catBad.status}`,
      catBad.status === 400 ? "PASS" : "FAIL",
      { status: catBad.status }
    );

    // 10. Check /api/ipfs/resolve-username & resolve-wallet after upload
    const resUser = await fetch(`${BASE}/api/ipfs/resolve-username?username=xss_test_user`);
    const resWal = await fetch(`${BASE}/api/ipfs/resolve-wallet?walletAddress=${studentAcct.address}`);
    log(
      "API-IPFS-01",
      "Mock IPFS resolve-username & resolve-wallet roundtrip",
      "HTTP 200 with matching CID",
      `resolve-username=${resUser.status}, resolve-wallet=${resWal.status}`,
      resUser.status === 200 && resWal.status === 200 ? "PASS" : "FAIL",
      { userStatus: resUser.status, walletStatus: resWal.status }
    );

    fs.writeFileSync(
      path.resolve("../evidence/api_security_results.json"),
      JSON.stringify({ timestamp: new Date().toISOString(), results }, null, 2)
    );
    console.log(JSON.stringify(results, null, 2));
  } finally {
    server.kill("SIGTERM");
    if (fs.existsSync(MOCK_DB_PATH)) fs.unlinkSync(MOCK_DB_PATH);
  }
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
