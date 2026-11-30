import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const lighthouse = require("./node_modules/lighthouse").default;
const { chromium } = require("./node_modules/playwright-core");

const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const PORT = 3097;
const BASE = `http://127.0.0.1:${PORT}`;
const PROOFID_DIR = path.resolve("../../proofid");

async function waitForServer(url, timeoutMs = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(url);
      if (r.status < 500) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Server failed to start");
}

function measureBundleSizes() {
  const chunksDir = path.join(PROOFID_DIR, ".next", "static", "chunks");
  if (!fs.existsSync(chunksDir)) return { totalBytes: 0, files: [] };
  const files = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(p);
      else if (entry.name.endsWith(".js") || entry.name.endsWith(".css")) {
        const size = fs.statSync(p).size;
        files.push({ file: path.relative(chunksDir, p), bytes: size });
      }
    }
  }
  walk(chunksDir);
  files.sort((a, b) => b.bytes - a.bytes);
  const totalJsBytes = files.filter((f) => f.file.endsWith(".js")).reduce((s, f) => s + f.bytes, 0);
  const totalCssBytes = files.filter((f) => f.file.endsWith(".css")).reduce((s, f) => s + f.bytes, 0);
  return {
    totalJsKB: +(totalJsBytes / 1024).toFixed(2),
    totalCssKB: +(totalCssBytes / 1024).toFixed(2),
    chunkCount: files.length,
    topChunks: files.slice(0, 12).map((f) => ({ file: f.file, kb: +(f.bytes / 1024).toFixed(2) })),
  };
}

async function run() {
  const nextBin = path.join(PROOFID_DIR, "node_modules", "next", "dist", "bin", "next");
  const server = spawn(process.execPath, [nextBin, "start", "-p", String(PORT), "-H", "127.0.0.1"], {
    cwd: PROOFID_DIR,
    stdio: ["ignore", "pipe", "pipe"],
  });

  // Launch Chrome with remote debugging port for Lighthouse
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ["--remote-debugging-port=9229", "--no-sandbox", "--disable-gpu"],
  });

  try {
    await waitForServer(`${BASE}/`);

    const lhRuns = [];
    for (let i = 1; i <= 3; i++) {
      const res = await lighthouse(`${BASE}/`, {
        port: 9229,
        output: "json",
        logLevel: "error",
        onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
        formFactor: "desktop",
        screenEmulation: { disabled: true },
        throttlingMethod: "devtools",
      });
      const lhr = res.lhr;
      lhRuns.push({
        run: i,
        url: "/",
        scores: {
          performance: Math.round((lhr.categories.performance.score ?? 0) * 100),
          accessibility: Math.round((lhr.categories.accessibility.score ?? 0) * 100),
          bestPractices: Math.round((lhr.categories["best-practices"].score ?? 0) * 100),
          seo: Math.round((lhr.categories.seo.score ?? 0) * 100),
        },
        metrics: {
          fcpMs: Math.round(lhr.audits["first-contentful-paint"]?.numericValue ?? 0),
          lcpMs: Math.round(lhr.audits["largest-contentful-paint"]?.numericValue ?? 0),
          cls: +(lhr.audits["cumulative-layout-shift"]?.numericValue ?? 0).toFixed(4),
          tbtMs: Math.round(lhr.audits["total-blocking-time"]?.numericValue ?? 0),
          ttfbMs: Math.round(lhr.audits["server-response-time"]?.numericValue ?? 0),
          speedIndexMs: Math.round(lhr.audits["speed-index"]?.numericValue ?? 0),
          totalByteWeightKB: Math.round((lhr.audits["total-byte-weight"]?.numericValue ?? 0) / 1024),
          networkRequests: lhr.audits["network-requests"]?.details?.items?.length ?? 0,
        },
      });
    }

    // Also run /verify once
    const verifyRes = await lighthouse(`${BASE}/verify`, {
      port: 9229,
      output: "json",
      logLevel: "error",
      onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
      formFactor: "desktop",
      screenEmulation: { disabled: true },
      throttlingMethod: "devtools",
    });
    const vlhr = verifyRes.lhr;
    lhRuns.push({
      run: 1,
      url: "/verify",
      scores: {
        performance: Math.round((vlhr.categories.performance.score ?? 0) * 100),
        accessibility: Math.round((vlhr.categories.accessibility.score ?? 0) * 100),
        bestPractices: Math.round((vlhr.categories["best-practices"].score ?? 0) * 100),
        seo: Math.round((vlhr.categories.seo.score ?? 0) * 100),
      },
      metrics: {
        fcpMs: Math.round(vlhr.audits["first-contentful-paint"]?.numericValue ?? 0),
        lcpMs: Math.round(vlhr.audits["largest-contentful-paint"]?.numericValue ?? 0),
        cls: +(vlhr.audits["cumulative-layout-shift"]?.numericValue ?? 0).toFixed(4),
        tbtMs: Math.round(vlhr.audits["total-blocking-time"]?.numericValue ?? 0),
        ttfbMs: Math.round(vlhr.audits["server-response-time"]?.numericValue ?? 0),
        speedIndexMs: Math.round(vlhr.audits["speed-index"]?.numericValue ?? 0),
        totalByteWeightKB: Math.round((vlhr.audits["total-byte-weight"]?.numericValue ?? 0) / 1024),
        networkRequests: vlhr.audits["network-requests"]?.details?.items?.length ?? 0,
      },
    });

    // API latency micro-benchmark (10 sequential requests each)
    const apiLatency = {};
    for (const ep of [
      "/api/auth/me?wallet=0x70997970C51812dc3A010C7d01b50e0d17dc79C8",
      "/api/ipfs/resolve-username?username=nobody",
    ]) {
      const times = [];
      for (let i = 0; i < 10; i++) {
        const t0 = performance.now();
        await fetch(`${BASE}${ep}`, { headers: { "x-forwarded-for": `10.0.0.${i + 1}` } });
        times.push(+(performance.now() - t0).toFixed(2));
      }
      times.sort((a, b) => a - b);
      apiLatency[ep] = {
        minMs: times[0],
        medianMs: times[Math.floor(times.length / 2)],
        maxMs: times[times.length - 1],
      };
    }

    const bundle = measureBundleSizes();
    const out = {
      timestamp: new Date().toISOString(),
      environment: { node: process.version, os: process.platform, mode: "next start (production build, local loopback)" },
      lighthouseRuns: lhRuns,
      bundle,
      apiLatency,
    };

    fs.writeFileSync(path.resolve("../evidence/performance_results.json"), JSON.stringify(out, null, 2));
    console.log(JSON.stringify(out, null, 2));
  } finally {
    await browser.close();
    server.kill("SIGTERM");
  }
}

run().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
