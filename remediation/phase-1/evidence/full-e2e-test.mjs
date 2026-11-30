import { spawn, execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(path.resolve("../../../audit/test-scripts/node_modules/playwright-core"));
const {
  createPublicClient,
  createWalletClient,
  http,
} = require(path.resolve("../../../proofid/node_modules/viem"));
const { privateKeyToAccount } = require(path.resolve("../../../proofid/node_modules/viem/accounts"));
const { hardhat } = require(path.resolve("../../../proofid/node_modules/viem/chains"));
const { DatabaseSync } = require("node:sqlite");

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const CONTRACTS_DIR = path.resolve("../../../proofid-contracts/proofid-contracts");
const PROOFID_DIR = path.resolve("../../../proofid");
const SCREENSHOTS_DIR = path.resolve("../screenshots");
const TEST_DB_PATH = path.resolve("./test_e2e.db");

const ADMIN_PK = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const STUDENT_PK = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
const adminAcct = privateKeyToAccount(ADMIN_PK);
const studentAcct = privateKeyToAccount(STUDENT_PK);

const HARDHAT_RPC = "http://127.0.0.1:8545";
const NEXT_PORT = 3093;
const BASE = `http://127.0.0.1:${NEXT_PORT}`;

async function waitForRpc(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }),
      });
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Hardhat node failed to start");
}

async function waitForHttp(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Next server failed to start");
}

async function bridgeWalletToPage(page, account, chainHex = "0x7a69", preconnected = false) {
  const walletClient = createWalletClient({
    account,
    chain: hardhat,
    transport: http(HARDHAT_RPC),
  });
  const publicClient = createPublicClient({
    chain: hardhat,
    transport: http(HARDHAT_RPC),
  });

  await page.exposeFunction("__bridgeRpc", async (method, params) => {
    if (method === "personal_sign") {
      let message = params[0];
      if (typeof message === "string" && message.startsWith("0x")) {
        message = Buffer.from(message.slice(2), "hex").toString("utf8");
      }
      return await account.signMessage({ message });
    }
    if (method === "eth_sendTransaction") {
      const tx = params[0] || {};
      const hash = await walletClient.sendTransaction({
        to: tx.to,
        data: tx.data,
        value: tx.value ? BigInt(tx.value) : 0n,
      });
      return hash;
    }
    if (method === "eth_getBlockByNumber" || method === "eth_call" || method === "eth_estimateGas" || method === "eth_getTransactionReceipt" || method === "eth_getTransactionByHash" || method === "eth_blockNumber" || method === "eth_getBalance" || method === "eth_getCode") {
      return await publicClient.request({ method, params });
    }
    return await publicClient.request({ method, params });
  });

  await page.addInitScript(`
    (() => {
      const addr = "${account.address.toLowerCase()}";
      const storageKey = "__e2e_conn_" + addr;
      if (${preconnected}) sessionStorage.setItem(storageKey, "1");
      window.__e2eRejectNextTx = false;
      window.__e2eChainHex = "${chainHex}";
      const listeners = {};
      window.ethereum = {
        isMetaMask: true,
        get selectedAddress() { return sessionStorage.getItem(storageKey) ? addr : null; },
        get chainId() { return window.__e2eChainHex; },
        get networkVersion() { return String(parseInt(window.__e2eChainHex, 16)); },
        on(ev, fn) { (listeners[ev] = listeners[ev] || []).push(fn); },
        removeListener(ev, fn) {
          if (!listeners[ev]) return;
          listeners[ev] = listeners[ev].filter(f => f !== fn);
        },
        async request({ method, params }) {
          if (method === "eth_requestAccounts") {
            sessionStorage.setItem(storageKey, "1");
            return [addr];
          }
          if (method === "eth_accounts") {
            return sessionStorage.getItem(storageKey) ? [addr] : [];
          }
          if (method === "eth_chainId") return window.__e2eChainHex;
          if (method === "net_version") return String(parseInt(window.__e2eChainHex, 16));
          if (method === "eth_sendTransaction" && window.__e2eRejectNextTx) {
            window.__e2eRejectNextTx = false;
            throw new Error("User rejected the request.");
          }
          return await window.__bridgeRpc(method, params || []);
        }
      };
    })();
  `);
}

async function run() {
  for (const f of [TEST_DB_PATH, `${TEST_DB_PATH}-wal`, `${TEST_DB_PATH}-shm`]) {
    if (fs.existsSync(f)) fs.unlinkSync(f);
  }

  // 1. Start local Hardhat node
  const hhNode = spawn(process.execPath, [path.join(CONTRACTS_DIR, "node_modules", "hardhat", "internal", "cli", "cli.js"), "node", "--port", "8545"], {
    cwd: CONTRACTS_DIR,
    stdio: ["ignore", "pipe", "pipe"],
  });

  let nextServer = null;
  let browser = null;
  const steps = [];
  const rec = (id, name, pass, details = "") => {
    steps.push({ id, name, status: pass ? "PASS" : "FAIL", details });
  };

  try {
    await waitForRpc(HARDHAT_RPC);

    // 2. Deploy ProofIDRegistry locally
    const deployOut = execSync("npx hardhat run scripts/deploy.ts --network localhost", {
      cwd: CONTRACTS_DIR,
      encoding: "utf8",
    });
    const addrMatch = deployOut.match(/Contract Address:\s+(0x[a-fA-F0-9]{40})/);
    if (!addrMatch) throw new Error("Failed to parse deployed contract address:\n" + deployOut);
    const contractAddr = addrMatch[1];
    rec("E2E-DEPLOY", "Deploy corrected ProofIDRegistry to local Hardhat node", true, `Deployed at ${contractAddr}`);

    // 3. Build Next.js pointing at local Hardhat 31337
    execSync("npm run build", {
      cwd: PROOFID_DIR,
      env: {
        ...process.env,
        NEXT_PUBLIC_CHAIN_ID: "31337",
        NEXT_PUBLIC_PROOFID_REGISTRY_ADDRESS: contractAddr,
        NEXT_PUBLIC_RPC_URL: HARDHAT_RPC,
      },
      stdio: "pipe",
    });

    // 4. Start Next.js production server
    const nextBin = path.join(PROOFID_DIR, "node_modules", "next", "dist", "bin", "next");
    nextServer = spawn(process.execPath, [nextBin, "start", "-p", String(NEXT_PORT), "-H", "127.0.0.1"], {
      cwd: PROOFID_DIR,
      env: {
        ...process.env,
        NEXT_PUBLIC_CHAIN_ID: "31337",
        NEXT_PUBLIC_PROOFID_REGISTRY_ADDRESS: contractAddr,
        NEXT_PUBLIC_RPC_URL: HARDHAT_RPC,
        RPC_URL: HARDHAT_RPC,
        ADMIN_WALLET: adminAcct.address,
        ALLOW_LOCAL_DB: "1",
        ALLOW_INSECURE_LOCAL_COOKIE: "1",
        CREDCHAIN_DB_PATH: TEST_DB_PATH,
        RATE_LIMIT_AUTH_REQ: "100",
        RATE_LIMIT_WRITE_REQ: "100",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await waitForHttp(`${BASE}/`);

    browser = await chromium.launch({
      executablePath: CHROME_PATH,
      headless: true,
      args: ["--no-sandbox", "--disable-gpu"],
    });

    // ── STUDENT FLOW ──
    const ctxStudent = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const pageS = await ctxStudent.newPage();
    await bridgeWalletToPage(pageS, studentAcct, "0x7a69", false);

    await pageS.goto(`${BASE}/`, { waitUntil: "networkidle" });
    pageS.on("console", (m) => { if (m.type() === "error") console.error("[PAGE_S_ERR]", m.text()); });
    pageS.on("response", async (r) => {
      if (r.status() >= 400 && r.url().includes("/api/")) {
        console.error("[API_ERR]", r.status(), r.url(), await r.text().catch(() => ""));
      }
    });
    await pageS.getByRole("button", { name: /Connect MetaMask/i }).first().click();
    try {
      await pageS.waitForURL("**/create-profile", { timeout: 15000 });
    } catch (e) {
      console.error("URL_AFTER_CLICK:", pageS.url(), "TEXT:", (await pageS.locator("body").innerText()).slice(0, 400));
      throw e;
    }
    rec("E2E-01-CONNECT", "Student connects wallet and routes to /create-profile", pageS.url().includes("/create-profile"), pageS.url());

    // Fill profile
    await pageS.locator("#username").fill("e2e_student");
    await pageS.waitForTimeout(400);
    await pageS.locator("#fullName").fill("Alex E2E");
    await pageS.locator("#university").fill("National Forensic Sciences University");
    await pageS.locator("#department").fill("Cybersecurity");
    await pageS.locator("#grad-year").fill("2026");
    await pageS.locator("#bio").fill("Testing genuine Hardhat + SIWE flow.");
    await pageS.getByPlaceholder("Add a skill, e.g. Rust").fill("Solidity");
    await pageS.getByRole("button", { name: "Add", exact: true }).click();
    await pageS.getByPlaceholder("Hackathon Winner").fill("Dean Award");
    await pageS.getByPlaceholder("Google").fill("NFSU");
    await pageS.getByPlaceholder("Mar 2026").fill("2026");

    // Test rejected wallet transaction first
    await pageS.evaluate(() => { window.__e2eRejectNextTx = true; });
    await pageS.getByRole("button", { name: "Create Profile" }).click();
    await pageS.waitForTimeout(1500);
    const stayedOnCreate = pageS.url().includes("/create-profile");
    rec("E2E-02-REJECT-TX", "Rejected MetaMask transaction keeps student on /create-profile safely", stayedOnCreate, pageS.url());

    // Submit real transaction
    await pageS.getByRole("button", { name: "Create Profile" }).click();
    await pageS.waitForURL("**/dashboard", { timeout: 25000 });
    await pageS.waitForSelector("text=Not Verified", { timeout: 15000 });
    await pageS.waitForTimeout(400);
    await pageS.screenshot({ path: path.join(SCREENSHOTS_DIR, "e2e_01_student_unverified_dashboard.png"), fullPage: true });

    const dashUnverifiedText = await pageS.locator("body").innerText();
    rec(
      "E2E-03-CREATE-UNVERIFIED",
      "Real createProfile() tx confirms on Hardhat and dashboard shows Not Verified",
      dashUnverifiedText.includes("Not Verified") && !dashUnverifiedText.includes("Registry Approved"),
      `Contains 'Not Verified': ${dashUnverifiedText.includes("Not Verified")}`
    );

    // ── ADMIN FLOW ──
    const ctxAdmin = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const pageA = await ctxAdmin.newPage();
    await bridgeWalletToPage(pageA, adminAcct, "0x7a69", true);

    await pageA.goto(`${BASE}/admin`, { waitUntil: "networkidle" });
    await pageA.waitForTimeout(800);
    // Click SIWE Sign In on /admin
    const signInBtn = pageA.getByRole("button", { name: /Sign In with Ethereum/i });
    if (await signInBtn.isVisible().catch(() => false)) {
      await signInBtn.click();
    }
    await pageA.waitForSelector("text=Alex E2E", { timeout: 15000 });
    rec("E2E-04-ADMIN-AUTH", "Admin authenticates via SIWE and loads student table without auth race", true, "Alex E2E visible in admin table");

    // Admin verifies student via real on-chain tx
    await pageA.getByRole("button", { name: /^Verify$/i }).first().click();
    await pageA.waitForTimeout(300);
    await pageA.getByRole("dialog").getByRole("button", { name: /^Verify$/i }).click();
    await pageA.waitForSelector("text=Transaction confirmed", { timeout: 15000 });
    await pageA.waitForTimeout(2000);
    await pageA.screenshot({ path: path.join(SCREENSHOTS_DIR, "e2e_02_admin_verified.png"), fullPage: true });
    rec("E2E-05-ADMIN-VERIFY-TX", "Admin verifyStudent() real Hardhat tx confirms", true, "Student verified on-chain");

    // Student reloads dashboard & public profile -> Registry Approved
    await pageS.goto(`${BASE}/u/e2e_student`, { waitUntil: "networkidle" });
    await pageS.waitForTimeout(1000);
    await pageS.screenshot({ path: path.join(SCREENSHOTS_DIR, "e2e_03_student_approved.png"), fullPage: true });
    const pubApprovedText = await pageS.locator("body").innerText();
    rec(
      "E2E-06-APPROVED-STATE",
      "Public profile shows Registry Approved, Hash Matches, and Self-reported achievement",
      pubApprovedText.includes("Registry Approved") && pubApprovedText.includes("Hash Matches") && pubApprovedText.includes("Self-reported"),
      "Verified state + self-reported label confirmed"
    );

    // ── STUDENT EDIT INVALIDATES VERIFICATION ──
    await pageS.goto(`${BASE}/profile/edit`, { waitUntil: "networkidle" });
    await pageS.waitForTimeout(1000);
    await pageS.locator("#department").fill("Applied Cryptography");
    await pageS.getByRole("button", { name: /Save Changes/i }).click();
    await pageS.waitForSelector("text=Profile Updated", { timeout: 20000 });
    await pageS.waitForTimeout(800);

    await pageS.goto(`${BASE}/u/e2e_student`, { waitUntil: "networkidle" });
    await pageS.waitForTimeout(1000);
    await pageS.screenshot({ path: path.join(SCREENSHOTS_DIR, "e2e_04_invalidated_after_edit.png"), fullPage: true });
    const invalidatedText = await pageS.locator("body").innerText();
    rec(
      "E2E-07-EDIT-INVALIDATES",
      "Updating verified profile invalidates prior on-chain verification",
      invalidatedText.includes("Not Verified") && !invalidatedText.includes("Registry Approved"),
      "Verification invalidated on-chain after updateProfile()"
    );

    // Admin re-verifies updated version
    await pageA.reload({ waitUntil: "networkidle" });
    await pageA.waitForSelector("text=Alex E2E", { timeout: 15000 });
    await pageA.getByRole("button", { name: /^Verify$/i }).first().click();
    await pageA.waitForTimeout(300);
    await pageA.getByRole("dialog").getByRole("button", { name: /^Verify$/i }).click();
    await pageA.waitForSelector("text=Transaction confirmed", { timeout: 15000 });
    await pageA.waitForTimeout(2000);

    // ── UNAUTHENTICATED RECRUITER /verify?wallet= ──
    const ctxRecruiter = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const pageR = await ctxRecruiter.newPage();
    await pageR.goto(`${BASE}/verify?wallet=${studentAcct.address}`, { waitUntil: "networkidle" });
    await pageR.waitForTimeout(1000);
    await pageR.screenshot({ path: path.join(SCREENSHOTS_DIR, "e2e_05_public_verify_approved.png"), fullPage: true });
    const recText = await pageR.locator("body").innerText();
    rec(
      "E2E-08-RECRUITER-VERIFY",
      "Unauthenticated recruiter verifies updated profile via /verify?wallet=",
      recText.includes("Registry Approved"),
      "Recruiter sees Registry Approved without connecting a wallet"
    );

    // ── OFF-CHAIN TAMPERING DETECTION ──
    const db = new DatabaseSync(TEST_DB_PATH);
    const row = db.prepare("SELECT profile_json FROM profiles WHERE username = ?").get("e2e_student");
    const tampered = JSON.parse(row.profile_json);
    tampered.bio = "TAMPERED BY ATTACKER";
    db.prepare("UPDATE profiles SET profile_json = ? WHERE username = ?").run(JSON.stringify(tampered), "e2e_student");
    db.close();

    await pageR.reload({ waitUntil: "networkidle" });
    await pageR.waitForTimeout(1000);
    await pageR.screenshot({ path: path.join(SCREENSHOTS_DIR, "e2e_06_integrity_failed.png"), fullPage: true });
    const tamperedVerifyText = await pageR.locator("body").innerText();
    rec(
      "E2E-09-TAMPER-DETECTED",
      "Tampered off-chain content triggers Integrity Failed instead of Verified",
      tamperedVerifyText.includes("Integrity Failed") && !tamperedVerifyText.includes("Registry Approved"),
      "Integrity Failed detected on /verify"
    );

    // ── LOGOUT INVALIDATES SESSION ──
    await pageS.goto(`${BASE}/dashboard`, { waitUntil: "networkidle" });
    await pageS.waitForTimeout(800);
    const cookiesBefore = await ctxStudent.cookies();
    await pageS.getByRole("button", { name: /Disconnect/i }).click();
    await pageS.waitForTimeout(600);
    const cookieHeader = cookiesBefore.map((c) => `${c.name}=${c.value}`).join("; ");
    const meAfter = await fetch(`${BASE}/api/auth/me`, { headers: { Cookie: cookieHeader } });
    rec("E2E-10-LOGOUT", "Disconnect invalidates server SIWE session cookie", meAfter.status === 401, `GET /api/auth/me after logout -> ${meAfter.status}`);

    // ── WRONG NETWORK BANNER ──
    await pageR.close();
    await ctxRecruiter.close();
    await ctxAdmin.close();
    await ctxStudent.close();

    fs.writeFileSync(
      path.resolve("./e2e_results.json"),
      JSON.stringify({ timestamp: new Date().toISOString(), contractAddr, steps }, null, 2)
    );
    console.log(JSON.stringify(steps, null, 2));
  } finally {
    if (browser) await browser.close();
    if (nextServer) nextServer.kill("SIGTERM");
    hhNode.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 800));
    for (const f of [TEST_DB_PATH, `${TEST_DB_PATH}-wal`, `${TEST_DB_PATH}-shm`]) {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    }
    // Restore default Amoy production build in proofid/.next
    try {
      execSync("npm run build", { cwd: PROOFID_DIR, stdio: "pipe" });
    } catch {}
  }
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
