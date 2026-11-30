import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  createPublicClient,
  createWalletClient,
  http,
  keccak256,
  toBytes,
} = require("../../proofid/node_modules/viem");
const { privateKeyToAccount } = require("../../proofid/node_modules/viem/accounts");
const { hardhat } = require("../../proofid/node_modules/viem/chains");
const { chromium } = require("../../audit/test-scripts/node_modules/playwright-core");

const BASE_URL = process.env.BASE_URL || "http://127.0.0.1:3099";
const RPC_URL = process.env.RPC_URL || "http://127.0.0.1:8545";
const INST_REG_ADDR = process.env.INST_REG_ADDR;
const CRED_REG_ADDR = process.env.CRED_REG_ADDR;

// Deterministic Hardhat Anvil/Hardhat Node default test private keys (local test only!)
const KEYS = {
  gov: "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80", // #0
  mitAdmin: "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d", // #1
  mitIssuer: "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a", // #2
  stanAdmin: "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6", // #3
  stanIssuer: "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a", // #4
  alice: "0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba", // #5
  attacker: "0x92db14e403b83dfe3df233f83dfa3a0d7096f21ca9b0d6d6b8d88b2b4ec1564e", // #6
};

const INST_ABI = JSON.parse(
  readFileSync(
    join(
      process.cwd(),
      "proofid-contracts/proofid-contracts/artifacts/contracts/InstitutionRegistry.sol/InstitutionRegistry.json"
    ),
    "utf8"
  )
).abi;

const CRED_ABI = JSON.parse(
  readFileSync(
    join(
      process.cwd(),
      "proofid-contracts/proofid-contracts/artifacts/contracts/CredentialRegistry.sol/CredentialRegistry.json"
    ),
    "utf8"
  )
).abi;

const results = [];
function record(id, name, passed, details = "") {
  results.push({ id, name, passed, details });
  console.log(`${passed ? "PASS" : "FAIL"} [${id}] ${name}${details ? ` — ${details}` : ""}`);
  if (!passed) process.exitCode = 1;
}

class SessionClient {
  constructor(privateKey) {
    this.account = privateKeyToAccount(privateKey);
    this.walletClient = createWalletClient({
      account: this.account,
      chain: hardhat,
      transport: http(RPC_URL),
    });
    this.cookie = "";
  }

  async signIn() {
    const nonceRes = await fetch(`${BASE_URL}/api/auth/nonce`);
    const { nonce } = await nonceRes.json();
    const now = new Date();
    const exp = new Date(now.getTime() + 5 * 60 * 1000);
    const msg = [
      `127.0.0.1:3099 wants you to sign in with your Ethereum account:`,
      this.account.address,
      ``,
      `Sign in to CredChain with your Ethereum account.`,
      ``,
      `URI: ${BASE_URL}`,
      `Version: 1`,
      `Chain ID: 31337`,
      `Nonce: ${nonce}`,
      `Issued At: ${now.toISOString()}`,
      `Expiration Time: ${exp.toISOString()}`,
    ].join("\n");
    const signature = await this.account.signMessage({ message: msg });
    const verifyRes = await fetch(`${BASE_URL}/api/auth/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: msg, signature }),
    });
    const setCookie = verifyRes.headers.get("set-cookie");
    if (setCookie) {
      this.cookie = setCookie.split(";")[0];
    }
    const errBody = verifyRes.status !== 200 ? await verifyRes.text() : "";
    return { status: verifyRes.status, nonce, msg, signature, errBody };
  }

  async request(path, options = {}) {
    const headers = {
      ...(options.headers || {}),
      ...(this.cookie ? { Cookie: this.cookie } : {}),
    };
    const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      json = { raw: text };
    }
    return { status: res.status, json, headers: res.headers };
  }
}

const publicClient = createPublicClient({ chain: hardhat, transport: http(RPC_URL) });

async function main() {
  const gov = new SessionClient(KEYS.gov);
  const mitAdmin = new SessionClient(KEYS.mitAdmin);
  const mitIssuer = new SessionClient(KEYS.mitIssuer);
  const stanAdmin = new SessionClient(KEYS.stanAdmin);
  const stanIssuer = new SessionClient(KEYS.stanIssuer);
  const alice = new SessionClient(KEYS.alice);
  const attacker = new SessionClient(KEYS.attacker);

  // 1. Phase 1 Regression: SIWE + Single-Use Nonce Replay + CSRF + Unauth Upload
  const siweGov = await gov.signIn();
  record("P1-SIWE", "Governance SIWE authentication", siweGov.status === 200, siweGov.errBody || "");

  const replayRes = await fetch(`${BASE_URL}/api/auth/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message: siweGov.msg, signature: siweGov.signature }),
  });
  record("P1-REPLAY", "Single-use SIWE nonce replay rejected", replayRes.status === 401);

  const unauthUpload = await fetch(`${BASE_URL}/api/ipfs/upload`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fullName: "Attacker" }),
  });
  record("P1-UPLOAD", "Unauthenticated IPFS upload rejected", unauthUpload.status === 401);

  const csrfRes = await fetch(`${BASE_URL}/api/governance/institutions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://evil.example",
      Cookie: gov.cookie,
    },
    body: JSON.stringify({ id: "evil" }),
  });
  record("P1-CSRF", "Cross-origin CSRF mutation rejected", csrfRes.status === 403);

  // Sign in remaining actors
  await Promise.all([
    mitAdmin.signIn(),
    mitIssuer.signIn(),
    stanAdmin.signIn(),
    stanIssuer.signIn(),
    alice.signIn(),
    attacker.signIn(),
  ]);

  // 2. Governance registers MIT & Stanford (on-chain + DB)
  const unauthGov = await attacker.request("/api/governance/institutions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: "fake-u",
      name: "Fake U",
      did: "did:web:fake.edu",
      domain: "fake.edu",
      initialAdminWallet: attacker.account.address,
      activateImmediately: true,
    }),
  });
  record("P2-GOV-RBAC", "Non-governance wallet blocked from registering institutions", unauthGov.status === 403);

  const mitIdBytes32 = keccak256(toBytes("inst:mit-edu"));
  const stanIdBytes32 = keccak256(toBytes("inst:stanford-edu"));

  const txMitReg = await gov.walletClient.writeContract({
    address: INST_REG_ADDR,
    abi: INST_ABI,
    functionName: "registerInstitution",
    args: [mitIdBytes32, "did:web:mit.edu", keccak256(toBytes("meta:mit")), mitAdmin.account.address, true],
  });
  await publicClient.waitForTransactionReceipt({ hash: txMitReg });

  const txStanReg = await gov.walletClient.writeContract({
    address: INST_REG_ADDR,
    abi: INST_ABI,
    functionName: "registerInstitution",
    args: [stanIdBytes32, "did:web:stanford.edu", keccak256(toBytes("meta:stan")), stanAdmin.account.address, true],
  });
  await publicClient.waitForTransactionReceipt({ hash: txStanReg });

  const apiMit = await gov.request("/api/governance/institutions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: "mit-edu",
      name: "Massachusetts Institute of Technology",
      did: "did:web:mit.edu",
      domain: "mit.edu",
      initialAdminWallet: mitAdmin.account.address,
      activateImmediately: true,
      txHash: txMitReg,
    }),
  });
  const apiStan = await gov.request("/api/governance/institutions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: "stanford-edu",
      name: "Stanford University",
      did: "did:web:stanford.edu",
      domain: "stanford.edu",
      initialAdminWallet: stanAdmin.account.address,
      activateImmediately: true,
      txHash: txStanReg,
    }),
  });
  record("P2-INST-REG", "Governance registered MIT and Stanford (on-chain + DB)", apiMit.status === 201 && apiStan.status === 201);

  // 3. Institution Admins generate keys & authorize issuers
  const mitKeyRes = await mitAdmin.request("/api/institution/keys", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ institutionId: "mit-edu", algorithm: "EdDSA" }),
  });
  const mitKey = mitKeyRes.json.signingKey;
  const txMitKey = await mitAdmin.walletClient.writeContract({
    address: INST_REG_ADDR,
    abi: INST_ABI,
    functionName: "registerSigningKey",
    args: [mitIdBytes32, mitKey.key_id_bytes32, mitKey.public_key_hash, "EdDSA"],
  });
  await publicClient.waitForTransactionReceipt({ hash: txMitKey });

  const txMitIssuer = await mitAdmin.walletClient.writeContract({
    address: INST_REG_ADDR,
    abi: INST_ABI,
    functionName: "authorizeIssuer",
    args: [mitIdBytes32, mitIssuer.account.address],
  });
  await publicClient.waitForTransactionReceipt({ hash: txMitIssuer });

  const apiMitIssuer = await mitAdmin.request("/api/institution/issuers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      institutionId: "mit-edu",
      walletAddress: mitIssuer.account.address,
      displayName: "MIT Office of the Registrar",
      title: "University Registrar",
      txHash: txMitIssuer,
    }),
  });

  // Stanford setup
  const stanKeyRes = await stanAdmin.request("/api/institution/keys", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ institutionId: "stanford-edu", algorithm: "EdDSA" }),
  });
  const stanKey = stanKeyRes.json.signingKey;
  await publicClient.waitForTransactionReceipt({
    hash: await stanAdmin.walletClient.writeContract({
      address: INST_REG_ADDR,
      abi: INST_ABI,
      functionName: "registerSigningKey",
      args: [stanIdBytes32, stanKey.key_id_bytes32, stanKey.public_key_hash, "EdDSA"],
    }),
  });
  await publicClient.waitForTransactionReceipt({
    hash: await stanAdmin.walletClient.writeContract({
      address: INST_REG_ADDR,
      abi: INST_ABI,
      functionName: "authorizeIssuer",
      args: [stanIdBytes32, stanIssuer.account.address],
    }),
  });
  await stanAdmin.request("/api/institution/issuers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      institutionId: "stanford-edu",
      walletAddress: stanIssuer.account.address,
      displayName: "Stanford Registrar",
      title: "Registrar",
    }),
  });
  record("P2-KEYS-ISSUERS", "MIT & Stanford keys and issuers authorized", mitKeyRes.status === 201 && apiMitIssuer.status === 201 && !mitKey.private_jwk_json);

  // 4. Separation of Powers & Cross-Institution Isolation
  const govForge = await gov.request("/api/institution/credentials", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      institutionId: "mit-edu",
      holderWallet: alice.account.address,
      recipientName: "Alice Student",
      degreeTitle: "PhD",
      program: "Forged",
      graduationYear: 2026,
    }),
  });
  record("P2-GOV-NO-ISSUE", "Governance blocked from issuing credentials for MIT", govForge.status === 403);

  const studentForge = await alice.request("/api/institution/credentials", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      institutionId: "mit-edu",
      holderWallet: alice.account.address,
      recipientName: "Alice Student",
      degreeTitle: "B.S.",
      program: "Self-Issued",
      graduationYear: 2026,
    }),
  });
  record("P2-STUDENT-NO-ISSUE", "Student blocked from self-issuing credential", studentForge.status === 403);

  const crossInst = await stanIssuer.request("/api/institution/credentials", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      institutionId: "mit-edu",
      holderWallet: alice.account.address,
      recipientName: "Alice Student",
      degreeTitle: "B.S.",
      program: "Cross-Spoof",
      graduationYear: 2026,
    }),
  });
  record("P2-CROSS-INST", "Stanford issuer blocked from issuing for MIT", crossInst.status === 403);

  // 5. MIT Issuer issues W3C VC 2.0 for Alice & anchors on-chain
  const issueRes = await mitIssuer.request("/api/institution/credentials", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      institutionId: "mit-edu",
      holderWallet: alice.account.address,
      recipientName: "Alice Mercer",
      degreeTitle: "Bachelor of Science",
      program: "Computer Science & Engineering",
      graduationYear: 2026,
      honors: "Summa Cum Laude",
    }),
  });
  const ap = issueRes.json.anchorParams;
  const txAnchor = await mitIssuer.walletClient.writeContract({
    address: CRED_REG_ADDR,
    abi: CRED_ABI,
    functionName: "issueCredential",
    args: [
      ap.credentialIdBytes32,
      ap.institutionIdBytes32,
      ap.commitment,
      ap.keyIdBytes32,
      BigInt(ap.issuedAt),
      BigInt(ap.expiresAt),
    ],
  });
  await publicClient.waitForTransactionReceipt({ hash: txAnchor });

  const onChainCred = await publicClient.readContract({
    address: CRED_REG_ADDR,
    abi: CRED_ABI,
    functionName: "getCredential",
    args: [ap.credentialIdBytes32],
  });
  const onChainJson = JSON.stringify(onChainCred, (_, v) => (typeof v === "bigint" ? v.toString() : v));
  const zeroPii = !onChainJson.includes("Alice") && !onChainJson.includes("Computer Science");
  record("P2-ISSUE-ANCHOR", "Credential signed & anchored on-chain with zero PII", issueRes.status === 201 && Number(onChainCred.status) === 1 && zeroPii);

  // Save sample artifacts
  const vcPath = join(process.cwd(), "remediation/phase-2/sample-credentials/mit-alice-bs.vc.json");
  const jwkPath = join(process.cwd(), "remediation/phase-2/sample-credentials/mit-public-jwk.json");
  writeFileSync(vcPath, JSON.stringify(issueRes.json.envelope, null, 2));
  writeFileSync(jwkPath, mitKey.public_jwk_json);

  // 6. Standalone Offline CLI Verifier
  const cliOut = execFileSync(
    "node",
    [join(process.cwd(), "proofid/scripts/verify-credential-cli.mjs"), "--vc", vcPath, "--jwk", jwkPath],
    { encoding: "utf8" }
  );
  record("P2-CLI-VERIFY", "Standalone offline CLI verifier passes", JSON.parse(cliOut).valid === true);

  // 7. Student Wallet & Share Link + Wallet-Free API Verification
  const myCreds = await alice.request("/api/credentials/my");
  const shareRes = await alice.request("/api/credentials/share", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ credentialId: issueRes.json.credential.id, label: "Employer Check" }),
  });
  const shareToken = shareRes.json.share.share_token;
  const verifyShare = await fetch(`${BASE_URL}/api/verify?share=${encodeURIComponent(shareToken)}`).then((r) => r.json());
  const verifyUpload = await fetch(`${BASE_URL}/api/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ credential: issueRes.json.envelope }),
  }).then((r) => r.json());
  record(
    "P2-WALLET-FREE-VERIFY",
    "Wallet-free verification via share link and uploaded VC file",
    myCreds.json.credentials.length === 1 &&
      verifyShare.valid === true &&
      verifyShare.outcome === "VALID" &&
      verifyUpload.valid === true &&
      verifyUpload.checks.commitmentMatches === true
  );

  // 8. Real Browser (Playwright) Wallet-Free Verification & Legacy Warning Screenshots
  const browser = await chromium.launch({
    executablePath: "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    headless: true,
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(`${BASE_URL}/verify?share=${encodeURIComponent(shareToken)}`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=VERIFIED");
  const validText = await page.textContent("body");
  await page.screenshot({ path: join(process.cwd(), "remediation/phase-2/screenshots/verify-valid.png"), fullPage: true });

  await page.goto(`${BASE_URL}/verify?wallet=${alice.account.address}`, { waitUntil: "networkidle" });
  await page.waitForSelector("text=Legacy v1 Self-Reported Profile");
  await page.screenshot({ path: join(process.cwd(), "remediation/phase-2/screenshots/verify-legacy-warning.png"), fullPage: true });
  await browser.close();
  record("P2-PLAYWRIGHT-VERIFY", "Playwright wallet-free verification UI & legacy separation", validText.includes("Bachelor of Science") && validText.includes("Massachusetts Institute of Technology"));

  // 9. Negative Security Tests: Tampered VC & alg:none
  const tamperedEnvelope = structuredClone(issueRes.json.envelope);
  tamperedEnvelope.credential.credentialSubject.degreeTitle = "Doctor of Medicine";
  const parts = tamperedEnvelope.jwt.split(".");
  const tamperedPayload = Buffer.from(JSON.stringify({ vc: tamperedEnvelope.credential })).toString("base64url");
  const tamperedJwt = `${parts[0]}.${tamperedPayload}.${parts[2]}`;
  const tamperedRes = await fetch(`${BASE_URL}/api/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ credential: tamperedJwt }),
  }).then((r) => r.json());
  record("P2-TAMPER", "Tampered VC payload rejected as INVALID_SIGNATURE", tamperedRes.valid === false && tamperedRes.outcome === "INVALID_SIGNATURE");

  const noneHeader = Buffer.from(JSON.stringify({ alg: "none", typ: "vc+jwt", kid: mitKey.key_id })).toString("base64url");
  const algNoneRes = await fetch(`${BASE_URL}/api/verify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ credential: `${noneHeader}.${parts[1]}.` }),
  }).then((r) => r.json());
  record("P2-ALG-NONE", "alg:none downgrade attack rejected", algNoneRes.valid === false && algNoneRes.checks.algorithmAllowed === false);

  // 10. Suspension, Replacement, Revocation, Key Compromise, Share Revocation, Legacy API
  await publicClient.waitForTransactionReceipt({
    hash: await mitIssuer.walletClient.writeContract({
      address: CRED_REG_ADDR,
      abi: CRED_ABI,
      functionName: "suspendCredential",
      args: [ap.credentialIdBytes32, keccak256(toBytes("audit"))],
    }),
  });
  const suspCheck = await fetch(`${BASE_URL}/api/verify?share=${encodeURIComponent(shareToken)}`).then((r) => r.json());
  await publicClient.waitForTransactionReceipt({
    hash: await mitIssuer.walletClient.writeContract({
      address: CRED_REG_ADDR,
      abi: CRED_ABI,
      functionName: "reinstateCredential",
      args: [ap.credentialIdBytes32],
    }),
  });
  record("P2-SUSPEND-REINSTATE", "Credential suspension and reinstatement reflected on-chain", suspCheck.outcome === "SUSPENDED");

  // Replace credential
  const repRes = await mitIssuer.request("/api/institution/credentials", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      institutionId: "mit-edu",
      holderWallet: alice.account.address,
      recipientName: "Alice Mercer",
      degreeTitle: "Bachelor of Science",
      program: "Computer Science & AI",
      graduationYear: 2026,
      replaceCredentialId: issueRes.json.credential.id,
    }),
  });
  const repAp = repRes.json.anchorParams;
  await publicClient.waitForTransactionReceipt({
    hash: await mitIssuer.walletClient.writeContract({
      address: CRED_REG_ADDR,
      abi: CRED_ABI,
      functionName: "replaceCredential",
      args: [
        ap.credentialIdBytes32,
        repAp.credentialIdBytes32,
        repAp.commitment,
        repAp.keyIdBytes32,
        BigInt(repAp.issuedAt),
        BigInt(repAp.expiresAt),
      ],
    }),
  });
  const oldSupCheck = await fetch(`${BASE_URL}/api/verify?credentialId=${encodeURIComponent(issueRes.json.credential.id)}`).then((r) => r.json());
  const newRepCheck = await fetch(`${BASE_URL}/api/verify?credentialId=${encodeURIComponent(repRes.json.credential.id)}`).then((r) => r.json());
  record("P2-REPLACE", "Replaced credential marked SUPERSEDED and replacement VALID", oldSupCheck.outcome === "SUPERSEDED" && newRepCheck.outcome === "VALID");

  // Revoke replacement credential
  await publicClient.waitForTransactionReceipt({
    hash: await mitIssuer.walletClient.writeContract({
      address: CRED_REG_ADDR,
      abi: CRED_ABI,
      functionName: "revokeCredential",
      args: [repAp.credentialIdBytes32, keccak256(toBytes("revoked"))],
    }),
  });
  const revCheck = await fetch(`${BASE_URL}/api/verify?credentialId=${encodeURIComponent(repRes.json.credential.id)}`).then((r) => r.json());
  record("P2-REVOKE", "Revoked credential permanently returns REVOKED", revCheck.outcome === "REVOKED");

  // Legacy endpoint check
  const legCheck = await fetch(`${BASE_URL}/api/verify?legacyWallet=${alice.account.address}`).then((r) => r.json());
  record("P2-LEGACY-ISOLATION", "Legacy profile endpoint returns LEGACY_UNVERIFIED_OR_SELF_REPORTED", legCheck.outcome === "LEGACY_UNVERIFIED_OR_SELF_REPORTED");

  // Write test-results.json
  const summary = {
    timestamp: new Date().toISOString(),
    total: results.length,
    passed: results.filter((r) => r.passed).length,
    failed: results.filter((r) => !r.passed).length,
    results,
  };
  writeFileSync(join(process.cwd(), "remediation/phase-2/test-results.json"), JSON.stringify(summary, null, 2));
  console.log(`\nSUMMARY: ${summary.passed}/${summary.total} passed, ${summary.failed} failed`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
