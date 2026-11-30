"use client";

import { useState, useEffect } from "react";

export function useResolveUsername(username: string) {
  const [walletAddress, setWalletAddress] = useState<`0x${string}` | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isNotFound, setIsNotFound] = useState(false);

  useEffect(() => {
    if (!username) {
      setIsLoading(false);
      setIsNotFound(true);
      return;
    }

    let cancelled = false;
    setIsLoading(true);

    fetch(`/api/ipfs/resolve-username?username=${encodeURIComponent(username.toLowerCase())}`, {
      cache: "no-store",
    })
      .then((res) => {
        if (!res.ok) throw new Error("Not found");
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (data.walletAddress) {
          setWalletAddress(data.walletAddress as `0x${string}`);
          setIsNotFound(false);
        } else {
          setWalletAddress(null);
          setIsNotFound(true);
        }
      })
      .catch(() => {
        if (cancelled) return;
        setWalletAddress(null);
        setIsNotFound(true);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [username]);

  return {
    walletAddress,
    isLoading,
    isNotFound,
  };
}
