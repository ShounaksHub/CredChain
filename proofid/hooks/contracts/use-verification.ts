"use client";

import { useAccount } from "wagmi";
import { useProfile, type VerificationStatus } from "@/hooks/contracts/use-profile";
import { PROOFID_REGISTRY_ADDRESS } from "@/lib/contracts/config";
import { TARGET_NETWORK_NAME } from "@/lib/web3/chains";
import type { VerificationInfo } from "@/types/contracts";

export function useVerification(walletAddress?: `0x${string}`) {
  const { address: connectedAddress } = useAccount();
  const targetAddress = walletAddress ?? connectedAddress;
  const {
    profile,
    isLoading,
    isError,
    isProfileMissing,
    isHashVerified,
    verificationStatus,
  } = useProfile(targetAddress);

  let verification: VerificationInfo | null = null;

  if (profile) {
    const createdDate = new Date(profile.createdAt * 1000);
    verification = {
      walletAddress: profile.walletAddress,
      transactionHash: profile.profileHash,
      network: TARGET_NETWORK_NAME,
      blockNumber: "—",
      createdAt: createdDate.toISOString().replace("T", " ").slice(0, 19) + " UTC",
      // Only treat as approved when both on-chain approval and content integrity pass
      isVerified: verificationStatus === "registry_approved",
      contractAddress: PROOFID_REGISTRY_ADDRESS,
      profileHash: profile.profileHash,
    };
  }

  return {
    verification,
    verificationStatus: verificationStatus as VerificationStatus,
    isHashVerified,
    isLoading,
    isError,
    isProfileMissing,
  };
}
