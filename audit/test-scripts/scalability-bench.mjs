import fs from "node:fs";
import path from "node:path";

const PROOFID_DIR = path.resolve("../../proofid");
const MOCK_DB_PATH = path.join(PROOFID_DIR, "lib", "ipfs", "mock-db.json");

function makeEntries(n) {
  const arr = [];
  for (let i = 0; i < n; i++) {
    const addr = `0x${i.toString(16).padStart(40, "0")}`;
    arr.push({
      cid: `QmMockIPFSGatewayHash${1000 + i}${String(i).padStart(4, "0")}`,
      walletAddress: addr,
      username: `student_${i}`,
      pinnedAt: new Date().toISOString(),
      profile: {
        username: `student_${i}`,
        fullName: `Student Number ${i}`,
        university: "Test University",
        department: "Computer Science",
        graduationYear: 2026,
        bio: "A".repeat(250),
        skills: ["TypeScript", "Solidity", "Next.js", "Cryptography"],
        achievements: [{ title: "Achievement 1", issuer: "Uni", date: "2026" }],
        projects: [{ title: "Project 1", description: "Description text", tags: ["Web3"] }],
        socials: { github: "https://github.com/user", linkedin: "", portfolio: "" },
      },
    });
  }
  return arr;
}

const results = [];
try {
  for (const n of [100, 1000, 5000]) {
    const entries = makeEntries(n);
    const jsonStr = JSON.stringify(entries, null, 2);
    const bytes = Buffer.byteLength(jsonStr, "utf8");

    const tWrite0 = performance.now();
    fs.writeFileSync(MOCK_DB_PATH, jsonStr, "utf8");
    const writeMs = +(performance.now() - tWrite0).toFixed(2);

    const tRead0 = performance.now();
    const parsed = JSON.parse(fs.readFileSync(MOCK_DB_PATH, "utf8"));
    const match = parsed.find((x) => x.username === `student_${n - 1}`);
    const readLookupMs = +(performance.now() - tRead0).toFixed(2);

    results.push({
      records: n,
      fileSizeKB: +(bytes / 1024).toFixed(2),
      syncWriteMs: writeMs,
      syncReadAndLinearScanMs: readLookupMs,
      foundLastRecord: Boolean(match),
    });
  }
  fs.writeFileSync(
    path.resolve("../evidence/scalability_bench.json"),
    JSON.stringify({ timestamp: new Date().toISOString(), results }, null, 2)
  );
  console.log(JSON.stringify(results, null, 2));
} finally {
  if (fs.existsSync(MOCK_DB_PATH)) fs.unlinkSync(MOCK_DB_PATH);
}
