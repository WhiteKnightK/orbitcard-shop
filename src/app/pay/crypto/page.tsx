"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Wallet,
} from "lucide-react";

interface CryptoTokenItem {
  symbol: "USDT" | "USDC" | string;
  address: string;
  decimals: number;
}

interface CryptoNetworkItem {
  chain_id: number;
  id: string;
  name: string;
  native_symbol: string;
  required_confirmations: number;
  explorer_tx_url: string;
  tokens: CryptoTokenItem[];
}

interface CryptoCheckoutPayload {
  orderNo: string;
  mode: string;
  depositAddress: string;
  baseAmountUsd: string;
  payAmountUsd: string;
  status: string;
  confirmations: number;
  requiredConfirmations: number;
  detectedChainId?: number;
  detectedNetwork?: string;
  detectedToken?: string;
  txHash?: string;
  explorerUrl?: string;
  expiresAt: number;
  networks: CryptoNetworkItem[];
  order?: {
    orderNo: string;
    planName: string;
    paymentRegion: string;
    amountCny: number;
    status: string;
  };
  error?: string;
}

interface EIP1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (
    event: string,
    listener: (...args: unknown[]) => void
  ) => void;
  isMetaMask?: boolean;
  isOkxWallet?: boolean;
  isOKExWallet?: boolean;
  isRabby?: boolean;
  isCoinbaseWallet?: boolean;
  isTrust?: boolean;
  isBitKeep?: boolean;
}

interface EIP6963ProviderDetail {
  info: {
    uuid: string;
    name: string;
    icon: string;
    rdns: string;
  };
  provider: EIP1193Provider;
}

const CHAIN_RPC_PARAMS: Record<
  number,
  {
    chainName: string;
    rpcUrls: string[];
    blockExplorerUrls: string[];
    nativeCurrency: { name: string; symbol: string; decimals: number };
  }
> = {
  8453: {
    chainName: "Base",
    rpcUrls: ["https://mainnet.base.org"],
    blockExplorerUrls: ["https://basescan.org"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
  42161: {
    chainName: "Arbitrum One",
    rpcUrls: ["https://arb1.arbitrum.io/rpc"],
    blockExplorerUrls: ["https://arbiscan.io"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
  56: {
    chainName: "BNB Smart Chain",
    rpcUrls: ["https://bsc-dataseed.binance.org"],
    blockExplorerUrls: ["https://bscscan.com"],
    nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 },
  },
  137: {
    chainName: "Polygon Mainnet",
    rpcUrls: ["https://polygon-rpc.com"],
    blockExplorerUrls: ["https://polygonscan.com"],
    nativeCurrency: { name: "POL", symbol: "POL", decimals: 18 },
  },
  10: {
    chainName: "OP Mainnet",
    rpcUrls: ["https://mainnet.optimism.io"],
    blockExplorerUrls: ["https://optimistic.etherscan.io"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
  1: {
    chainName: "Ethereum Mainnet",
    rpcUrls: ["https://ethereum-rpc.publicnode.com"],
    blockExplorerUrls: ["https://etherscan.io"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
  43114: {
    chainName: "Avalanche C-Chain",
    rpcUrls: ["https://api.avax.network/ext/bc/C/rpc"],
    blockExplorerUrls: ["https://snowtrace.io"],
    nativeCurrency: { name: "Avalanche", symbol: "AVAX", decimals: 18 },
  },
  59144: {
    chainName: "Linea",
    rpcUrls: ["https://rpc.linea.build"],
    blockExplorerUrls: ["https://lineascan.build"],
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  },
};

const NETWORK_ICONS: Record<string, string> = {
  ethereum: "/brand/payout/ethereum.svg",
  base: "/brand/payout/base.svg",
  arbitrum: "/brand/payout/arbitrum.svg",
  bsc: "/brand/wallets/binance.svg",
  optimism: "/brand/payout/optimism.svg",
  polygon: "/brand/payout/polygon.svg",
  avalanche: "/brand/payout/avalanche.svg",
  linea: "/brand/payout/linea.svg",
};

const PENDING_TX_STORAGE_KEY = "orbitcard.crypto_pending_tx_v1";

// 【功能】根据网络标识返回官方矢量图标路径
function getNetworkIcon(id: string): string {
  return NETWORK_ICONS[id.toLowerCase()] ?? "/brand/payout/ethereum.svg";
}

// 【功能】根据代币符号返回官方矢量图标路径
function getTokenIcon(symbol: string): string {
  return symbol.toUpperCase().startsWith("USDC")
    ? "/brand/payout/usdc.svg"
    : "/brand/payout/usdt.svg";
}

// 【功能】缩短十六进制地址或交易哈希用于界面展示
function shortHex(hex: string): string {
  const s = hex.trim();
  if (s.length <= 14) return s;
  return `${s.slice(0, 6)}…${s.slice(-4)}`;
}

// 【功能】将十进制美元金额精确编码为指定精度的 BigInt 最小单位（零浮点误差）
function parseDecimalToAtomic(amountStr: string, decimals: number): bigint {
  const clean = amountStr.trim();
  const [intPart = "0", fracPart = ""] = clean.split(".");
  const paddedFrac = (fracPart + "0".repeat(decimals)).slice(0, decimals);
  return BigInt(intPart || "0") * BigInt(10) ** BigInt(decimals) + BigInt(paddedFrac || "0");
}

// 【功能】将链上 BigInt 余额格式化为两位小数可读字符串
function formatAtomicBalance(rawHex: string, decimals: number): string {
  try {
    if (!rawHex || rawHex === "0x" || rawHex === "0x0") return "0.00";
    const val = BigInt(rawHex);
    const base = BigInt(10) ** BigInt(decimals);
    const whole = val / base;
    const rem = ((val % base) * BigInt(100)) / base;
    return `${whole.toString()}.${rem.toString().padStart(2, "0")}`;
  } catch {
    return "0.00";
  }
}

// 【功能】编码标准 ERC-20 transfer(address,uint256) 交易数据（免 approve 零授权风险）
function encodeErc20TransferData(toAddress: string, atomicAmount: bigint): string {
  const cleanTo = toAddress.trim().replace(/^0x/i, "").toLowerCase().padStart(64, "0");
  const cleanAmt = atomicAmount.toString(16).padStart(64, "0");
  return `0xa9059cbb${cleanTo}${cleanAmt}`;
}

// 【功能】编码标准 ERC-20 balanceOf(address) 只读查询调用数据
function encodeErc20BalanceOfData(ownerAddress: string): string {
  const cleanOwner = ownerAddress.trim().replace(/^0x/i, "").toLowerCase().padStart(64, "0");
  return `0x70a08231${cleanOwner}`;
}

// 【功能】渲染三钱包叠层徽标（MetaMask + OKX + Binance）
function WalletProviderStack() {
  return (
    <span className="flex shrink-0 items-center">
      <span className="relative z-30 flex size-[26px] items-center justify-center overflow-hidden rounded-full bg-[#fffaf5] ring-2 ring-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/wallets/metamask-fox.svg" width={17} height={16} alt="" />
      </span>
      <span className="relative z-20 -ml-2.5 flex size-[26px] overflow-hidden rounded-full ring-2 ring-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/wallets/okx.svg" width={26} height={26} alt="" />
      </span>
      <span className="relative z-10 -ml-2.5 flex size-[26px] overflow-hidden rounded-full ring-2 ring-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/wallets/binance.svg" width={26} height={26} alt="" />
      </span>
    </span>
  );
}

// 【功能】左右分栏 Web3 钱包直连收银台核心视图（无二维码，选币选链唤起钱包直接转账）
function CryptoPayCheckoutContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const orderNo = (searchParams.get("orderNo") || "").trim();

  const [session, setSession] = useState<CryptoCheckoutPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [fatalError, setFatalError] = useState<string | null>(null);

  const [selectedToken, setSelectedToken] = useState<"USDC" | "USDT">("USDT");
  const [selectedChainId, setSelectedChainId] = useState<number | null>(null);

  const [providers, setProviders] = useState<EIP6963ProviderDetail[]>([]);
  const [pickerOpen, setPickerOpen] = useState<boolean>(false);
  const [activeProvider, setActiveProvider] = useState<EIP1193Provider | null>(null);
  const [activeWalletName, setActiveWalletName] = useState<string>("Web3 Wallet");
  const [walletAddress, setWalletAddress] = useState<string | null>(null);
  const [walletChainId, setWalletChainId] = useState<number | null>(null);
  const [tokenBalance, setTokenBalance] = useState<string | null>(null);

  const [phase, setPhase] = useState<
    "idle" | "connecting" | "switching" | "transferring" | "confirming" | "paid"
  >("idle");
  const [actionError, setActionError] = useState<string | null>(null);
  const submittedSavedTxRef = useRef<boolean>(false);

  const backHref = orderNo ? `/?paidOrderNo=${encodeURIComponent(orderNo)}` : "/";

  useEffect(() => {
    if (typeof window === "undefined") return;
    const discovered = new Map<string, EIP6963ProviderDetail>();

    const onAnnounce = (event: Event) => {
      const custom = event as CustomEvent<EIP6963ProviderDetail>;
      if (custom.detail?.info?.uuid && custom.detail?.provider) {
        discovered.set(custom.detail.info.uuid, custom.detail);
        setProviders(Array.from(discovered.values()));
      }
    };

    window.addEventListener("eip6963:announceProvider", onAnnounce);
    window.dispatchEvent(new Event("eip6963:requestProvider"));

    const win = window as unknown as {
      ethereum?: EIP1193Provider;
      okxwallet?: EIP1193Provider;
    };
    setTimeout(() => {
      if (discovered.size === 0) {
        if (win.okxwallet) {
          discovered.set("fallback-okx", {
            info: {
              uuid: "fallback-okx",
              name: "OKX Wallet",
              icon: "/brand/wallets/okx.svg",
              rdns: "com.okex.wallet",
            },
            provider: win.okxwallet,
          });
        }
        if (win.ethereum) {
          discovered.set("fallback-injected", {
            info: {
              uuid: "fallback-injected",
              name: win.ethereum.isOkxWallet
                ? "OKX Wallet"
                : win.ethereum.isRabby
                ? "Rabby Wallet"
                : win.ethereum.isMetaMask
                ? "MetaMask"
                : "浏览器内置钱包",
              icon: win.ethereum.isOkxWallet
                ? "/brand/wallets/okx.svg"
                : "/brand/wallets/metamask-fox.svg",
              rdns: "injected",
            },
            provider: win.ethereum,
          });
        }
        if (discovered.size > 0) {
          setProviders(Array.from(discovered.values()));
        }
      }
    }, 150);

    return () => {
      window.removeEventListener("eip6963:announceProvider", onAnnounce);
    };
  }, []);

  const fetchSession = useCallback(
    async (isInitial = false) => {
      if (!orderNo) {
        setFatalError("缺少订单号参数，请返回商城重新发起支付。");
        setLoading(false);
        return;
      }
      try {
        const res = await fetch(
          `/api/orders/${encodeURIComponent(orderNo)}/crypto`,
          {
            method: isInitial ? "POST" : "GET",
            headers: isInitial ? { "Content-Type": "application/json" } : undefined,
            body: isInitial ? JSON.stringify({}) : undefined,
            cache: "no-store",
          }
        );
        const data = (await res.json()) as CryptoCheckoutPayload;
        if (!res.ok || data.error) {
          if (isInitial) {
            setFatalError(data.error || "未能加载加密支付订单，请返回重试。");
          }
          return;
        }
        setSession(data);

        const orderPaid =
          data.status === "paid" ||
          (data.order && data.order.status !== "pending_payment");
        if (orderPaid) {
          setPhase("paid");
        } else if (data.status === "confirming" || data.txHash) {
          setPhase("confirming");
        }
      } catch {
        if (isInitial) {
          setFatalError("网络异常，未能连接支付网关。");
        }
      } finally {
        if (isInitial) setLoading(false);
      }
    },
    [orderNo]
  );

  useEffect(() => {
    void fetchSession(true);
    const timer = setInterval(() => {
      void fetchSession(false);
    }, 3_500);
    return () => clearInterval(timer);
  }, [fetchSession]);

  useEffect(() => {
    if (phase !== "paid" || !orderNo) return;
    try {
      const saved = JSON.parse(
        window.localStorage.getItem(PENDING_TX_STORAGE_KEY) || "{}"
      ) as Record<string, unknown>;
      if (saved[orderNo]) {
        delete saved[orderNo];
        window.localStorage.setItem(PENDING_TX_STORAGE_KEY, JSON.stringify(saved));
      }
    } catch {
    }
    const redirectTimer = setTimeout(() => {
      router.push(`/?paidOrderNo=${encodeURIComponent(orderNo)}`);
    }, 1_600);
    return () => clearTimeout(redirectTimer);
  }, [phase, orderNo, router]);

  useEffect(() => {
    if (!orderNo || submittedSavedTxRef.current || !session) return;
    if (session.status === "paid" || session.txHash) return;
    try {
      const saved = JSON.parse(
        window.localStorage.getItem(PENDING_TX_STORAGE_KEY) || "{}"
      ) as Record<string, { chainId?: number; txHash?: string }>;
      const item = saved[orderNo];
      if (item?.chainId && item?.txHash) {
        submittedSavedTxRef.current = true;
        setPhase("confirming");
        void fetch(`/api/orders/${encodeURIComponent(orderNo)}/crypto`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chainId: item.chainId, txHash: item.txHash }),
        }).then(() => fetchSession(false));
      }
    } catch {
    }
  }, [orderNo, session, fetchSession]);

  const networks = useMemo(() => session?.networks ?? [], [session?.networks]);

  const availableTokens = useMemo<Array<"USDT" | "USDC">>(() => {
    const set = new Set<"USDT" | "USDC">();
    for (const net of networks) {
      for (const t of net.tokens) {
        const up = t.symbol.toUpperCase();
        if (up === "USDT" || up === "USDC") set.add(up);
      }
    }
    return set.size > 0 ? Array.from(set) : ["USDT", "USDC"];
  }, [networks]);

  const tokenNetworks = useMemo(() => {
    const filtered = networks.filter((n) =>
      n.tokens.some((t) => t.symbol.toUpperCase() === selectedToken)
    );
    return [...filtered].sort((a, b) => {
      const order = [56, 8453, 42161, 137, 10, 1, 43114, 59144];
      return order.indexOf(a.chain_id) - order.indexOf(b.chain_id);
    });
  }, [networks, selectedToken]);

  const currentNetwork = useMemo(() => {
    return (
      tokenNetworks.find((n) => n.chain_id === selectedChainId) ??
      tokenNetworks[0] ??
      null
    );
  }, [tokenNetworks, selectedChainId]);

  const currentTokenSpec = useMemo(() => {
    if (!currentNetwork) return null;
    return (
      currentNetwork.tokens.find(
        (t) => t.symbol.toUpperCase() === selectedToken
      ) ?? null
    );
  }, [currentNetwork, selectedToken]);

  useEffect(() => {
    if (!activeProvider || !walletAddress || !currentNetwork || !currentTokenSpec) {
      setTokenBalance(null);
      return;
    }
    if (walletChainId !== currentNetwork.chain_id) {
      setTokenBalance(null);
      return;
    }
    let cancelled = false;
    activeProvider
      .request({
        method: "eth_call",
        params: [
          {
            to: currentTokenSpec.address,
            data: encodeErc20BalanceOfData(walletAddress),
          },
          "latest",
        ],
      })
      .then((raw) => {
        if (!cancelled && typeof raw === "string") {
          setTokenBalance(formatAtomicBalance(raw, currentTokenSpec.decimals));
        }
      })
      .catch(() => {
        if (!cancelled) setTokenBalance(null);
      });
    return () => {
      cancelled = true;
    };
  }, [activeProvider, walletAddress, walletChainId, currentNetwork, currentTokenSpec]);

  const connectWithProvider = async (
    prov: EIP1193Provider,
    walletName: string
  ) => {
    setActionError(null);
    setPickerOpen(false);
    setPhase("connecting");
    try {
      const accounts = (await prov.request({
        method: "eth_requestAccounts",
      })) as string[];
      if (!Array.isArray(accounts) || !accounts[0]) {
        throw new Error("未获取到钱包地址授权");
      }
      const chainHex = (await prov.request({
        method: "eth_chainId",
      })) as string;
      const cid = parseInt(chainHex, 16);

      setActiveProvider(prov);
      setActiveWalletName(walletName);
      setWalletAddress(accounts[0]);
      setWalletChainId(Number.isFinite(cid) ? cid : null);

      if (prov.on) {
        prov.on("accountsChanged", (next: unknown) => {
          const arr = next as string[];
          setWalletAddress(arr?.[0] || null);
        });
        prov.on("chainChanged", (nextHex: unknown) => {
          if (typeof nextHex === "string") {
            setWalletChainId(parseInt(nextHex, 16));
          }
        });
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "钱包连接已取消或失败";
      if (!/user rejected|cancelled|4001/i.test(msg)) {
        setActionError(msg);
      } else {
        setActionError("已取消连接钱包。");
      }
    } finally {
      setPhase((prev) => (prev === "connecting" ? "idle" : prev));
    }
  };

  const handleConnectClick = () => {
    setActionError(null);
    if (providers.length === 1) {
      void connectWithProvider(
        providers[0].provider,
        providers[0].info.name
      );
      return;
    }
    setPickerOpen(true);
  };

  const ensureWalletChain = async (
    prov: EIP1193Provider,
    targetChainId: number
  ) => {
    const hexChainId = `0x${targetChainId.toString(16)}`;
    const curHex = (await prov.request({ method: "eth_chainId" })) as string;
    if (parseInt(curHex, 16) === targetChainId) {
      setWalletChainId(targetChainId);
      return;
    }
    setPhase("switching");
    try {
      await prov.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: hexChainId }],
      });
      setWalletChainId(targetChainId);
    } catch (switchErr: unknown) {
      const code = (switchErr as { code?: number })?.code;
      const meta = CHAIN_RPC_PARAMS[targetChainId];
      if ((code === 4902 || code === -32603) && meta) {
        await prov.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: hexChainId,
              chainName: meta.chainName,
              rpcUrls: meta.rpcUrls,
              blockExplorerUrls: meta.blockExplorerUrls,
              nativeCurrency: meta.nativeCurrency,
            },
          ],
        });
        setWalletChainId(targetChainId);
        return;
      }
      throw switchErr;
    }
  };

  const handlePayInWallet = async () => {
    if (!session || !currentNetwork || !currentTokenSpec) return;
    if (!activeProvider || !walletAddress) {
      handleConnectClick();
      return;
    }

    setActionError(null);
    try {
      await ensureWalletChain(activeProvider, currentNetwork.chain_id);

      setPhase("transferring");
      const atomicAmount = parseDecimalToAtomic(
        session.payAmountUsd,
        currentTokenSpec.decimals
      );
      const data = encodeErc20TransferData(
        session.depositAddress,
        atomicAmount
      );

      const txHash = (await activeProvider.request({
        method: "eth_sendTransaction",
        params: [
          {
            from: walletAddress,
            to: currentTokenSpec.address,
            value: "0x0",
            data,
          },
        ],
      })) as string;

      if (!txHash || !/^0x[0-9a-fA-F]{64}$/.test(txHash)) {
        throw new Error("钱包未返回有效交易哈希");
      }

      try {
        const saved = JSON.parse(
          window.localStorage.getItem(PENDING_TX_STORAGE_KEY) || "{}"
        ) as Record<string, unknown>;
        saved[orderNo] = {
          chainId: currentNetwork.chain_id,
          txHash,
        };
        window.localStorage.setItem(
          PENDING_TX_STORAGE_KEY,
          JSON.stringify(saved)
        );
      } catch {
      }

      setPhase("confirming");
      const verifyRes = await fetch(
        `/api/orders/${encodeURIComponent(orderNo)}/crypto`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chainId: currentNetwork.chain_id,
            txHash,
          }),
        }
      );
      const verifyData = (await verifyRes.json()) as CryptoCheckoutPayload;
      if (verifyRes.ok && !verifyData.error) {
        setSession(verifyData);
        if (
          verifyData.status === "paid" ||
          (verifyData.order && verifyData.order.status !== "pending_payment")
        ) {
          setPhase("paid");
        }
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "钱包交易未完成";
      if (/user rejected|cancelled|denied|4001/i.test(msg)) {
        setActionError("已在钱包中取消交易签名。");
      } else if (/insufficient funds|exceeds balance/i.test(msg)) {
        setActionError(
          `当前钱包在 ${currentNetwork.name} 网络上的 ${selectedToken} 或原生 ${currentNetwork.native_symbol} Gas 余额不足。`
        );
      } else {
        setActionError(msg);
      }
      setPhase("idle");
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-white">
        <Loader2 className="size-6 animate-spin text-zinc-400" />
      </div>
    );
  }

  if (fatalError || !session) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center gap-4 bg-white px-4 text-center">
        <CircleAlert className="size-10 text-zinc-400" />
        <p className="max-w-sm text-sm text-zinc-600">
          {fatalError || "未能加载加密支付订单"}
        </p>
        <Link
          href={backHref}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-zinc-900 px-4 text-xs font-medium text-white hover:bg-zinc-800"
        >
          <ArrowLeft className="size-3.5" />
          <span>返回订单页面</span>
        </Link>
      </div>
    );
  }

  const stageIndex =
    phase === "paid"
      ? 4
      : phase === "confirming"
      ? 2
      : phase === "transferring" || phase === "switching"
      ? 1
      : walletAddress
      ? 1
      : 0;

  const progressStages = [
    "连接钱包",
    "钱包确认转账",
    "链上区块确认",
    "支付完成激活",
  ];

  const currentUrl =
    typeof window !== "undefined" ? window.location.href : "";
  const dappNoProto = currentUrl.replace(/^https?:\/\//i, "");

  const networksCard = (
    <div className="space-y-4 rounded-xl bg-white/[0.04] p-4 ring-1 ring-white/[0.08] max-lg:bg-zinc-900 max-lg:text-zinc-100">
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
          <span className="flex items-center -space-x-1">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/payout/usdc.svg"
              width={16}
              height={16}
              alt=""
              className="size-4 rounded-full ring-1 ring-[#111]"
            />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/payout/usdt.svg"
              width={16}
              height={16}
              alt=""
              className="size-4 rounded-full ring-1 ring-[#111]"
            />
          </span>
          <span>USDC / USDT 官方主网合约</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {networks.map((item) => (
            <span
              key={item.id}
              className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.07] px-2.5 py-1 text-[11px] text-zinc-200 ring-1 ring-white/[0.06]"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={getNetworkIcon(item.id)}
                width={14}
                height={14}
                alt=""
                className="size-3.5 shrink-0 rounded-full object-contain"
              />
              <span>{item.name}</span>
            </span>
          ))}
        </div>
      </div>

      <div className="h-px bg-white/[0.07]" />

      <ul className="space-y-2.5 text-xs leading-5 text-zinc-400">
        <li className="flex items-start gap-2">
          <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-400" />
          <span>
            零代币额度授权（0 Approve）：钱包仅对官方稳定币合约发起标准单笔转账，不申请任何合约扣款权限，本站绝不接触私钥。
          </span>
        </li>
        <li className="flex items-start gap-2">
          <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-400" />
          <span>
            支持 OKX Wallet、MetaMask、Rabby、Binance Web3、Coinbase、Trust Wallet 等主流钱包自动切链一键确认。
          </span>
        </li>
        <li className="flex items-start gap-2">
          <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-400" />
          <span>
            链上区块确认达标后自动放行订单并跳回商城，提交目标账号 JSON 即可全自动完成订阅开通。
          </span>
        </li>
      </ul>
    </div>
  );

  return (
    <div className="min-h-svh bg-white lg:grid lg:grid-cols-2">
      <section className="flex flex-col bg-[#111] px-4 py-5 text-zinc-100 sm:px-6 sm:py-8 lg:items-end lg:px-16 lg:py-24">
        <div className="flex w-full max-w-md flex-1 flex-col max-lg:mx-auto">
          <Link
            href={backHref}
            className="inline-flex min-h-9 w-fit items-center gap-1.5 text-xs text-zinc-400 transition-colors hover:text-zinc-100"
          >
            <ArrowLeft className="size-4" />
            <span>返回订单页面</span>
          </Link>

          <div className="mt-3 flex items-center gap-3.5 sm:mt-6 sm:gap-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] ring-1 ring-white/10 lg:size-14">
              <ShieldCheck className="size-6 text-emerald-400 lg:size-7" />
            </span>
            <div className="min-w-0">
              <p className="min-w-0 break-words text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl lg:text-4xl">
                {session.payAmountUsd} USD
              </p>
              <p className="mt-0.5 text-xs text-zinc-400">
                {session.order?.planName
                  ? `${session.order.planName} (${session.order.paymentRegion})`
                  : "AI 订阅开通"}{" "}
                · {session.orderNo}
              </p>
            </div>
          </div>

          <div className="mt-6 hidden items-center gap-3 rounded-xl bg-white/[0.06] px-4 py-3.5 ring-1 ring-white/10 lg:mt-8 lg:flex">
            <span className="relative flex size-7 shrink-0">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/payout/usdc.svg"
                width={20}
                height={20}
                alt=""
                className="absolute top-0 left-0 size-5"
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/payout/usdt.svg"
                width={20}
                height={20}
                alt=""
                className="absolute right-0 bottom-0 size-5 rounded-full ring-2 ring-[#111]"
              />
            </span>
            <span className="flex-1 text-sm font-medium">
              Web3 钱包直连支付
            </span>
            <CheckCircle2 className="size-5 text-white" />
          </div>

          <div className="mt-6 hidden lg:block">{networksCard}</div>

          <p className="mt-auto hidden pt-10 text-xs leading-5 text-zinc-500 lg:block">
            直接在您自己的 Web3 钱包弹窗中核对金额并确认转账，本站不托管、不接触您的私钥。
          </p>
        </div>
      </section>

      <section className="flex px-4 py-6 sm:px-6 sm:py-10 lg:px-16 lg:py-24">
        <div className="mx-auto w-full max-w-md lg:mx-0">
          <p className="hidden text-xs font-medium text-zinc-500 lg:block">
            加密货币支付
          </p>
          <h1 className="mb-1 text-lg font-semibold tracking-tight text-zinc-900 lg:mt-6 lg:text-xl">
            选择代币与网络，在钱包中确认付款
          </h1>
          <p className="mb-5 text-xs text-zinc-500">
            无需扫码 · 无需授权代币扣款额度 · 链上官方合约直付
          </p>

          {phase === "paid" ? (
            <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 text-center">
              <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-emerald-600 text-white">
                <Check className="size-6" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-zinc-900">
                  链上支付已确认到账
                </h2>
                <p className="mt-1 text-xs text-zinc-600">
                  正在为您自动跳转回订单页，粘贴账号 JSON 即可立即完成开通…
                </p>
              </div>
              <Link
                href={backHref}
                className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-zinc-950 text-sm font-medium text-white hover:bg-zinc-800"
              >
                <span>立即返回填写凭证激活</span>
                <ArrowRight className="size-4" />
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-[11px] font-medium text-zinc-500">
                    代币
                  </label>
                  <div className="relative">
                    <div className="pointer-events-none absolute inset-y-0 left-3 flex items-center">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={getTokenIcon(selectedToken)}
                        width={18}
                        height={18}
                        alt=""
                        className="size-4.5 rounded-full"
                      />
                    </div>
                    <select
                      value={selectedToken}
                      disabled={phase === "transferring" || phase === "confirming"}
                      onChange={(e) => {
                        const val = e.target.value as "USDT" | "USDC";
                        setSelectedToken(val);
                        setSelectedChainId(null);
                      }}
                      className="h-11 w-full appearance-none rounded-xl border border-zinc-200 bg-white pr-9 pl-9 text-sm font-medium text-zinc-900 shadow-2xs outline-none transition focus:border-zinc-900 disabled:opacity-60"
                    >
                      {availableTokens.map((sym) => (
                        <option key={sym} value={sym}>
                          {sym} ({sym === "USDC" ? "USD Coin" : "Tether USD"})
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-zinc-400" />
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-[11px] font-medium text-zinc-500">
                    网络
                  </label>
                  <div className="relative">
                    {currentNetwork && (
                      <div className="pointer-events-none absolute inset-y-0 left-3 flex items-center">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={getNetworkIcon(currentNetwork.id)}
                          width={18}
                          height={18}
                          alt=""
                          className="size-4.5 rounded-full object-contain"
                        />
                      </div>
                    )}
                    <select
                      value={currentNetwork?.chain_id ?? ""}
                      disabled={
                        phase === "transferring" ||
                        phase === "confirming" ||
                        tokenNetworks.length === 0
                      }
                      onChange={(e) => setSelectedChainId(Number(e.target.value))}
                      className="h-11 w-full appearance-none rounded-xl border border-zinc-200 bg-white pr-9 pl-9 text-sm font-medium text-zinc-900 shadow-2xs outline-none transition focus:border-zinc-900 disabled:opacity-60"
                    >
                      {tokenNetworks.map((net) => (
                        <option key={net.chain_id} value={net.chain_id}>
                          {net.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-zinc-400" />
                  </div>
                </div>
              </div>

              <dl className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 text-sm">
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <dt className="text-zinc-500">支付金额</dt>
                  <dd className="font-mono font-semibold tabular-nums text-zinc-950">
                    {session.payAmountUsd} {selectedToken}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <dt className="text-zinc-500">主网网络</dt>
                  <dd className="flex items-center gap-1.5 font-medium text-zinc-900">
                    {currentNetwork && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={getNetworkIcon(currentNetwork.id)}
                        width={15}
                        height={15}
                        alt=""
                        className="size-3.5 rounded-full object-contain"
                      />
                    )}
                    <span>{currentNetwork?.name ?? "—"}</span>
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <dt className="text-zinc-500">官方代币合约</dt>
                  <dd className="font-mono text-xs text-zinc-600">
                    {currentTokenSpec ? shortHex(currentTokenSpec.address) : "—"}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <dt className="text-zinc-500">网络费用 (Gas)</dt>
                  <dd className="text-xs text-zinc-700">
                    由钱包支付 · 免额度授权
                  </dd>
                </div>
                {walletAddress && tokenBalance !== null && (
                  <div className="flex items-center justify-between gap-3 bg-zinc-50/70 px-4 py-2.5">
                    <dt className="text-xs text-zinc-500">当前钱包可用余额</dt>
                    <dd className="font-mono text-xs font-semibold text-zinc-900">
                      {tokenBalance} {selectedToken}
                    </dd>
                  </div>
                )}
              </dl>

              {walletAddress && (
                <div className="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-700">
                      <Wallet className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] text-zinc-500">
                        当前付款钱包 · {activeWalletName}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-sm font-medium text-zinc-950">
                        {shortHex(walletAddress)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={phase === "transferring" || phase === "confirming"}
                    onClick={() => setPickerOpen(true)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 disabled:opacity-50"
                  >
                    <ArrowRightLeft className="size-3.5" />
                    <span>更换</span>
                  </button>
                </div>
              )}

              {!walletAddress ? (
                <button
                  type="button"
                  disabled={phase === "connecting"}
                  onClick={handleConnectClick}
                  className="flex h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-zinc-950 px-4 text-[15px] font-medium text-white shadow-xs transition hover:bg-zinc-800 disabled:opacity-70"
                >
                  {phase === "connecting" ? (
                    <Loader2 className="size-4.5 animate-spin" />
                  ) : (
                    <WalletProviderStack />
                  )}
                  <span>
                    {phase === "connecting" ? "正在连接钱包…" : "连接钱包继续支付"}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={
                    phase === "switching" ||
                    phase === "transferring" ||
                    phase === "confirming" ||
                    !currentNetwork ||
                    !currentTokenSpec
                  }
                  onClick={() => void handlePayInWallet()}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 px-4 text-[15px] font-medium text-white shadow-xs transition hover:bg-zinc-800 disabled:bg-zinc-300 disabled:text-white"
                >
                  {phase === "switching" ||
                  phase === "transferring" ||
                  phase === "confirming" ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Wallet className="size-4" />
                  )}
                  <span>
                    {phase === "switching"
                      ? `正在切换到 ${currentNetwork?.name}…`
                      : phase === "transferring"
                      ? "请在钱包弹窗中确认转账…"
                      : phase === "confirming"
                      ? `链上区块确认中 (${session.confirmations}/${session.requiredConfirmations || currentNetwork?.required_confirmations || 6})…`
                      : walletChainId !== currentNetwork?.chain_id
                      ? `切换到 ${currentNetwork?.name} 并支付 ${session.payAmountUsd} ${selectedToken}`
                      : `在钱包中确认支付 ${session.payAmountUsd} ${selectedToken}`}
                  </span>
                </button>
              )}

              <div className="space-y-3 pt-1">
                <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-1.5">
                  {progressStages.map((label, idx) => {
                    const done = idx < stageIndex;
                    const current = idx === stageIndex;
                    return (
                      <li
                        key={label}
                        className={`border-t-2 pt-2 text-[11px] leading-4 ${
                          done
                            ? "border-emerald-500 font-medium text-emerald-700"
                            : current
                            ? "border-zinc-900 font-medium text-zinc-900"
                            : "border-zinc-200 text-zinc-400"
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {done && <Check className="size-3 shrink-0" />}
                          <span>{label}</span>
                        </span>
                      </li>
                    );
                  })}
                </ol>

                {session.txHash && (
                  <div className="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs">
                    <span className="text-zinc-500">链上交易哈希</span>
                    {session.explorerUrl ? (
                      <a
                        href={session.explorerUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-mono font-medium text-zinc-900 hover:underline"
                      >
                        <span>{shortHex(session.txHash)}</span>
                        <ExternalLink className="size-3" />
                      </a>
                    ) : (
                      <span className="font-mono text-zinc-800">
                        {shortHex(session.txHash)}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {actionError && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs leading-5 text-red-700">
                  <CircleAlert className="mt-0.5 size-4 shrink-0" />
                  <span>{actionError}</span>
                </div>
              )}

              <div className="mt-2 lg:hidden">{networksCard}</div>
            </div>
          )}
        </div>
      </section>

      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          onClick={() => setPickerOpen(false)}
        >
          <div
            className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-zinc-950">
                选择付款钱包
              </h3>
              <button
                type="button"
                onClick={() => setPickerOpen(false)}
                className="rounded-lg px-2 py-1 text-xs text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
              >
                关闭
              </button>
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              选择浏览器已安装的 Web3 钱包或唤起手机钱包 App
            </p>

            <div className="mt-4 space-y-2">
              {providers.length > 0 ? (
                providers.map((item) => (
                  <button
                    key={item.info.uuid}
                    type="button"
                    onClick={() =>
                      void connectWithProvider(item.provider, item.info.name)
                    }
                    className="flex w-full items-center justify-between rounded-xl border border-zinc-200 px-3.5 py-3 text-left text-sm font-medium text-zinc-900 transition hover:border-zinc-900 hover:bg-zinc-50"
                  >
                    <div className="flex items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={item.info.icon}
                        width={24}
                        height={24}
                        alt=""
                        className="size-6 rounded-md object-contain"
                      />
                      <span>{item.info.name}</span>
                    </div>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                      已检测到
                    </span>
                  </button>
                ))
              ) : (
                <div className="space-y-2.5">
                  <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs leading-5 text-zinc-600">
                    当前浏览器未检测到钱包插件。若在电脑端请安装 OKX Wallet 或 MetaMask 插件；若在手机端可点击下方一键唤起钱包内置浏览器支付：
                  </div>
                  {currentUrl && (
                    <>
                      <a
                        href={`okx://wallet/dapp/url?dappUrl=${encodeURIComponent(
                          currentUrl
                        )}`}
                        className="flex w-full items-center justify-between rounded-xl border border-zinc-200 px-3.5 py-3 text-sm font-medium text-zinc-900 hover:bg-zinc-50"
                      >
                        <div className="flex items-center gap-2.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src="/brand/wallets/okx.svg"
                            width={22}
                            height={22}
                            alt=""
                            className="size-5.5 rounded-full"
                          />
                          <span>在欧易 OKX 钱包中打开支付</span>
                        </div>
                        <ArrowRight className="size-4 text-zinc-400" />
                      </a>
                      <a
                        href={`https://metamask.app.link/dapp/${dappNoProto}`}
                        className="flex w-full items-center justify-between rounded-xl border border-zinc-200 px-3.5 py-3 text-sm font-medium text-zinc-900 hover:bg-zinc-50"
                      >
                        <div className="flex items-center gap-2.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src="/brand/wallets/metamask-fox.svg"
                            width={22}
                            height={22}
                            alt=""
                            className="size-5.5"
                          />
                          <span>在 MetaMask 手机钱包中打开支付</span>
                        </div>
                        <ArrowRight className="size-4 text-zinc-400" />
                      </a>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// 【功能】独立加密货币收银台路由入口（Suspense 包裹适配 Next.js 预渲染）
export default function CryptoPayPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center bg-white">
          <Loader2 className="size-6 animate-spin text-zinc-400" />
        </div>
      }
    >
      <CryptoPayCheckoutContent />
    </Suspense>
  );
}
