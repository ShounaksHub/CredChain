"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useAccount,
  usePublicClient,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import type { Hex } from "viem";
import { proofIdRegistryConfig } from "@/lib/contracts/config";
import { TARGET_CHAIN_ID } from "@/lib/web3/chains";

export type TxLifecycleState =
  | "idle"
  | "preparing"
  | "awaiting_wallet"
  | "submitted"
  | "confirming"
  | "confirmed"
  | "reverted"
  | "failed";

export function useCreateProfile() {
  const { address, chainId } = useAccount();
  const publicClient = usePublicClient();
  const queryClient = useQueryClient();
  const { writeContractAsync } = useWriteContract();

  const [txState, setTxState] = useState<TxLifecycleState>("idle");
  const [txHash, setTxHash] = useState<`0x${string}` | undefined>(undefined);
  const [writeError, setWriteError] = useState<Error | null>(null);
  const submittedAddressRef = useRef<string | undefined>(undefined);

  const {
    data: receipt,
    isLoading: isWaitingReceipt,
    isSuccess: isReceiptSuccess,
    isError: isReceiptError,
    error: receiptError,
  } = useWaitForTransactionReceipt({
    hash: txHash,
    query: {
      enabled: Boolean(txHash),
    },
  });

  // Guard against account switching while a transaction is pending
  useEffect(() => {
    if (
      submittedAddressRef.current &&
      address &&
      address.toLowerCase() !== submittedAddressRef.current.toLowerCase() &&
      txState !== "idle" &&
      txState !== "confirmed"
    ) {
      setTxState("failed");
      setWriteError(new Error("Wallet account changed during pending transaction."));
      setTxHash(undefined);
    }
  }, [address, txState]);

  useEffect(() => {
    if (!txHash) return;
    if (isReceiptSuccess && receipt) {
      if (receipt.status === "success") {
        setTxState("confirmed");
        queryClient.invalidateQueries();
      } else {
        setTxState("reverted");
        setWriteError(new Error("Transaction reverted on-chain."));
      }
    } else if (isReceiptError && receiptError) {
      setTxState("failed");
      setWriteError(
        receiptError instanceof Error ? receiptError : new Error("Transaction confirmation failed.")
      );
    }
  }, [txHash, isReceiptSuccess, isReceiptError, receipt, receiptError]);

  const reset = useCallback(() => {
    setTxState("idle");
    setTxHash(undefined);
    setWriteError(null);
    submittedAddressRef.current = undefined;
  }, []);

  const createProfile = useCallback(
    async (args: {
      fullName: string;
      university: string;
      department: string;
      graduationYear: number;
      profileHash: Hex;
    }): Promise<boolean> => {
      if (
        txState === "preparing" ||
        txState === "awaiting_wallet" ||
        txState === "submitted" ||
        txState === "confirming"
      ) {
        return false;
      }

      if (!address) {
        setTxState("failed");
        setWriteError(new Error("Wallet not connected."));
        return false;
      }

      if (chainId !== TARGET_CHAIN_ID) {
        setTxState("failed");
        setWriteError(new Error("Wrong blockchain network. Please switch to the target network."));
        return false;
      }

      if (!publicClient) {
        setTxState("failed");
        setWriteError(new Error("Blockchain RPC client unavailable."));
        return false;
      }

      setWriteError(null);
      setTxHash(undefined);
      submittedAddressRef.current = address;
      setTxState("preparing");

      try {
        const { request } = await publicClient.simulateContract({
          ...proofIdRegistryConfig,
          functionName: "createProfile",
          args: [
            args.fullName,
            args.university,
            args.department,
            args.graduationYear,
            args.profileHash,
          ],
          account: address,
        });

        setTxState("awaiting_wallet");
        const hash = await writeContractAsync(request);
        setTxHash(hash);
        setTxState("confirming");
        return true;
      } catch (err) {
        setTxState("failed");
        setWriteError(err instanceof Error ? err : new Error("Transaction failed."));
        return false;
      }
    },
    [address, chainId, publicClient, writeContractAsync, txState]
  );

  return {
    createProfile,
    txState,
    isPending: txState === "preparing" || txState === "awaiting_wallet",
    isConfirming: txState === "submitted" || txState === "confirming" || isWaitingReceipt,
    isSuccess: txState === "confirmed",
    txHash,
    receipt,
    writeError,
    reset,
  };
}
