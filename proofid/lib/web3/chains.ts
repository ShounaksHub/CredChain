import { polygonAmoy, hardhat } from "viem/chains";
import type { Chain } from "viem";

const envChainId = Number(process.env.NEXT_PUBLIC_CHAIN_ID || "80002");

export const targetChain: Chain =
  envChainId === 31337
    ? {
        ...hardhat,
        rpcUrls: {
          default: {
            http: [process.env.NEXT_PUBLIC_RPC_URL || "http://127.0.0.1:8545"],
          },
        },
      }
    : polygonAmoy;

export const SUPPORTED_CHAINS = [targetChain] as const;

export const TARGET_CHAIN_ID = targetChain.id;

export const TARGET_NETWORK_NAME = targetChain.name;
