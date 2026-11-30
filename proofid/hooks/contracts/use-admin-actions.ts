"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  useAccount,
  usePublicClient,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";
import { proofIdRegistryConfig } from "@/lib/contracts/config";
import { TARGET_CHAIN_ID } from "@/lib/web3/chains";
import type { TxLifecycleState } from "./use-create-profile";

export function useAdminActions() {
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

  useEffect(() => {
    if (
      submittedAddressRef.current &&
      address &&
      address.toLowerCase() !== submittedAddressRef.current.toLowerCase() &&
      txState !== "idle" &&
      txState !== "confirmed"
    ) {
      setTxState("failed");
      setWriteError(new Error("Admin wallet changed during pending transaction."));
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

  const executeAdminTx = useCallback(
    async (
      functionName: "verifyStudent" | "removeVerification",
      studentWallet: `0x${string}`
    ): Promise<boolean> => {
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
        setWriteError(new Error("Admin wallet not connected."));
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
          functionName,
          args: [studentWallet],
          account: address,
        });

        setTxState("awaiting_wallet");
        const hash = await writeContractAsync(request);
        setTxHash(hash);
        setTxState("confirming");
        return true;
      } catch (err) {
        setTxState("failed");
        setWriteError(err instanceof Error ? err : new Error("Admin transaction failed."));
        return false;
      }
    },
    [address, chainId, publicClient, writeContractAsync, txState]
  );

  const verifyStudent = useCallback(
    (walletAddress: `0x${string}`) => executeAdminTx("verifyStudent", walletAddress),
    [executeAdminTx]
  );

  const removeVerification = useCallback(
    (walletAddress: `0x${string}`) => executeAdminTx("removeVerification", walletAddress),
    [executeAdminTx]
  );

  return {
    verifyStudent,
    removeVerification,
    txState,
    txHash,
    isPending:
      txState === "preparing" ||
      txState === "awaiting_wallet" ||
      txState === "submitted" ||
      txState === "confirming" ||
      isWaitingReceipt,
    isConfirmed: txState === "confirmed",
    writeError,
    reset,
  };
}
