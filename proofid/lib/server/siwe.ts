import { getAddress, verifyMessage } from "viem";
import { consumeNonceAtomic } from "./store";
import { TARGET_CHAIN_ID } from "@/lib/web3/chains";

export const SIWE_STATEMENT = "Sign in to CredChain with your Ethereum account.";
export const SESSION_COOKIE_NAME = "credchain_session";

export interface ParsedSiweMessage {
  domain: string;
  address: string;
  statement: string;
  uri: string;
  version: string;
  chainId: number;
  nonce: string;
  issuedAt: string;
  expirationTime?: string;
}

export function buildSiweMessage(params: {
  domain: string;
  address: string;
  uri: string;
  chainId: number;
  nonce: string;
  issuedAt: string;
  expirationTime: string;
}): string {
  const checksumAddress = getAddress(params.address);
  return [
    `${params.domain} wants you to sign in with your Ethereum account:`,
    checksumAddress,
    "",
    SIWE_STATEMENT,
    "",
    `URI: ${params.uri}`,
    `Version: 1`,
    `Chain ID: ${params.chainId}`,
    `Nonce: ${params.nonce}`,
    `Issued At: ${params.issuedAt}`,
    `Expiration Time: ${params.expirationTime}`,
  ].join("\n");
}

export function parseSiweMessage(raw: string): ParsedSiweMessage | null {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  if (lines.length < 10) return null;

  const headerMatch = lines[0].match(/^(.+) wants you to sign in with your Ethereum account:$/);
  if (!headerMatch) return null;

  const domain = headerMatch[1].trim();
  const address = lines[1].trim();
  if (!/^0x[a-fA-F0-9]{40}$/.test(address)) return null;
  if (lines[2] !== "") return null;

  const statement = lines[3].trim();
  if (lines[4] !== "") return null;

  const fields: Record<string, string> = {};
  for (let i = 5; i < lines.length; i++) {
    const idx = lines[i].indexOf(":");
    if (idx === -1) return null;
    const key = lines[i].slice(0, idx).trim();
    const val = lines[i].slice(idx + 1).trim();
    fields[key] = val;
  }

  const uri = fields["URI"];
  const version = fields["Version"];
  const chainIdStr = fields["Chain ID"];
  const nonce = fields["Nonce"];
  const issuedAt = fields["Issued At"];
  const expirationTime = fields["Expiration Time"];

  if (!uri || version !== "1" || !chainIdStr || !nonce || !issuedAt || !expirationTime) {
    return null;
  }

  const chainId = Number(chainIdStr);
  if (!Number.isInteger(chainId) || chainId <= 0) return null;

  return {
    domain,
    address,
    statement,
    uri,
    version,
    chainId,
    nonce,
    issuedAt,
    expirationTime,
  };
}

export async function verifySiweLogin(params: {
  message: string;
  signature: string;
  expectedDomain: string;
  expectedOrigin: string;
}): Promise<{ ok: true; address: string; chainId: number } | { ok: false; error: string }> {
  const parsed = parseSiweMessage(params.message);
  if (!parsed) {
    return { ok: false, error: "Malformed SIWE message" };
  }

  if (parsed.statement !== SIWE_STATEMENT) {
    return { ok: false, error: "Invalid authentication context" };
  }

  if (parsed.domain.toLowerCase() !== params.expectedDomain.toLowerCase()) {
    return { ok: false, error: "Domain mismatch" };
  }

  try {
    const uriOrigin = new URL(parsed.uri).origin;
    if (uriOrigin.toLowerCase() !== params.expectedOrigin.toLowerCase()) {
      return { ok: false, error: "URI origin mismatch" };
    }
  } catch {
    return { ok: false, error: "Invalid URI in SIWE message" };
  }

  const expectedChainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID || TARGET_CHAIN_ID);
  if (parsed.chainId !== expectedChainId) {
    return { ok: false, error: "Chain ID mismatch" };
  }

  if (!/^[a-f0-9]{32}$/.test(parsed.nonce)) {
    return { ok: false, error: "Invalid nonce format" };
  }

  const now = Date.now();
  const issuedMs = Date.parse(parsed.issuedAt);
  const expMs = parsed.expirationTime ? Date.parse(parsed.expirationTime) : NaN;
  if (Number.isNaN(issuedMs) || Number.isNaN(expMs)) {
    return { ok: false, error: "Invalid timestamps" };
  }
  if (issuedMs > now + 60_000 || now - issuedMs > 5 * 60 * 1000) {
    return { ok: false, error: "Issued-At timestamp out of bounds" };
  }
  if (now >= expMs) {
    return { ok: false, error: "Authentication challenge expired" };
  }

  // Verify signature before or atomically with nonce consumption:
  // Verify signature first so an attacker cannot burn someone else's valid nonce with a garbage sig,
  // OR wait: nonce is random 128-bit hex known only to the session requester; verifying sig first + atomic consume
  // prevents invalid signatures from touching DB while atomic DELETE ensures single-use under race conditions.
  let sigValid = false;
  try {
    sigValid = await verifyMessage({
      address: parsed.address as `0x${string}`,
      message: params.message,
      signature: params.signature as `0x${string}`,
    });
  } catch {
    sigValid = false;
  }

  if (!sigValid) {
    return { ok: false, error: "Invalid signature" };
  }

  const consumed = consumeNonceAtomic(parsed.nonce);
  if (!consumed) {
    return { ok: false, error: "Nonce already used or expired" };
  }

  return {
    ok: true,
    address: parsed.address.toLowerCase(),
    chainId: parsed.chainId,
  };
}
