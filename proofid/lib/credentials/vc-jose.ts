import {
  SignJWT,
  decodeProtectedHeader,
  exportJWK,
  generateKeyPair,
  importJWK,
  jwtVerify,
  type JWK,
} from "jose";
import type {
  PortableVcEnvelope,
  SupportedVcAlgorithm,
  W3CAcademicCredential,
} from "./schema";

export const ALLOWED_VC_ALGORITHMS: readonly SupportedVcAlgorithm[] = ["EdDSA", "ES256"];

export interface GeneratedSigningKeyPair {
  algorithm: SupportedVcAlgorithm;
  publicJwk: JWK;
  privateJwk: JWK;
}

export async function generateInstitutionalKeyPair(
  algorithm: SupportedVcAlgorithm = "EdDSA"
): Promise<GeneratedSigningKeyPair> {
  if (!ALLOWED_VC_ALGORITHMS.includes(algorithm)) {
    throw new Error(`Unsupported VC signing algorithm: ${algorithm}`);
  }
  const { publicKey, privateKey } = await generateKeyPair(algorithm, {
    extractable: true,
    crv: algorithm === "EdDSA" ? "Ed25519" : undefined,
  });
  const publicJwk = await exportJWK(publicKey);
  const privateJwk = await exportJWK(privateKey);
  publicJwk.alg = algorithm;
  privateJwk.alg = algorithm;
  return { algorithm, publicJwk, privateJwk };
}

export async function signVerifiableCredentialJwt(params: {
  vc: W3CAcademicCredential;
  privateJwk: JWK;
  keyId: string;
  algorithm: SupportedVcAlgorithm;
}): Promise<PortableVcEnvelope> {
  if (!ALLOWED_VC_ALGORITHMS.includes(params.algorithm)) {
    throw new Error(`Unsupported VC signing algorithm: ${params.algorithm}`);
  }
  const key = await importJWK(params.privateJwk, params.algorithm);
  const nbf = Math.floor(new Date(params.vc.validFrom).getTime() / 1000);
  const jwtBuilder = new SignJWT({ vc: params.vc })
    .setProtectedHeader({
      alg: params.algorithm,
      typ: "vc+jwt",
      kid: params.keyId,
    })
    .setIssuer(params.vc.issuer.id)
    .setSubject(params.vc.credentialSubject.id)
    .setJti(params.vc.id)
    .setIssuedAt(nbf)
    .setNotBefore(nbf);

  if (params.vc.validUntil) {
    const exp = Math.floor(new Date(params.vc.validUntil).getTime() / 1000);
    jwtBuilder.setExpirationTime(exp);
  }

  const jwt = await jwtBuilder.sign(key);
  return {
    format: "application/vc+jwt",
    mediaType: "application/vc+jwt",
    jwt,
    credential: params.vc,
  };
}

export function extractJwtFromInput(input: string | PortableVcEnvelope): string {
  if (typeof input === "string") {
    const trimmed = input.trim();
    if (trimmed.startsWith("{")) {
      const parsed = JSON.parse(trimmed) as Partial<PortableVcEnvelope>;
      if (typeof parsed.jwt === "string" && parsed.jwt.length > 0) {
        return parsed.jwt;
      }
      throw new Error("Uploaded JSON envelope does not contain a signed 'jwt' field");
    }
    return trimmed;
  }
  if (input && typeof input.jwt === "string" && input.jwt.length > 0) {
    return input.jwt;
  }
  throw new Error("Invalid credential input");
}

export function inspectVcJwtHeader(jwt: string): {
  alg?: string;
  kid?: string;
  typ?: string;
} {
  return decodeProtectedHeader(jwt);
}

export async function verifyVcJwtSignature(params: {
  jwt: string;
  publicJwk: JWK;
  currentTimestampSec?: number;
}): Promise<{
  vc: W3CAcademicCredential;
  alg: SupportedVcAlgorithm;
  kid: string;
}> {
  const header = decodeProtectedHeader(params.jwt);
  if (
    !header.alg ||
    !ALLOWED_VC_ALGORITHMS.includes(header.alg as SupportedVcAlgorithm)
  ) {
    throw new Error(`Disallowed or missing JWS algorithm: ${String(header.alg)}`);
  }
  if (!header.kid || typeof header.kid !== "string") {
    throw new Error("Missing signing key 'kid' in JWS protected header");
  }

  const alg = header.alg as SupportedVcAlgorithm;
  const key = await importJWK(params.publicJwk, alg);
  const { payload } = await jwtVerify(params.jwt, key, {
    algorithms: [...ALLOWED_VC_ALGORITHMS],
    currentDate: params.currentTimestampSec
      ? new Date(params.currentTimestampSec * 1000)
      : undefined,
  });

  const vc = (payload as { vc?: W3CAcademicCredential }).vc;
  if (
    !vc ||
    !Array.isArray(vc["@context"]) ||
    !vc["@context"].includes("https://www.w3.org/ns/credentials/v2") ||
    !Array.isArray(vc.type) ||
    !vc.type.includes("VerifiableCredential") ||
    !vc.credentialSubject
  ) {
    throw new Error("JWT payload does not contain a valid W3C VerifiableCredential v2 object");
  }

  return { vc, alg, kid: header.kid };
}
