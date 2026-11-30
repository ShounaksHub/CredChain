"use client";

import { useReadContract, useAccount } from "wagmi";
import { proofIdRegistryConfig } from "@/lib/contracts/config";

export function useProfileExists(walletAddress?: `0x${string}`) {
  const { address: connectedAddress } = useAccount();
  const targetAddress = walletAddress ?? connectedAddress;

  const { data, isLoading, isError, refetch } = useReadContract({
    ...proofIdRegistryConfig,
    functionName: "profileExists",
    args: targetAddress ? [targetAddress] : undefined,
    query: {
      enabled: Boolean(targetAddress),
      retry: 1,
    },
  });

  return {
    exists: targetAddress ? (data as boolean | undefined) : undefined,
    isLoading: Boolean(targetAddress && isLoading),
    isError,
    refetch,
  };
}
