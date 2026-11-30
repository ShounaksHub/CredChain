import { createPublicClient, http } from "viem";
import { polygonAmoy, hardhat } from "viem/chains";
import { proofIdRegistryAbi, PROOFID_REGISTRY_ADDRESS } from "@/lib/contracts/config";

export function getServerRpcClient() {
  const chainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID || "80002");
  const isLocal = chainId === 31337;
  const rpcUrl =
    process.env.RPC_URL ||
    process.env.NEXT_PUBLIC_RPC_URL ||
    (isLocal ? "http://127.0.0.1:8545" : "https://polygon-amoy-bor-rpc.publicnode.com");

  return createPublicClient({
    chain: isLocal ? hardhat : polygonAmoy,
    transport: http(rpcUrl, { timeout: 10000 }),
  });
}

/**
 * Checks server-side admin privileges.
 * Reconciles ADMIN_WALLET env var with on-chain ProofIDRegistry.owner() when reachable.
 */
export async function checkIsAuthorizedAdmin(walletAddress: string): Promise<{
  isAdmin: boolean;
  reconciledWithContract: boolean;
  reason?: string;
}> {
  const cleanWallet = walletAddress.toLowerCase();
  const envAdmin = process.env.ADMIN_WALLET?.trim().toLowerCase();

  if (!envAdmin) {
    return { isAdmin: false, reconciledWithContract: false, reason: "ADMIN_WALLET not configured" };
  }

  if (cleanWallet !== envAdmin) {
    return { isAdmin: false, reconciledWithContract: false, reason: "Wallet is not ADMIN_WALLET" };
  }

  try {
    const client = getServerRpcClient();
    const onChainOwner = (await client.readContract({
      address: PROOFID_REGISTRY_ADDRESS,
      abi: proofIdRegistryAbi,
      functionName: "owner",
    })) as string;

    if (onChainOwner.toLowerCase() !== cleanWallet) {
      return {
        isAdmin: false,
        reconciledWithContract: true,
        reason: "Wallet does not match on-chain contract owner()",
      };
    }

    return { isAdmin: true, reconciledWithContract: true };
  } catch {
    // In production when RPC is unreachable, we still require ADMIN_WALLET match;
    // any actual admin contract transaction is still enforced on-chain by onlyOwner.
    return { isAdmin: true, reconciledWithContract: false };
  }
}
