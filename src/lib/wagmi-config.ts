import { WagmiAdapter } from "@reown/appkit-adapter-wagmi";
import {
  arbitrum,
  avalanche,
  base,
  bsc,
  linea,
  mainnet,
  optimism,
  polygon,
} from "@reown/appkit/networks";
import { http } from "wagmi";

export const WALLETCONNECT_PROJECT_ID =
  process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim() ||
  "b56e18d47c72ab683b10814fe9495694";

export const appKitNetworks = [
  base,
  arbitrum,
  bsc,
  polygon,
  optimism,
  avalanche,
  linea,
  mainnet,
] as const;

export const paymentRpcByChainId: Record<number, string> = {
  [base.id]: "https://mainnet.base.org",
  [arbitrum.id]: "https://arb1.arbitrum.io/rpc",
  [bsc.id]: "https://bsc-dataseed.bnbchain.org",
  [polygon.id]: "https://polygon-rpc.com",
  [optimism.id]: "https://mainnet.optimism.io",
  [avalanche.id]: "https://api.avax.network/ext/bc/C/rpc",
  [linea.id]: "https://rpc.linea.build",
  [mainnet.id]: "https://ethereum-rpc.publicnode.com",
};

export const appKitCustomRpcUrls = Object.fromEntries(
  Object.entries(paymentRpcByChainId).map(([chainId, url]) => [
    `eip155:${chainId}`,
    [{ url }],
  ])
);

export const wagmiAdapter = new WagmiAdapter({
  networks: [...appKitNetworks],
  projectId: WALLETCONNECT_PROJECT_ID,
  ssr: true,
  transports: Object.fromEntries(
    Object.entries(paymentRpcByChainId).map(([chainId, url]) => [
      Number(chainId),
      http(url),
    ])
  ),
});

export const wagmiConfig = wagmiAdapter.wagmiConfig;
