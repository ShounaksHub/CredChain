import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const AUDIT_DIR = path.resolve("..");
const DIAGRAMS_DIR = path.join(AUDIT_DIR, "diagrams");
const SCREENSHOTS_DIR = path.join(AUDIT_DIR, "screenshots");

// 1. Export issues.csv from issues.json
const issuesData = JSON.parse(fs.readFileSync(path.join(AUDIT_DIR, "issues.json"), "utf8"));
const csvHeaders = [
  "id", "title", "severity", "confidence", "verificationStatus",
  "affectedComponent", "location", "complexity", "supportingEvidence"
];
const escapeCsv = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
const csvRows = [
  csvHeaders.join(","),
  ...issuesData.issues.map((item) => csvHeaders.map((h) => escapeCsv(item[h])).join(",")),
];
fs.writeFileSync(path.join(AUDIT_DIR, "issues.csv"), csvRows.join("\n"), "utf8");

// 2. Generate 09-severity-distribution.svg
const sevCounts = [
  { label: "Critical", count: 5, color: "#ef4444" },
  { label: "High", count: 10, color: "#f97316" },
  { label: "Medium", count: 6, color: "#eab308" },
  { label: "Low", count: 0, color: "#3b82f6" },
  { label: "Informational", count: 1, color: "#64748b" },
];
const maxSev = 10;
const sevSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="360" viewBox="0 0 800 360">
  <rect width="800" height="360" rx="16" fill="#0d1117"/>
  <text x="36" y="46" fill="#f1f5f9" font-family="Segoe UI, Arial, sans-serif" font-size="22" font-weight="700">CredChain Audit — Issue Severity Distribution (Total: 22)</text>
  <text x="36" y="70" fill="#94a3b8" font-family="Segoe UI, Arial, sans-serif" font-size="13">Deduplicated, evidence-confirmed findings at commit 1b945f7</text>
  ${sevCounts.map((s, i) => {
    const y = 105 + i * 46;
    const barW = Math.round((s.count / maxSev) * 480);
    return `
    <text x="36" y="${y + 20}" fill="#e2e8f0" font-family="Segoe UI, Arial, sans-serif" font-size="14" font-weight="600">${s.label}</text>
    <rect x="170" y="${y}" width="480" height="28" rx="6" fill="#1e293b"/>
    ${barW > 0 ? `<rect x="170" y="${y}" width="${barW}" height="28" rx="6" fill="${s.color}"/>` : ""}
    <text x="670" y="${y + 20}" fill="#f8fafc" font-family="Consolas, monospace" font-size="15" font-weight="700">${s.count} (${Math.round((s.count / 22) * 100)}%)</text>`;
  }).join("")}
</svg>`;
fs.writeFileSync(path.join(DIAGRAMS_DIR, "09-severity-distribution.svg"), sevSvg, "utf8");

// 3. Generate 10-category-scorecard.svg
const categories = [
  ["Functional correctness", 3.0, "6%"],
  ["Smart contract security", 4.5, "10%"],
  ["Web application security", 2.0, "10%"],
  ["Authentication", 3.0, "6%"],
  ["Authorization", 3.5, "6%"],
  ["Credential authenticity", 1.5, "10%"],
  ["Verification integrity", 1.5, "10%"],
  ["Decentralization", 2.0, "4%"],
  ["Privacy protection", 2.5, "5%"],
  ["Data persistence", 2.0, "5%"],
  ["Data consistency", 2.0, "5%"],
  ["Visual design", 6.0, "2%"],
  ["User experience", 3.5, "3%"],
  ["Mobile responsiveness", 7.5, "2%"],
  ["Accessibility", 4.5, "2%"],
  ["Performance", 3.5, "2%"],
  ["Scalability", 2.5, "2%"],
  ["Code quality", 4.5, "2%"],
  ["Test coverage", 4.0, "2%"],
  ["Production readiness", 1.5, "6%"],
];
const scoreColor = (v) => (v < 3 ? "#ef4444" : v < 5 ? "#f97316" : v < 7 ? "#eab308" : "#22c55e");
const scoreSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="720" viewBox="0 0 900 720">
  <rect width="900" height="720" rx="16" fill="#0d1117"/>
  <text x="36" y="44" fill="#f1f5f9" font-family="Segoe UI, Arial, sans-serif" font-size="22" font-weight="700">20-Category Weighted Scorecard — Overall: 28.8 / 100 (29/100)</text>
  <text x="36" y="68" fill="#94a3b8" font-family="Segoe UI, Arial, sans-serif" font-size="13">Security, Authenticity, and Verification Integrity carry 55% combined weight</text>
  ${categories.map(([name, score, wt], i) => {
    const y = 96 + i * 30;
    const barW = Math.round((score / 10) * 440);
    return `
    <text x="36" y="${y + 16}" fill="#e2e8f0" font-family="Segoe UI, Arial, sans-serif" font-size="13">${i + 1}. ${name}</text>
    <text x="275" y="${y + 16}" fill="#94a3b8" font-family="Consolas, monospace" font-size="12">wt:${wt}</text>
    <rect x="335" y="${y + 2}" width="440" height="18" rx="4" fill="#1e293b"/>
    <rect x="335" y="${y + 2}" width="${barW}" height="18" rx="4" fill="${scoreColor(score)}"/>
    <text x="790" y="${y + 16}" fill="#f8fafc" font-family="Consolas, monospace" font-size="13" font-weight="700">${score.toFixed(1)} / 10</text>`;
  }).join("")}
</svg>`;
fs.writeFileSync(path.join(DIAGRAMS_DIR, "10-category-scorecard.svg"), scoreSvg, "utf8");

// 4. Generate 11-remediation-matrix.svg
const matrixSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="480" viewBox="0 0 880 480">
  <rect width="880" height="480" rx="16" fill="#0d1117"/>
  <text x="36" y="44" fill="#f1f5f9" font-family="Segoe UI, Arial, sans-serif" font-size="22" font-weight="700">Remediation Priority Matrix (Impact vs Complexity)</text>
  <rect x="70" y="75" width="375" height="175" rx="10" fill="#450a0a" stroke="#ef4444" stroke-width="1.5"/>
  <text x="86" y="102" fill="#fca5a5" font-family="Segoe UI, Arial, sans-serif" font-size="14" font-weight="700">P0: High Impact / Low-Med Effort (Fix Immediately)</text>
  <text x="86" y="128" fill="#fecaca" font-family="Consolas, monospace" font-size="12">• SEC-001: Re-enable verifySignature on /api/ipfs/upload</text>
  <text x="86" y="150" fill="#fecaca" font-family="Consolas, monospace" font-size="12">• SC-001: Invalidate isVerified inside updateProfile()</text>
  <text x="86" y="172" fill="#fecaca" font-family="Consolas, monospace" font-size="12">• FUNC-001: Remove setTimeout mocks &amp; fake isVerified=true</text>
  <text x="86" y="194" fill="#fecaca" font-family="Consolas, monospace" font-size="12">• FUNC-002: Fix /admin auth guard race condition</text>
  <text x="86" y="216" fill="#fecaca" font-family="Consolas, monospace" font-size="12">• SEC-002/003/004: Nonces, proxy IP RL, upgrade Next.js</text>

  <rect x="465" y="75" width="375" height="175" rx="10" fill="#431407" stroke="#f97316" stroke-width="1.5"/>
  <text x="481" y="102" fill="#fdba74" font-family="Segoe UI, Arial, sans-serif" font-size="14" font-weight="700">P1/P2: High Impact / High Effort (Architectural)</text>
  <text x="481" y="128" fill="#fed7aa" font-family="Consolas, monospace" font-size="12">• SC-002: Issuer-signed W3C Verifiable Credentials / EAS</text>
  <text x="481" y="150" fill="#fed7aa" font-family="Consolas, monospace" font-size="12">• DATA-001: Persistent DB + durable IPFS pinning</text>
  <text x="481" y="172" fill="#fed7aa" font-family="Consolas, monospace" font-size="12">• DATA-002: Remove plaintext PII from chain/events</text>
  <text x="481" y="194" fill="#fed7aa" font-family="Consolas, monospace" font-size="12">• SC-003: Multi-university AccessControl + Multisig</text>
  <text x="481" y="216" fill="#fed7aa" font-family="Consolas, monospace" font-size="12">• FUNC-003: Unauthenticated /verify?wallet= lookup</text>

  <rect x="70" y="270" width="375" height="175" rx="10" fill="#172554" stroke="#3b82f6" stroke-width="1.5"/>
  <text x="86" y="297" fill="#93c5fd" font-family="Segoe UI, Arial, sans-serif" font-size="14" font-weight="700">P3: Quick UX / A11y / DevOps Wins</text>
  <text x="86" y="323" fill="#dbeafe" font-family="Consolas, monospace" font-size="12">• A11Y-001: htmlFor labels, footer aria-labels, contrast</text>
  <text x="86" y="345" fill="#dbeafe" font-family="Consolas, monospace" font-size="12">• UI-001: Fix FeatureCard visibility, Sidebar active pill</text>
  <text x="86" y="367" fill="#dbeafe" font-family="Consolas, monospace" font-size="12">• SEC-005: Remove .env.local leak on /unauthorized</text>
  <text x="86" y="389" fill="#dbeafe" font-family="Consolas, monospace" font-size="12">• CODE-001: Fix ESLint 4 errors, real QR generator</text>
  <text x="86" y="411" fill="#dbeafe" font-family="Consolas, monospace" font-size="12">• DEVOPS-001: Add GitHub CI, .env.example, /api/health</text>

  <rect x="465" y="270" width="375" height="175" rx="10" fill="#1e293b" stroke="#64748b" stroke-width="1.5"/>
  <text x="481" y="297" fill="#cbd5e1" font-family="Segoe UI, Arial, sans-serif" font-size="14" font-weight="700">P4: Performance &amp; Future Capabilities</text>
  <text x="481" y="323" fill="#e2e8f0" font-family="Consolas, monospace" font-size="12">• PERF-001: Lazy Web3Provider, drop CORS-failing Alchemy</text>
  <text x="481" y="345" fill="#e2e8f0" font-family="Consolas, monospace" font-size="12">• SEC-006: Nonce-based strict Content-Security-Policy</text>
  <text x="481" y="367" fill="#e2e8f0" font-family="Consolas, monospace" font-size="12">• SC-004: String byte caps &amp; Revoked status enum</text>
  <text x="481" y="389" fill="#e2e8f0" font-family="Consolas, monospace" font-size="12">• ARCH-002: Gasless ERC-4337/2771 or off-chain VCs</text>
</svg>`;
fs.writeFileSync(path.join(DIAGRAMS_DIR, "11-remediation-matrix.svg"), matrixSvg, "utf8");

// 5. Generate annotated screenshots from real captured PNGs
async function annotate(srcName, outName, callouts) {
  const srcPath = path.join(SCREENSHOTS_DIR, srcName);
  const b64 = fs.readFileSync(srcPath).toString("base64");
  const browser = await chromium.launch({ executablePath: CHROME_PATH, headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    await page.setContent(`
      <html><body style="margin:0;padding:0;background:#090b11;">
        <div id="wrap" style="position:relative;display:inline-block;">
          <img id="img" src="data:image/png;base64,${b64}" style="display:block;" />
          <svg id="overlay" style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;">
            ${callouts.map((c, idx) => `
              <rect x="${c.x}" y="${c.y}" width="${c.w}" height="${c.h}" fill="rgba(239,68,68,0.10)" stroke="#ef4444" stroke-width="3" rx="6"/>
              <rect x="${c.lx}" y="${c.ly}" width="${c.lw}" height="28" fill="#dc2626" rx="6"/>
              <text x="${c.lx + 10}" y="${c.ly + 19}" fill="#ffffff" font-family="Segoe UI, Arial, sans-serif" font-size="13" font-weight="700">${idx + 1}. ${c.label}</text>
            `).join("")}
          </svg>
        </div>
      </body></html>
    `);
    const box = await page.locator("#wrap").boundingBox();
    await page.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
    await page.locator("#wrap").screenshot({ path: path.join(SCREENSHOTS_DIR, outName) });
  } finally {
    await browser.close();
  }
}

async function run() {
  await annotate("landing_laptop_1366x768.png", "annotated_landing_issues.png", [
    { x: 965, y: 270, w: 265, h: 110, lx: 690, ly: 245, lw: 265, label: "Clipped label next to fake QRPlaceholder" },
    { x: 130, y: 1000, w: 1100, h: 420, lx: 150, ly: 965, lw: 420, label: "UI-001: FeatureCards invisible (whileInView opacity:0)" },
  ]);
  await annotate("dashboard_1366x768.png", "annotated_dashboard_issues.png", [
    { x: 12, y: 295, w: 230, h: 46, lx: 255, ly: 298, lw: 345, label: "UI-001: 'Settings' highlighted instead of 'Dashboard'" },
    { x: 1015, y: 522, w: 280, h: 42, lx: 765, ly: 528, lw: 240, label: "FUNC-001: Fabricated Verified: Yes" },
    { x: 950, y: 660, w: 385, h: 90, lx: 675, ly: 675, lw: 265, label: "UI-001: Transparent toast overlaps links" },
  ]);
  await annotate("profile_edit_1366x768.png", "annotated_profile_edit_issues.png", [
    { x: 380, y: 520, w: 830, h: 80, lx: 390, ly: 485, lw: 420, label: "UI-001: Sticky submit bar covers Department & Grad Year" },
    { x: 500, y: 240, w: 170, h: 55, lx: 685, ly: 250, lw: 250, label: "CODE-001: Stub ('Coming Soon')" },
    { x: 395, y: 1025, w: 805, h: 205, lx: 405, ly: 990, lw: 350, label: "A11Y-001: 6 inputs missing htmlFor labels" },
  ]);
  await annotate("admin_portal_1366x768.png", "annotated_admin_auth_race.png", [
    { x: 430, y: 230, w: 500, h: 150, lx: 430, ly: 195, lw: 480, label: "FUNC-002: Admin wallet kicked out by auth guard race" },
    { x: 470, y: 505, w: 425, h: 105, lx: 470, ly: 620, lw: 420, label: "SEC-005: Leaks .env.local ADMIN_WALLET setup instructions" },
  ]);
  await annotate("public_profile_1366x768.png", "annotated_public_tampered_profile.png", [
    { x: 375, y: 145, w: 340, h: 55, lx: 730, ly: 150, lw: 335, label: "FUNC-001: Unverified profile shown as Verified" },
    { x: 225, y: 380, w: 920, h: 50, lx: 230, ly: 440, lw: 455, label: "FUNC-001: Hardcoded dummy hash 0x123456... marked Verified" },
    { x: 225, y: 895, w: 300, h: 85, lx: 545, ly: 910, lw: 360, label: "SC-002: Self-entered achievement gets Verified shield" },
  ]);
  console.log("VISUALS_AND_CSV_COMPLETE");
}

run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
