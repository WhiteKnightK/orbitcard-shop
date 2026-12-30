"use client";

import { useEffect, useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createAppKit } from "@reown/appkit/react";
import { Loader2 } from "lucide-react";
import { WagmiProvider } from "wagmi";
import {
  WALLETCONNECT_PROJECT_ID,
  appKitCustomRpcUrls,
  appKitNetworks,
  wagmiAdapter,
  wagmiConfig,
} from "@/lib/wagmi-config";

// 【功能】识别用户主动取消 WalletConnect 签名时的预期日志对象，避免污染控制台报错
function isExpectedWalletRejectionLog(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const log = value as { level?: unknown; msg?: unknown };
  return log.level === 50 && log.msg === "The user has rejected the request.";
}

// 【功能】挂载控制台预期拒签日志降级守卫
function installWalletConsoleGuard(): void {
  const currentConsoleError = console.error as typeof console.error & {
    __cryptoWalletConsoleGuard?: boolean;
  };
  if (currentConsoleError.__cryptoWalletConsoleGuard) return;

  const guardedConsoleError = ((...args: unknown[]) => {
    if (args.some(isExpectedWalletRejectionLog)) {
      console.info("[WalletConnect] Wallet request cancelled by user.");
      return;
    }
    currentConsoleError(...args);
  }) as typeof console.error & { __cryptoWalletConsoleGuard?: boolean };

  guardedConsoleError.__cryptoWalletConsoleGuard = true;
  console.error = guardedConsoleError;
}

const globalAppKit = globalThis as unknown as {
  __orbitAppKitInitialized?: boolean;
};

// 【功能】仅在浏览器客户端单次初始化 Reown AppKit 多钱包弹窗实例
function ensureBrowserAppKitInitialized(): void {
  if (typeof window === "undefined" || globalAppKit.__orbitAppKitInitialized) {
    return;
  }
  installWalletConsoleGuard();
  const origin = window.location.origin;
  createAppKit({
    adapters: [wagmiAdapter],
    networks: [...appKitNetworks],
    customRpcUrls: appKitCustomRpcUrls,
    projectId: WALLETCONNECT_PROJECT_ID,
    enableReconnect: false,
    metadata: {
      name: "Crypto Checkout",
      description: "Multi-chain USDC & USDT Wallet Connection",
      url: origin,
      icons: [`${origin}/favicon.ico`],
    },
    featuredWalletIds: [
      "c57ca95b47569778a828d19178114f4db188b89b763c899ba0be274e97267d96",
      "971e689d0a5be527bac79629b4ee9b925e82208e5168b733496a09c0faed0709",
      "8a0ee50d1f22f6651afcae7eb4253e52a3310b90af5daef78a8c4929a9bb99d4",
      "18388be9ac2d02726dbac9777c96efaac06d744b2f6d580fccdd4127a6d01fd1",
      "4622a2b2d6af1c9844944291e5e7351a6aa24cd7b23099efac1b2fd875da31a0",
    ],
    allWallets: "SHOW",
    enableWalletConnect: true,
    experimental_preferUniversalLinks: true,
    features: {
      analytics: false,
      email: false,
      socials: false,
      swaps: false,
      onramp: false,
    },
    themeMode: "light",
    themeVariables: {
      "--w3m-accent": "#111111",
      "--w3m-border-radius-master": "2px",
    },
  });
  globalAppKit.__orbitAppKitInitialized = true;
}

if (typeof window !== "undefined") {
  ensureBrowserAppKitInitialized();
}

// 【功能】为加密收银台提供 Wagmi + Reown AppKit 多钱包连接上下文（支持 MetaMask / OKX / Binance / Rabby / WalletConnect）
export function CryptoWalletProvider({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, throwOnError: false },
          mutations: { throwOnError: false },
        },
      })
  );

  useEffect(() => {
    ensureBrowserAppKitInitialized();
    setMounted(true);
  }, []);

  return (
    <WagmiProvider config={wagmiConfig} reconnectOnMount={false}>
      <QueryClientProvider client={queryClient}>
        {mounted ? (
          children
        ) : (
          <div className="flex min-h-svh items-center justify-center bg-white">
            <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
          </div>
        )}
      </QueryClientProvider>
    </WagmiProvider>
  );
}
