import { getServerRpcClient } from "./chain-admin";
import {
  CREDENTIAL_REGISTRY_ABI,
  CREDENTIAL_REGISTRY_ADDRESS,
  INSTITUTION_REGISTRY_ABI,
  INSTITUTION_REGISTRY_ADDRESS,
  isPhase2ChainConfigured,
} from "@/lib/contracts/phase2-config";
import type { VerifierOnChainState } from "@/lib/credentials/verifier";
import { idToBytes32 } from "@/lib/credentials/commitment";
import type { W3CAcademicCredential } from "@/lib/credentials/schema";

const STATUS_MAP: Record<number, "Active" | "Suspended" | "Revoked" | "Superseded"> = {
  1: "Active",
  2: "Suspended",
  3: "Revoked",
  4: "Superseded",
};

const ZERO_ADDR = "0x0000000000000000000000000000000000000000";

function getInstRegAddr(): `0x${string}` {
  return (process.env.INSTITUTION_REGISTRY_ADDRESS ||
    process.env.NEXT_PUBLIC_INSTITUTION_REGISTRY_ADDRESS ||
    INSTITUTION_REGISTRY_ADDRESS) as `0x${string}`;
}

function getCredRegAddr(): `0x${string}` {
  return (process.env.CREDENTIAL_REGISTRY_ADDRESS ||
    process.env.NEXT_PUBLIC_CREDENTIAL_REGISTRY_ADDRESS ||
    CREDENTIAL_REGISTRY_ADDRESS) as `0x${string}`;
}

export function isServerPhase2ChainConfigured(): boolean {
  return (
    getInstRegAddr().toLowerCase() !== ZERO_ADDR &&
    getCredRegAddr().toLowerCase() !== ZERO_ADDR &&
    (isPhase2ChainConfigured() ||
      Boolean(process.env.CREDENTIAL_REGISTRY_ADDRESS || process.env.INSTITUTION_REGISTRY_ADDRESS))
  );
}

export async function readCredentialOnChainState(
  vc: W3CAcademicCredential,
  keyIdStr: string
): Promise<VerifierOnChainState> {
  if (!isServerPhase2ChainConfigured()) {
    return { anchored: false, unavailable: false };
  }

  const evidence = vc.evidence?.[0];
  if (!evidence) {
    return { anchored: false };
  }

  const client = getServerRpcClient();
  const credIdBytes32 = idToBytes32(evidence.credentialId);
  const instIdBytes32 = idToBytes32(evidence.institutionId);
  const keyIdBytes32 = idToBytes32(keyIdStr);

  try {
    const credAddr = getCredRegAddr();
    const instAddr = getInstRegAddr();
    const anchor = (await client.readContract({
      address: credAddr,
      abi: CREDENTIAL_REGISTRY_ABI,
      functionName: "getCredential",
      args: [credIdBytes32],
    })) as {
      credentialId: `0x${string}`;
      institutionId: `0x${string}`;
      commitment: `0x${string}`;
      keyId: `0x${string}`;
      issuer: `0x${string}`;
      issuedAt: bigint;
      anchoredAt: bigint;
      expiresAt: bigint;
      statusUpdatedAt: bigint;
      status: number;
      supersededBy: `0x${string}`;
      replacedFrom: `0x${string}`;
    };

    const [instActive, keyValidAtAnchor] = await Promise.all([
      client.readContract({
        address: instAddr,
        abi: INSTITUTION_REGISTRY_ABI,
        functionName: "isInstitutionActive",
        args: [instIdBytes32],
      }) as Promise<boolean>,
      client.readContract({
        address: instAddr,
        abi: INSTITUTION_REGISTRY_ABI,
        functionName: "isSigningKeyValidAt",
        args: [instIdBytes32, keyIdBytes32, anchor.anchoredAt],
      }) as Promise<boolean>,
    ]);

    const zeroBytes32 =
      "0x0000000000000000000000000000000000000000000000000000000000000000";

    return {
      anchored: true,
      commitment: anchor.commitment,
      institutionActive: instActive,
      keyValidAtAnchor,
      anchoredAt: Number(anchor.anchoredAt),
      expiresAt: Number(anchor.expiresAt),
      status: STATUS_MAP[Number(anchor.status)] ?? "Active",
      supersededBy:
        anchor.supersededBy !== zeroBytes32 ? anchor.supersededBy : undefined,
      replacedFrom:
        anchor.replacedFrom !== zeroBytes32 ? anchor.replacedFrom : undefined,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("CredentialNotFound") || msg.includes("reverted")) {
      return { anchored: false };
    }
    return { anchored: false, unavailable: true };
  }
}

export async function readGovernanceAddress(): Promise<string | null> {
  if (!isServerPhase2ChainConfigured()) return null;
  try {
    const client = getServerRpcClient();
    const admin = (await client.readContract({
      address: getInstRegAddr(),
      abi: INSTITUTION_REGISTRY_ABI,
      functionName: "defaultAdmin",
      args: [],
    })) as string;
    return admin.toLowerCase();
  } catch {
    return null;
  }
}
