import { createConfig, http, fallback } from "wagmi";
import { injected } from "wagmi/connectors";
import { targetChain, TARGET_CHAIN_ID } from "./chains";

const customRpc = process.env.NEXT_PUBLIC_RPC_URL;

const amoyTransports = [
  ...(customRpc ? [http(customRpc, { retryCount: 2, timeout: 15000 })] : []),
  http("https://polygon-amoy-bor-rpc.publicnode.com", { retryCount: 2, timeout: 15000 }),
  http("https://polygon-amoy.drpc.org", { retryCount: 2, timeout: 15000 }),
  http("https://rpc.ankr.com/polygon_amoy", { retryCount: 2, timeout: 15000 }),
];

const localTransports = [
  http(customRpc || "http://127.0.0.1:8545", { retryCount: 1, timeout: 10000 }),
];

export const wagmiConfig = createConfig({
  chains: [targetChain],
  connectors: [
    injected({
      target: "metaMask",
    }),
  ],
  transports: {
    [TARGET_CHAIN_ID]: fallback(
      TARGET_CHAIN_ID === 31337 ? localTransports : amoyTransports,
      { rank: false, retryCount: 2 }
    ),
  },
  multiInjectedProviderDiscovery: true,
});

declare module "wagmi" {
  interface Register {
    config: typeof wagmiConfig;
  }
}
