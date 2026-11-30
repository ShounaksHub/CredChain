import { NextResponse } from "next/server";
import { getAuthenticatedSession, jsonError, verifyCsrfOrigin } from "@/lib/server/csrf";
import {
  isLocalDbAllowed,
  saveLocalProfileAtomic,
  StorageUnavailableError,
  UsernameTakenError,
} from "@/lib/server/store";
import { buildRateLimitHeaders, buildRateLimitKey, rateLimit } from "@/utils/rate-limit";
import { profileSchema, validateZod, walletAddressSchema } from "@/utils/validation";

export async function POST(request: Request) {
  if (!verifyCsrfOrigin(request)) {
    return jsonError("Forbidden: Cross-site request blocked", 403);
  }

  const session = await getAuthenticatedSession();
  if (!session) {
    return jsonError("Unauthorized: Valid wallet session required", 401);
  }

  const rl = await rateLimit(
    buildRateLimitKey(request, "ipfs-upload", session.walletAddress),
    "write"
  );
  const rlHeaders = buildRateLimitHeaders(rl);
  if (!rl.success) {
    return jsonError("Too many requests", 429, rlHeaders);
  }

  let bodyText: string;
  try {
    bodyText = await request.text();
  } catch {
    return jsonError("Failed to read request body", 400, rlHeaders);
  }

  if (bodyText.length > 50000) {
    return jsonError("Payload too large", 413, rlHeaders);
  }

  let parsedBody: { walletAddress?: unknown; profile?: unknown };
  try {
    parsedBody = JSON.parse(bodyText);
  } catch {
    return jsonError("Invalid JSON payload", 400, rlHeaders);
  }

  // If client supplied walletAddress, ensure it matches the authenticated session
  if (parsedBody.walletAddress !== undefined) {
    let bodyWallet: string;
    try {
      bodyWallet = validateZod(walletAddressSchema, parsedBody.walletAddress);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Invalid wallet address";
      return jsonError(msg, 400, rlHeaders);
    }
    if (bodyWallet.toLowerCase() !== session.walletAddress.toLowerCase()) {
      return jsonError("Forbidden: Cannot modify another wallet's profile", 403, rlHeaders);
    }
  }

  let profile: ReturnType<typeof profileSchema.parse>;
  try {
    profile = validateZod(profileSchema, parsedBody.profile);
    profile.username = profile.username.trim().toLowerCase();
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Validation failed";
    return jsonError(msg, 400, rlHeaders);
  }

  const authenticatedWallet = session.walletAddress.toLowerCase();
  const pinataJwt = process.env.PINATA_JWT;

  if (!pinataJwt) {
    if (!isLocalDbAllowed()) {
      return jsonError("Storage service not configured for production", 503, rlHeaders);
    }
    try {
      const cid = saveLocalProfileAtomic(authenticatedWallet, profile.username, profile);
      return NextResponse.json({ cid, walletAddress: authenticatedWallet }, { headers: rlHeaders });
    } catch (err) {
      if (err instanceof UsernameTakenError) {
        return jsonError(err.message, 409, rlHeaders);
      }
      if (err instanceof StorageUnavailableError) {
        return jsonError("Storage service unavailable", 503, rlHeaders);
      }
      return jsonError("Failed to persist profile", 500, rlHeaders);
    }
  }

  try {
    // Enforce username uniqueness against Pinata metadata before pinning
    const query = `status=pinned&metadata[keyvalues]=${encodeURIComponent(
      JSON.stringify({ username: { value: profile.username, op: "eq" } })
    )}`;
    const checkRes = await fetch(`https://api.pinata.cloud/data/pinList?${query}`, {
      headers: { Authorization: `Bearer ${pinataJwt}` },
      cache: "no-store",
    });

    if (!checkRes.ok) {
      return jsonError("Failed to verify username availability", 502, rlHeaders);
    }

    const existing = await checkRes.json();
    const conflict = (existing.rows ?? []).find((row: any) => {
      const owner = String(row?.metadata?.keyvalues?.walletAddress || "").toLowerCase();
      return owner && owner !== authenticatedWallet;
    });
    if (conflict) {
      return jsonError(
        `Username "${profile.username}" is already claimed by another wallet`,
        409,
        rlHeaders
      );
    }

    const pinBody = {
      pinataContent: profile,
      pinataMetadata: {
        name: `credchain-profile-${authenticatedWallet}`,
        keyvalues: {
          username: profile.username,
          walletAddress: authenticatedWallet,
        },
      },
    };

    const res = await fetch("https://api.pinata.cloud/pinning/pinJSONToIPFS", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${pinataJwt}`,
      },
      body: JSON.stringify(pinBody),
    });

    if (!res.ok) {
      return jsonError("IPFS upload failed", 502, rlHeaders);
    }

    const result = await res.json();
    return NextResponse.json(
      { cid: result.IpfsHash, walletAddress: authenticatedWallet },
      { headers: rlHeaders }
    );
  } catch {
    return jsonError("Internal server error during upload", 500, rlHeaders);
  }
}
