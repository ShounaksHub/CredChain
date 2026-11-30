"use client";

import { useReadContract, useAccount } from "wagmi";
import { proofIdRegistryConfig } from "@/lib/contracts/config";
import type { OnChainProfile, OffChainProfileData } from "@/types/contracts";
import type { Hex } from "viem";
import { useState, useEffect, useCallback } from "react";
import { fetchProfileFromIPFS, verifyProfileIntegrity } from "@/lib/ipfs/client";

export type VerificationStatus =
  | "loading"
  | "not_found"
  | "unavailable"
  | "integrity_failed"
  | "registry_approved"
  | "not_verified";

/**
 * Reads the authoritative on-chain profile from ProofIDRegistry and verifies
 * off-chain storage content against the on-chain SHA-256 profileHash.
 */
export function useProfile(walletAddress?: `0x${string}`) {
  const { address: connectedAddress } = useAccount();
  const targetAddress = walletAddress ?? connectedAddress;

  const {
    data,
    isLoading: loadingContract,
    isError: contractIsError,
    error: contractError,
    refetch: refetchContract,
  } = useReadContract({
    ...proofIdRegistryConfig,
    functionName: "getProfile",
    args: targetAddress ? [targetAddress] : undefined,
    query: {
      enabled: Boolean(targetAddress),
      retry: 1,
    },
  });

  const [offChainData, setOffChainData] = useState<OffChainProfileData | null>(null);
  const [loadingIPFS, setLoadingIPFS] = useState(false);
  const [ipfsError, setIpfsError] = useState<string | null>(null);
  const [isHashVerified, setIsHashVerified] = useState<boolean | null>(null);

  let profile: OnChainProfile | null = null;

  if (data) {
    const [
      wallet_,
      fullName,
      university,
      department,
      graduationYear,
      profileHash,
      createdAt,
      updatedAt,
      verified,
    ] = data as [
      `0x${string}`,
      string,
      string,
      string,
      number,
      Hex,
      number,
      number,
      boolean,
    ];

    profile = {
      walletAddress: wallet_,
      fullName,
      university,
      department,
      graduationYear: Number(graduationYear),
      profileHash,
      createdAt: Number(createdAt),
      updatedAt: Number(updatedAt),
      isVerified: Boolean(verified),
    };
  }

  const contractErrorMessage = contractError?.message?.toLowerCase() ?? "";
  const isProfileMissing = Boolean(
    targetAddress &&
      contractIsError &&
      contractErrorMessage.includes("profiledoesnotexist")
  );
  const isChainUnavailable = Boolean(
    targetAddress && contractIsError && !isProfileMissing
  );

  const loadOffChain = useCallback(async (addr: string, expectedHash?: Hex) => {
    setLoadingIPFS(true);
    setIpfsError(null);
    setIsHashVerified(null);

    try {
      const { profile: ipfsData } = await fetchProfileFromIPFS(addr);
      setOffChainData(ipfsData);
      if (expectedHash) {
        const matches = await verifyProfileIntegrity(ipfsData, expectedHash);
        setIsHashVerified(matches);
      } else {
        setIsHashVerified(null);
      }
    } catch (err) {
      setOffChainData(null);
      setIsHashVerified(null);
      setIpfsError(err instanceof Error ? err.message : "Failed to load off-chain profile");
    } finally {
      setLoadingIPFS(false);
    }
  }, []);

  useEffect(() => {
    if (!targetAddress) {
      setOffChainData(null);
      setIpfsError(null);
      setIsHashVerified(null);
      return;
    }
    if (loadingContract) return;
    if (isProfileMissing || isChainUnavailable || !profile) {
      setOffChainData(null);
      setIsHashVerified(null);
      return;
    }

    let cancelled = false;
    setLoadingIPFS(true);
    setIpfsError(null);

    fetchProfileFromIPFS(targetAddress)
      .then(async ({ profile: ipfsData }) => {
        if (cancelled) return;
        setOffChainData(ipfsData);
        const matches = await verifyProfileIntegrity(ipfsData, profile!.profileHash);
        if (!cancelled) {
          setIsHashVerified(matches);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setOffChainData(null);
        setIsHashVerified(null);
        setIpfsError(err instanceof Error ? err.message : "Failed to load off-chain profile");
      })
      .finally(() => {
        if (!cancelled) setLoadingIPFS(false);
      });

    return () => {
      cancelled = true;
    };
  }, [targetAddress, loadingContract, isProfileMissing, isChainUnavailable, profile?.profileHash]);

  const refetch = useCallback(async () => {
    const res = await refetchContract();
    const tuple = res.data as
      | [`0x${string}`, string, string, string, number, Hex, number, number, boolean]
      | undefined;
    if (targetAddress && tuple?.[5]) {
      await loadOffChain(targetAddress, tuple[5]);
    }
  }, [refetchContract, targetAddress, loadOffChain]);

  const isLoading = Boolean(targetAddress && (loadingContract || loadingIPFS));

  let verificationStatus: VerificationStatus = "not_found";
  if (isLoading) {
    verificationStatus = "loading";
  } else if (isChainUnavailable) {
    verificationStatus = "unavailable";
  } else if (isProfileMissing || !profile) {
    verificationStatus = "not_found";
  } else if (isHashVerified === false) {
    verificationStatus = "integrity_failed";
  } else if (!offChainData && ipfsError) {
    verificationStatus = "unavailable";
  } else if (profile.isVerified && isHashVerified === true) {
    verificationStatus = "registry_approved";
  } else {
    verificationStatus = "not_verified";
  }

  return {
    profile,
    offChainData,
    isLoading,
    isError: isChainUnavailable,
    isChainUnavailable,
    ipfsError,
    isProfileMissing,
    isHashVerified,
    verificationStatus,
    refetch,
  };
}
