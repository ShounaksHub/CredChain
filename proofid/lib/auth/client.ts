import { getAddress } from "viem";

export interface AuthSessionInfo {
  authenticated: boolean;
  walletAddress?: string;
  chainId?: number;
  isAdmin?: boolean;
}

export function formatClientSiweMessage(params: {
  domain: string;
  address: string;
  statement: string;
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
    params.statement,
    "",
    `URI: ${params.uri}`,
    `Version: 1`,
    `Chain ID: ${params.chainId}`,
    `Nonce: ${params.nonce}`,
    `Issued At: ${params.issuedAt}`,
    `Expiration Time: ${params.expirationTime}`,
  ].join("\n");
}

export async function fetchAuthSession(): Promise<AuthSessionInfo> {
  try {
    const res = await fetch("/api/auth/me", {
      credentials: "include",
      cache: "no-store",
    });
    if (!res.ok) return { authenticated: false };
    return await res.json();
  } catch {
    return { authenticated: false };
  }
}

export async function performSiweSignIn(
  walletAddress: string,
  signMessageAsync: (args: { message: string }) => Promise<string>
): Promise<AuthSessionInfo> {
  const nonceRes = await fetch("/api/auth/nonce", {
    credentials: "include",
    cache: "no-store",
  });
  if (!nonceRes.ok) {
    const err = await nonceRes.json().catch(() => ({}));
    throw new Error(err.error || "Failed to obtain authentication challenge");
  }
  const challenge = await nonceRes.json();
  const issuedAt = new Date().toISOString();
  const expirationTime = new Date(challenge.expiresAt).toISOString();

  const message = formatClientSiweMessage({
    domain: challenge.domain,
    address: walletAddress,
    statement: challenge.statement,
    uri: challenge.uri,
    chainId: challenge.chainId,
    nonce: challenge.nonce,
    issuedAt,
    expirationTime,
  });

  const signature = await signMessageAsync({ message });

  const verifyRes = await fetch("/api/auth/verify", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, signature }),
  });

  if (!verifyRes.ok) {
    const err = await verifyRes.json().catch(() => ({}));
    throw new Error(err.error || "Wallet authentication failed");
  }

  return await verifyRes.json();
}

export async function performSiweLogout(): Promise<void> {
  await fetch("/api/auth/logout", {
    method: "POST",
    credentials: "include",
  }).catch(() => {});
}
