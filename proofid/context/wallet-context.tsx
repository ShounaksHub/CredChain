"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import {
  useAccount,
  useChainId,
  useConnect,
  useDisconnect,
  useSignMessage,
} from "wagmi";
import { toast } from "@/hooks/use-toast";
import { classifyWalletError, getNetworkLabel, isSupportedChain } from "@/utils/web3";
import {
  fetchAuthSession,
  performSiweLogout,
  performSiweSignIn,
} from "@/lib/auth/client";
import type { WalletState } from "@/types/web3";

interface WalletContextValue extends WalletState {
  connectWallet: () => Promise<void>;
  disconnectWallet: () => void;
  isAuthenticated: boolean;
  isAuthenticating: boolean;
  isCheckingAuth: boolean;
  isAdmin: boolean;
  signIn: () => Promise<boolean>;
  ensureAuthenticated: () => Promise<boolean>;
}

const WalletContext = createContext<WalletContextValue | null>(null);

export function WalletProvider({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  const { address, isConnected, isConnecting, isReconnecting, connector } = useAccount();
  const chainId = useChainId();
  const { connectAsync, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { signMessageAsync } = useSignMessage();

  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Reconcile server-side SIWE session with currently connected wallet
  useEffect(() => {
    if (!mounted) return;
    if (!isConnected || !address) {
      setIsAuthenticated(false);
      setIsAdmin(false);
      setIsCheckingAuth(false);
      return;
    }

    let cancelled = false;
    setIsCheckingAuth(true);

    fetchAuthSession()
      .then(async (session) => {
        if (cancelled) return;
        if (
          session.authenticated &&
          session.walletAddress?.toLowerCase() === address.toLowerCase()
        ) {
          setIsAuthenticated(true);
          setIsAdmin(Boolean(session.isAdmin));
        } else {
          if (session.authenticated) {
            // Wallet switched to a different account — invalidate stale session
            await performSiweLogout();
          }
          if (!cancelled) {
            setIsAuthenticated(false);
            setIsAdmin(false);
          }
        }
      })
      .finally(() => {
        if (!cancelled) setIsCheckingAuth(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mounted, isConnected, address]);

  const signIn = useCallback(async (): Promise<boolean> => {
    if (!address) return false;
    setIsAuthenticating(true);
    try {
      const session = await performSiweSignIn(address, signMessageAsync);
      setIsAuthenticated(Boolean(session.authenticated));
      setIsAdmin(Boolean(session.isAdmin));
      return Boolean(session.authenticated);
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Authentication cancelled";
      toast({ title: "Sign-in failed", description: msg });
      setIsAuthenticated(false);
      setIsAdmin(false);
      return false;
    } finally {
      setIsAuthenticating(false);
    }
  }, [address, signMessageAsync]);

  const ensureAuthenticated = useCallback(async (): Promise<boolean> => {
    if (!address) return false;
    const current = await fetchAuthSession();
    if (
      current.authenticated &&
      current.walletAddress?.toLowerCase() === address.toLowerCase()
    ) {
      setIsAuthenticated(true);
      setIsAdmin(Boolean(current.isAdmin));
      return true;
    }
    return await signIn();
  }, [address, signIn]);

  const connectWallet = useCallback(async () => {
    const metaMaskConnector = connectors.find((c) => c.id === "injected") ?? connectors[0];

    if (!metaMaskConnector) {
      toast({ title: "MetaMask not found", description: "No MetaMask connector is configured." });
      return;
    }

    try {
      await connectAsync({ connector: metaMaskConnector });
      toast({ title: "Wallet connected", description: "MetaMask connected successfully." });
    } catch (error) {
      const { message } = classifyWalletError(error);
      toast({ title: "Connection failed", description: message });
    }
  }, [connectAsync, connectors]);

  const disconnectWallet = useCallback(() => {
    performSiweLogout();
    setIsAuthenticated(false);
    setIsAdmin(false);
    disconnect();
    toast({ title: "Wallet disconnected" });
  }, [disconnect]);

  const value = useMemo<WalletContextValue>(
    () => ({
      walletAddress: mounted ? address : undefined,
      chainId: mounted ? chainId : undefined,
      networkName: mounted && isConnected ? getNetworkLabel(chainId) : undefined,
      isConnected: mounted ? isConnected : false,
      isConnecting: mounted ? isConnecting || isPending : false,
      isReconnecting: mounted ? isReconnecting : false,
      isWrongNetwork: mounted && isConnected ? !isSupportedChain(chainId) : false,
      connectorName: mounted ? connector?.name : undefined,
      connectWallet,
      disconnectWallet,
      isAuthenticated,
      isAuthenticating,
      isCheckingAuth,
      isAdmin,
      signIn,
      ensureAuthenticated,
    }),
    [
      mounted,
      address,
      chainId,
      isConnected,
      isConnecting,
      isPending,
      isReconnecting,
      connector,
      connectWallet,
      disconnectWallet,
      isAuthenticated,
      isAuthenticating,
      isCheckingAuth,
      isAdmin,
      signIn,
      ensureAuthenticated,
    ]
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWalletContext() {
  const ctx = useContext(WalletContext);
  if (!ctx) {
    throw new Error("useWalletContext must be used within a WalletProvider");
  }
  return ctx;
}
