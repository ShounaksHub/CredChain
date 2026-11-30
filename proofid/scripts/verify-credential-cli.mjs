#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { decodeProtectedHeader, importJWK, jwtVerify } from "jose";

const ALLOWED_ALGS = ["EdDSA", "ES256"];

function usage() {
  console.error(
    "Usage: node scripts/verify-credential-cli.mjs --vc <path-to-vc.json|jwt> --jwk <path-to-public-jwk.json>"
  );
  process.exit(2);
}

const args = process.argv.slice(2);
const vcIdx = args.indexOf("--vc");
const jwkIdx = args.indexOf("--jwk");
if (vcIdx === -1 || jwkIdx === -1 || !args[vcIdx + 1] || !args[jwkIdx + 1]) {
  usage();
}

const vcRaw = readFileSync(args[vcIdx + 1], "utf8").trim();
const publicJwk = JSON.parse(readFileSync(args[jwkIdx + 1], "utf8"));

const jwt = vcRaw.startsWith("{") ? JSON.parse(vcRaw).jwt : vcRaw;
if (!jwt || typeof jwt !== "string") {
  console.error("FAIL: Missing signed JWT in credential file");
  process.exit(1);
}

const header = decodeProtectedHeader(jwt);
if (!header.alg || !ALLOWED_ALGS.includes(header.alg)) {
  console.error(`FAIL: Disallowed algorithm '${String(header.alg)}'`);
  process.exit(1);
}

const key = await importJWK(publicJwk, header.alg);
const { payload } = await jwtVerify(jwt, key, { algorithms: ALLOWED_ALGS });
const vc = payload.vc;

console.log(
  JSON.stringify(
    {
      valid: true,
      mode: "offline-cryptographic",
      alg: header.alg,
      kid: header.kid,
      credentialId: vc?.id,
      issuer: vc?.issuer,
      subject: vc?.credentialSubject,
      validFrom: vc?.validFrom,
      validUntil: vc?.validUntil ?? null,
    },
    null,
    2
  )
);
