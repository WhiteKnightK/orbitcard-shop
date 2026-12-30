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
  useAppKit,
  useAppKitState,
  useDisconnect as useAppKitDisconnect,
} from "@reown/appkit/react";
import { QRCodeSVG } from "qrcode.react";
import { erc20Abi, formatUnits, getAddress, parseUnits } from "viem";
import { useAccount, useSwitchChain, useWriteContract } from "wagmi";
import { getPublicClient } from "wagmi/actions";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { CryptoWalletProvider } from "@/components/CryptoWalletProvider";
import { wagmiConfig } from "@/lib/wagmi-config";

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
  min_sweep_usd?: string;
  explorer_tx_url: string;
  tokens: CryptoTokenItem[];
}

interface CryptoDepositItem {
  id: number;
  chain_id: number;
  network: string;
  token_symbol: string;
  token_address: string;
  token_decimals: number;
  from_address: string;
  tx_hash: string;
  log_index: number;
  block_number: number;
  confirmations: number;
  required_confirmations: number;
  amount_usd: string;
  status: string;
  risk_status: string;
  risk_reason?: string;
  explorer_url?: string;
  created_at: number;
}

interface CryptoSettlementPayload {
  outcome: string;
  enough: boolean;
  just_paid: boolean;
  base_amount_usd: string;
  detected_total_usd: string;
  confirmed_total_usd: string;
  unconfirmed_total_usd: string;
  shortfall_usd: string;
  overpaid_usd: string;
  confirmed_count: number;
  confirming_count: number;
  risk_blocked_count: number;
}

interface CryptoCheckoutPayload {
  orderNo: string;
  mode: string;
  depositAddress: string;
  baseAmountUsd: string;
  payAmountUsd: string;
  paidAmountUsd?: string;
  detectedTotalUsd?: string;
  confirmedTotalUsd?: string;
  unconfirmedTotalUsd?: string;
  shortfallUsd?: string;
  overpaidUsd?: string;
  depositCount?: number;
  deposits?: CryptoDepositItem[];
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
  settlement?: CryptoSettlementPayload;
  order?: {
    orderNo: string;
    planName: string;
    paymentRegion: string;
    amountCny: number;
    status: string;
    cryptoPaidUsd?: string;
    cryptoOverpaidUsd?: string;
  };
  error?: string;
}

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

const PENDING_TX_STORAGE_KEY = "orbitcard.crypto_pending_txs_v2";

// 【功能】根据网络标识返回官方矢量图标路径
function getNetworkIcon(id: string): string {
  return NETWORK_ICONS[(id || "").toLowerCase()] ?? "/brand/payout/ethereum.svg";
}

// 【功能】根据代币符号返回官方矢量图标路径
function getTokenIcon(symbol: string): string {
  return (symbol || "").toUpperCase().startsWith("USDC")
    ? "/brand/payout/usdc.svg"
    : "/brand/payout/usdt.svg";
}

// 【功能】缩短十六进制地址或交易哈希用于界面展示
function shortHex(hex: string): string {
  const s = (hex || "").trim();
  if (s.length <= 14) return s;
  return `${s.slice(0, 6)}…${s.slice(-4)}`;
}

// 【功能】渲染多钱包叠层徽标（MetaMask + OKX + Binance）
function WalletProviderStack() {
  return (
    <span className="flex shrink-0 items-center">
      <span className="relative z-30 flex size-[26px] items-center justify-center overflow-hidden rounded-full bg-[#fffaf5] ring-2 ring-white transition-transform duration-300 group-hover/wallet:-translate-x-0.5">
        <img src="/brand/wallets/metamask-fox.svg" width={17} height={16} alt="" />
      </span>
      <span className="relative z-20 -ml-2.5 flex size-[26px] overflow-hidden rounded-full ring-2 ring-white transition-transform duration-300 group-hover/wallet:-translate-y-0.5">
        <img src="/brand/wallets/okx.svg" width={26} height={26} alt="" />
      </span>
      <span className="relative z-10 -ml-2.5 flex size-[26px] overflow-hidden rounded-full ring-2 ring-white transition-transform duration-300 group-hover/wallet:translate-x-0.5">
        <img src="/brand/wallets/binance.svg" width={26} height={26} alt="" />
      </span>
    </span>
  );
}

// 【功能】将钱包错误对象转换为清晰易读的用户提示
function formatWalletError(err: unknown): string {
  const raw =
    err && typeof err === "object" && "shortMessage" in err
      ? String((err as { shortMessage?: unknown }).shortMessage || "")
      : err instanceof Error
      ? err.message
      : String(err || "");
  const lower = raw.toLowerCase();
  if (
    lower.includes("user rejected") ||
    lower.includes("user denied") ||
    lower.includes("cancelled") ||
    lower.includes("canceled")
  ) {
    return "您已取消钱包签名请求";
  }
  if (lower.includes("insufficient funds") || lower.includes("exceeds balance")) {
    return "当前钱包代币余额或链上原生 Gas 手续费不足";
  }
  return raw || "钱包调用失败，请检查当前网络与余额后重试";
}

// 【功能】渲染集成 Reown AppKit 钱包连接器、8 链分笔累计扫描与结算差额/超付核对的收银台主面板
function CryptoPayCheckoutContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const orderNo = (searchParams.get("orderNo") || "").trim();

  const account = useAccount();
  const { open: openAppKit } = useAppKit();
  const { open: modalOpen } = useAppKitState();
  const { disconnect: disconnectAppKit } = useAppKitDisconnect();
  const { switchChainAsync, isPending: isSwitchingChain } = useSwitchChain();
  const { writeContractAsync, isPending: isWritingContract } = useWriteContract();

  const [session, setSession] = useState<CryptoCheckoutPayload | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [fatalError, setFatalError] = useState<string | null>(null);

  const [payTab, setPayTab] = useState<"wallet" | "address">("wallet");
  const [showQrCode, setShowQrCode] = useState<boolean>(false);
  const [copiedAddr, setCopiedAddr] = useState<boolean>(false);
  const [showChainBreakdown, setShowChainBreakdown] = useState<boolean>(false);

  const [selectedToken, setSelectedToken] = useState<"USDC" | "USDT">("USDT");
  const [selectedChainId, setSelectedChainId] = useState<number | null>(null);
  const [transferAmountInput, setTransferAmountInput] = useState<string>("");
  const [userEditedAmount, setUserEditedAmount] = useState<boolean>(false);
  const [tokenBalance, setTokenBalance] = useState<string | null>(null);

  const [walletBusy, setWalletBusy] = useState<boolean>(false);
  const [refreshingScan, setRefreshingScan] = useState<boolean>(false);
  const [confirmingSettle, setConfirmingSettle] = useState<boolean>(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [settleNotice, setSettleNotice] = useState<string | null>(null);

  const [shortfallDialog, setShortfallDialog] = useState<{
    confirmedUsd: string;
    baseUsd: string;
    shortfallUsd: string;
  } | null>(null);
  const [confirmingDialogOpen, setConfirmingDialogOpen] = useState<boolean>(false);

  const pollInFlightRef = useRef<boolean>(false);
  const lastAutoScanAtRef = useRef<number>(0);
  const replayedPendingRef = useRef<boolean>(false);

  const backHref = orderNo ? `/?paidOrderNo=${encodeURIComponent(orderNo)}` : "/";

  const submitTxToBackend = useCallback(
    async (chainId: number, txHash: string) => {
      if (!orderNo) return;
      try {
        const res = await fetch(
          `/api/orders/${encodeURIComponent(orderNo)}/crypto`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chainId, txHash }),
            cache: "no-store",
          }
        );
        const data = (await res.json()) as CryptoCheckoutPayload;
        if (res.ok && data && !data.error) {
          setSession((prev) => ({ ...(prev ?? data), ...data }));
          setUserEditedAmount(false);
        }
      } catch {
        return;
      }
    },
    [orderNo]
  );

  const loadSession = useCallback(
    async (
      method: "POST" | "GET",
      scanMode: "none" | "auto" | "force" = "none",
      silent = false
    ): Promise<CryptoCheckoutPayload | null> => {
      if (!orderNo) return null;
      if (silent && pollInFlightRef.current && scanMode !== "force") {
        return null;
      }
      pollInFlightRef.current = true;
      if (!silent) setLoading(true);
      if (scanMode === "force") setRefreshingScan(true);
      if (scanMode === "auto" || scanMode === "force") {
        lastAutoScanAtRef.current = Date.now();
      }
      try {
        const qs =
          method === "GET"
            ? scanMode === "force"
              ? "?scan=force"
              : scanMode === "auto"
              ? "?scan=1"
              : ""
            : "";
        const res = await fetch(
          `/api/orders/${encodeURIComponent(orderNo)}/crypto${qs}`,
          {
            method,
            headers:
              method === "POST"
                ? { "Content-Type": "application/json" }
                : undefined,
            body: method === "POST" ? "{}" : undefined,
            cache: "no-store",
          }
        );
        const data = (await res.json()) as CryptoCheckoutPayload;
        if (!res.ok) {
          throw new Error(data.error || "加载加密货币支付会话失败");
        }
        setSession(data);
        setFatalError(null);
        return data;
      } catch (err) {
        if (!silent) {
          setFatalError(
            err instanceof Error ? err.message : "加载加密支付会话失败"
          );
        }
        return null;
      } finally {
        pollInFlightRef.current = false;
        if (!silent) setLoading(false);
        if (scanMode === "force") setRefreshingScan(false);
      }
    },
    [orderNo]
  );

  useEffect(() => {
    if (!orderNo) {
      setFatalError("缺少订单号参数，请返回商品页重新发起订单");
      setLoading(false);
      return;
    }
    void (async () => {
      const initData = await loadSession("POST", "none", false);
      if (initData && initData.status !== "paid") {
        void loadSession("GET", "auto", true);
      }
    })();
  }, [orderNo, loadSession]);

  useEffect(() => {
    if (!session || !orderNo || replayedPendingRef.current) return;
    replayedPendingRef.current = true;
    try {
      const raw = window.localStorage.getItem(PENDING_TX_STORAGE_KEY);
      if (!raw) return;
      const map = JSON.parse(raw) as Record<
        string,
        Array<{ chainId: number; txHash: string }>
      >;
      const savedList = map[orderNo] || [];
      for (const item of savedList) {
        if (item?.chainId && item?.txHash) {
          void submitTxToBackend(item.chainId, item.txHash);
        }
      }
    } catch {
      return;
    }
  }, [session, orderNo, submitTxToBackend]);

  const isOrderSettledPaid = Boolean(
    session &&
      (session.status === "paid" ||
        (session.order && session.order.status !== "pending_payment"))
  );

  useEffect(() => {
    if (!orderNo || !session || isOrderSettledPaid) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      const shouldScan = now - lastAutoScanAtRef.current >= 9_000;
      void loadSession("GET", shouldScan ? "auto" : "none", true);
    }, 3_000);
    return () => window.clearInterval(timer);
  }, [orderNo, session, isOrderSettledPaid, loadSession]);

  const networks = useMemo(() => session?.networks ?? [], [session?.networks]);

  const availableNetworksForToken = useMemo(() => {
    const filtered = networks.filter((n) =>
      n.tokens.some((t) => t.symbol.toUpperCase() === selectedToken)
    );
    return filtered.sort((a, b) =>
      a.chain_id === 8453
        ? -1
        : b.chain_id === 8453
        ? 1
        : a.chain_id === 42161
        ? -1
        : b.chain_id === 42161
        ? 1
        : a.chain_id - b.chain_id
    );
  }, [networks, selectedToken]);

  useEffect(() => {
    if (availableNetworksForToken.length === 0) return;
    if (
      account.chainId &&
      availableNetworksForToken.some((n) => n.chain_id === account.chainId) &&
      selectedChainId === null
    ) {
      setSelectedChainId(account.chainId);
      return;
    }
    if (
      selectedChainId === null ||
      !availableNetworksForToken.some((n) => n.chain_id === selectedChainId)
    ) {
      const preferred =
        availableNetworksForToken.find((n) => n.chain_id === 8453) ??
        availableNetworksForToken[0];
      setSelectedChainId(preferred.chain_id);
    }
  }, [availableNetworksForToken, selectedChainId, account.chainId]);

  const activeNetwork = useMemo(
    () =>
      availableNetworksForToken.find((n) => n.chain_id === selectedChainId) ??
      availableNetworksForToken[0] ??
      null,
    [availableNetworksForToken, selectedChainId]
  );

  const activeTokenSpec = useMemo(
    () =>
      activeNetwork?.tokens.find(
        (t) => t.symbol.toUpperCase() === selectedToken
      ) ?? null,
    [activeNetwork, selectedToken]
  );

  const baseUsdNum = Number(session?.baseAmountUsd || "0");
  const confirmedUsdNum = Number(session?.confirmedTotalUsd || "0");
  const unconfirmedUsdNum = Number(session?.unconfirmedTotalUsd || "0");
  const detectedUsdNum = Number(session?.detectedTotalUsd || "0");
  const shortfallUsdNum = Math.max(0, Number(session?.shortfallUsd ?? baseUsdNum));
  const overpaidUsdNum = Math.max(
    0,
    Number(
      session?.overpaidUsd ||
        session?.order?.cryptoOverpaidUsd ||
        Math.max(0, confirmedUsdNum - baseUsdNum).toFixed(2)
    )
  );

  const recommendedPayUsd = useMemo(() => {
    if (!session) return "";
    if (session.mode === "single_wallet") {
      return session.payAmountUsd || session.baseAmountUsd;
    }
    const remaining = Math.max(0, baseUsdNum - detectedUsdNum);
    if (remaining > 0.01) {
      return remaining.toFixed(2);
    }
    if (shortfallUsdNum > 0.01) {
      return shortfallUsdNum.toFixed(2);
    }
    return baseUsdNum.toFixed(2);
  }, [session, baseUsdNum, detectedUsdNum, shortfallUsdNum]);

  useEffect(() => {
    if (!userEditedAmount && recommendedPayUsd) {
      setTransferAmountInput(recommendedPayUsd);
    }
  }, [recommendedPayUsd, userEditedAmount]);

  useEffect(() => {
    let cancelled = false;
    async function loadTokenBalance() {
      if (!account.address || !activeNetwork || !activeTokenSpec) {
        setTokenBalance(null);
        return;
      }
      try {
        const publicClient = getPublicClient(wagmiConfig, {
          chainId: activeNetwork.chain_id as 1 | 10 | 56 | 137 | 8453 | 42161 | 43114 | 59144,
        });
        if (!publicClient) {
          setTokenBalance(null);
          return;
        }
        const rawBal = await publicClient.readContract({
          address: getAddress(activeTokenSpec.address),
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [getAddress(account.address)],
        });
        if (!cancelled) {
          const formatted = Number(formatUnits(rawBal, activeTokenSpec.decimals));
          setTokenBalance(
            Number.isFinite(formatted) ? formatted.toFixed(2) : "0.00"
          );
        }
      } catch {
        if (!cancelled) setTokenBalance(null);
      }
    }
    void loadTokenBalance();
    return () => {
      cancelled = true;
    };
  }, [account.address, activeNetwork, activeTokenSpec, session?.detectedTotalUsd]);

  const deposits = useMemo(() => session?.deposits ?? [], [session?.deposits]);
  const confirmingDeposits = useMemo(
    () => deposits.filter((d) => d.status === "detected"),
    [deposits]
  );
  const confirmedDeposits = useMemo(
    () =>
      deposits.filter(
        (d) => d.status === "confirmed" || d.status === "settled"
      ),
    [deposits]
  );
  const hasRiskBlocked = useMemo(
    () =>
      deposits.some(
        (d) => d.risk_status !== "allow" || d.status === "risk_blocked"
      ),
    [deposits]
  );

  const perChainBreakdown = useMemo(() => {
    const map = new Map<
      number,
      {
        chainId: number;
        id: string;
        name: string;
        detected: number;
        confirmed: number;
      }
    >();
    for (const net of networks) {
      map.set(net.chain_id, {
        chainId: net.chain_id,
        id: net.id,
        name: net.name,
        detected: 0,
        confirmed: 0,
      });
    }
    for (const dep of deposits) {
      if (dep.risk_status !== "allow" || dep.status === "failed") continue;
      const amt = Number(dep.amount_usd) || 0;
      const cur = map.get(dep.chain_id) ?? {
        chainId: dep.chain_id,
        id: dep.network,
        name: dep.network,
        detected: 0,
        confirmed: 0,
      };
      cur.detected += amt;
      if (dep.status === "confirmed" || dep.status === "settled") {
        cur.confirmed += amt;
      }
      map.set(dep.chain_id, cur);
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.detected > 0 !== b.detected > 0) return a.detected > 0 ? -1 : 1;
      return a.chainId === 8453 ? -1 : b.chainId === 8453 ? 1 : a.chainId - b.chainId;
    });
  }, [networks, deposits]);

  const handleOpenWalletModal = () => {
    setActionError(null);
    void openAppKit({
      view: account.isConnected ? "Account" : "Connect",
    }).catch((err) => {
      setActionError(formatWalletError(err));
    });
  };

  const handleDisconnectWallet = async () => {
    setActionError(null);
    try {
      await disconnectAppKit({ namespace: "eip155" });
    } catch {
      return;
    }
  };

  const handleWalletPay = async () => {
    if (!session || !activeNetwork || !activeTokenSpec) return;
    setActionError(null);
    setSettleNotice(null);

    if (!account.isConnected || !account.address) {
      handleOpenWalletModal();
      return;
    }

    const cleanAmount = transferAmountInput.trim();
    if (!/^\d+(\.\d{1,4})?$/.test(cleanAmount) || Number(cleanAmount) <= 0) {
      setActionError("请输入有效的美元稳定币支付金额（例如 15.94）");
      return;
    }

    setWalletBusy(true);
    try {
      if (account.chainId !== activeNetwork.chain_id) {
        await switchChainAsync({ chainId: activeNetwork.chain_id });
      }

      const atomicAmount = parseUnits(cleanAmount, activeTokenSpec.decimals);
      const txHash = await writeContractAsync({
        chainId: activeNetwork.chain_id,
        address: getAddress(activeTokenSpec.address),
        abi: erc20Abi,
        functionName: "transfer",
        args: [getAddress(session.depositAddress), atomicAmount],
      });

      try {
        const raw = window.localStorage.getItem(PENDING_TX_STORAGE_KEY);
        const map = raw
          ? (JSON.parse(raw) as Record<
              string,
              Array<{ chainId: number; txHash: string }>
            >)
          : {};
        const list = map[orderNo] || [];
        list.push({ chainId: activeNetwork.chain_id, txHash });
        map[orderNo] = list.slice(-10);
        window.localStorage.setItem(PENDING_TX_STORAGE_KEY, JSON.stringify(map));
      } catch {
        void 0;
      }

      setSettleNotice("交易已广播至区块链，正在自动拉取回执并累计到账金额…");
      await submitTxToBackend(activeNetwork.chain_id, txHash);
      void loadSession("GET", "force", true);
    } catch (err) {
      setActionError(formatWalletError(err));
    } finally {
      setWalletBusy(false);
    }
  };

  const handleCopyDepositAddress = async () => {
    if (!session?.depositAddress) return;
    try {
      await navigator.clipboard.writeText(session.depositAddress);
      setCopiedAddr(true);
      window.setTimeout(() => setCopiedAddr(false), 1800);
    } catch {
      return;
    }
  };

  const executeConfirmSettlement = async () => {
    if (!orderNo) return;
    setConfirmingDialogOpen(false);
    setConfirmingSettle(true);
    setActionError(null);
    setSettleNotice(null);
    try {
      const res = await fetch(
        `/api/orders/${encodeURIComponent(orderNo)}/crypto`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "confirm" }),
          cache: "no-store",
        }
      );
      const data = (await res.json()) as CryptoCheckoutPayload;
      if (!res.ok) {
        throw new Error(data.error || "确认结算失败，请稍后重试");
      }
      setSession(data);
      const st = data.settlement;
      if (data.status === "paid" || st?.enough) {
        setShortfallDialog(null);
        return;
      }
      if (st?.outcome === "underpaid") {
        setShortfallDialog({
          confirmedUsd: st.confirmed_total_usd || data.confirmedTotalUsd || "0.00",
          baseUsd: st.base_amount_usd || data.baseAmountUsd,
          shortfallUsd: st.shortfall_usd || data.shortfallUsd || "0.00",
        });
      } else if (st?.outcome === "confirming") {
        setConfirmingDialogOpen(true);
      } else if (st?.outcome === "risk_blocked") {
        setActionError("检测到转入地址触发安全风控拦截，请联系在线客服核查处理。");
      } else {
        setSettleNotice(
          "暂未在 8 条链上检测到新的到账记录；若刚从钱包或交易所发出，请等待数秒上链后再点刷新。"
        );
      }
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "确认结算失败，请稍后重试"
      );
    } finally {
      setConfirmingSettle(false);
    }
  };

  const handleConfirmButtonClick = async () => {
    if (confirmingDeposits.length > 0 && confirmedUsdNum + 0.01 < baseUsdNum) {
      setConfirmingDialogOpen(true);
      return;
    }
    await executeConfirmSettlement();
  };

  useEffect(() => {
    if (!isOrderSettledPaid || !orderNo) return;
    if (overpaidUsdNum > 0.01) {
      return;
    }
    const timer = window.setTimeout(() => {
      router.push(`/?paidOrderNo=${encodeURIComponent(orderNo)}`);
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [isOrderSettledPaid, overpaidUsdNum, orderNo, router]);

  if (loading) {
    return (
      <div className="flex min-h-svh items-center justify-center bg-white">
        <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
      </div>
    );
  }

  if (fatalError || !session) {
    return (
      <div className="flex min-h-svh flex-col items-center justify-center gap-4 bg-white px-4 text-center">
        <div className="max-w-md rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm text-red-700">
          {fatalError || "无法加载加密货币收银台"}
        </div>
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-zinc-800"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>返回商品工作台</span>
        </Link>
      </div>
    );
  }

  const displayOrderUsd =
    session.mode === "hd_xpub" ? session.baseAmountUsd : session.payAmountUsd;
  const settledPaidUsd =
    session.paidAmountUsd ||
    session.order?.cryptoPaidUsd ||
    (confirmedUsdNum > 0 ? confirmedUsdNum.toFixed(2) : displayOrderUsd);

  const networksInfoCard = (
    <div className="space-y-4 rounded-xl bg-white/[0.04] p-4 ring-1 ring-white/[0.08] max-lg:bg-zinc-900 max-lg:text-zinc-100">
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 text-xs font-medium text-zinc-200">
          <span className="flex items-center -space-x-1">
            <img
              src="/brand/payout/usdc.svg"
              width={16}
              height={16}
              alt=""
              className="size-4 rounded-full ring-1 ring-[#111]"
            />
            <img
              src="/brand/payout/usdt.svg"
              width={16}
              height={16}
              alt=""
              className="size-4 rounded-full ring-1 ring-[#111]"
            />
          </span>
          <span>USDC / USDT 8 链通用自动扫描</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {networks.map((item) => (
            <span
              key={item.id}
              className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.07] px-2.5 py-1 text-[11px] text-zinc-200 ring-1 ring-white/[0.06]"
            >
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
            支持直接通过{" "}
            <strong className="font-medium text-zinc-200">
              Web3 钱包连接器（MetaMask / OKX / Binance / Rabby / WalletConnect）
            </strong>{" "}
            一键转账，也支持跨多条区块链分多笔转入同一专属地址，全部自动合并累计。
          </span>
        </li>
        <li className="flex items-start gap-2">
          <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-400" />
          <span>
            <strong className="font-medium text-zinc-200">
              无需强制单笔全额匹配
            </strong>
            ：在点击「确认结算」归集时才检查累计金额——
            <strong className="font-medium text-zinc-200">
              少了会保留已入账资金并提示补齐差额；多了会立即解锁订单并提示您联系管理员退回多付部分
            </strong>
            。
          </span>
        </li>
        <li className="flex items-start gap-2">
          <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-400" />
          <span>
            直接调用官方稳定币合约标准转账，零无限额度授权风险，本站永不接触您的私钥。
          </span>
        </li>
      </ul>
    </div>
  );

  return (
    <div className="min-h-svh bg-white lg:grid lg:grid-cols-2">
      <section className="flex flex-col bg-[#111] px-4 py-5 text-zinc-100 sm:px-6 sm:py-6 lg:items-end lg:px-16 lg:py-20">
        <div className="flex w-full max-w-md flex-1 flex-col max-lg:mx-auto">
          <Link
            href={backHref}
            className="inline-flex min-h-9 w-fit items-center gap-1.5 text-xs text-zinc-400 transition-colors hover:text-zinc-100"
          >
            <ArrowLeft className="size-4" />
            <span>返回订阅工作台</span>
          </Link>

          <div className="mt-3 flex items-center gap-3.5 sm:mt-6 sm:gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] ring-1 ring-white/10 lg:size-14">
              <Wallet className="size-6 text-emerald-400 lg:size-7" />
            </span>
            <div className="min-w-0">
              <p className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl lg:text-4xl">
                {displayOrderUsd} USD
              </p>
              <p className="mt-0.5 truncate text-xs text-zinc-400">
                {session.order?.planName
                  ? `${session.order.planName}（${session.order.paymentRegion} 区 · ¥${session.order.amountCny.toFixed(
                      2
                    )}）`
                  : `订单 ${session.orderNo}`}
              </p>
            </div>
          </div>

          <p className="mt-3 hidden font-mono text-xs text-zinc-500 lg:block">
            订单号：{session.orderNo}
          </p>

          {detectedUsdNum > 0 && !isOrderSettledPaid && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/20">
                <span className="size-1.5 rounded-full bg-emerald-400" />
                <span>链上已检测 ${detectedUsdNum.toFixed(2)} USD</span>
              </span>
              {shortfallUsdNum > 0.01 ? (
                <span className="inline-flex items-center rounded-full bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-300 ring-1 ring-amber-500/20">
                  待补差额 ${shortfallUsdNum.toFixed(2)} USD
                </span>
              ) : overpaidUsdNum > 0.01 ? (
                <span className="inline-flex items-center rounded-full bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-200 ring-1 ring-emerald-400/30">
                  已超额 +${overpaidUsdNum.toFixed(2)} USD（可退差）
                </span>
              ) : null}
            </div>
          )}

          <div className="mt-6 hidden items-center gap-3 rounded-xl bg-white/[0.06] px-4 py-3.5 ring-1 ring-white/10 lg:mt-7 lg:flex">
            <span className="relative flex size-7 shrink-0">
              <img
                src="/brand/payout/usdc.svg"
                width={20}
                height={20}
                alt=""
                className="absolute top-0 left-0 size-5"
              />
              <img
                src="/brand/payout/usdt.svg"
                width={20}
                height={20}
                alt=""
                className="absolute right-0 bottom-0 size-5 rounded-full ring-2 ring-[#111]"
              />
            </span>
            <span className="flex-1 text-sm font-medium">
              Web3 钱包连接器 & 多链累计结算
            </span>
            <CheckCircle2 className="size-5 text-emerald-400" />
          </div>

          <div className="mt-6 hidden lg:block">{networksInfoCard}</div>

          <p className="mt-auto hidden pt-10 text-xs leading-5 text-zinc-500 lg:block">
            从您自己的加密钱包签名转账或跨链分笔汇入，本站不保管任何用户私钥。
          </p>
        </div>
      </section>

      <section className="flex px-4 py-6 sm:px-6 sm:py-8 lg:px-16 lg:py-20">
        <div className="mx-auto w-full max-w-md lg:mx-0">
          {isOrderSettledPaid ? (
            <div className="flex flex-col gap-5 rounded-2xl border border-zinc-200 bg-white p-6 shadow-xs">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-white">
                  <Check className="size-5 stroke-[2.5]" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-lg font-semibold tracking-tight text-zinc-950">
                    加密货币结算完成 · 订单已解锁
                  </h2>
                  <p className="mt-0.5 text-xs leading-5 text-zinc-500">
                    链上收款金额已核验通过，您现在可以立即填写账号凭证全自动开通套餐。
                  </p>
                </div>
              </div>

              <div className="border-y border-zinc-200/80 py-4">
                <div className="flex items-center justify-between text-xs text-zinc-500">
                  <span>累计确认实收总额</span>
                  <span>订单应付 ${session.baseAmountUsd} USD</span>
                </div>
                <div className="mt-1.5 flex items-baseline gap-1.5">
                  <span className="text-3xl font-semibold tracking-tight tabular-nums text-zinc-950">
                    +${Number(settledPaidUsd).toFixed(2)}
                  </span>
                  <span className="text-sm font-medium text-zinc-400">USD</span>
                </div>
              </div>

              {overpaidUsdNum > 0.01 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs leading-5 text-amber-950">
                  <div className="flex items-center gap-1.5 font-semibold text-amber-900">
                    <CircleAlert className="size-4 shrink-0 text-amber-600" />
                    <span>多付金额退差提示（多付 +${overpaidUsdNum.toFixed(2)} USD）</span>
                  </div>
                  <p className="mt-1 text-amber-900/90">
                    系统检测到您累计实付{" "}
                    <strong className="font-semibold">
                      ${Number(settledPaidUsd).toFixed(2)} USD
                    </strong>
                    ，超出本单应付金额{" "}
                    <strong className="font-semibold">
                      ${session.baseAmountUsd} USD
                    </strong>{" "}
                    共{" "}
                    <strong className="font-semibold">
                      +${overpaidUsdNum.toFixed(2)} USD
                    </strong>
                    。您的套餐已正常解锁开通，多付部分请凭订单号{" "}
                    <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">
                      {session.orderNo}
                    </code>{" "}
                    联系首页右下角在线客服或 Telegram 管理员退回差额。
                  </p>
                </div>
              )}

              {confirmedDeposits.length > 0 && (
                <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200/80 px-3.5">
                  {confirmedDeposits.map((dep) => {
                    const netMeta = networks.find((n) => n.id === dep.network);
                    const txUrl =
                      dep.explorer_url ||
                      (dep.tx_hash.startsWith("0x") && netMeta?.explorer_tx_url
                        ? `${netMeta.explorer_tx_url}${dep.tx_hash}`
                        : "");
                    return (
                      <div
                        key={dep.id}
                        className="flex items-center justify-between gap-2 py-2.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <img
                            src={getNetworkIcon(dep.network)}
                            width={15}
                            height={15}
                            alt=""
                            className="size-4 shrink-0 rounded-full object-contain"
                          />
                          <span className="truncate font-medium text-zinc-900">
                            {netMeta?.name || dep.network}
                          </span>
                          {txUrl ? (
                            <a
                              href={txUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-0.5 font-mono text-[11px] text-zinc-400 hover:text-zinc-800"
                            >
                              <span>{shortHex(dep.tx_hash)}</span>
                              <ArrowUpRight className="size-3" />
                            </a>
                          ) : null}
                        </div>
                        <span className="shrink-0 font-mono font-semibold tabular-nums text-zinc-950">
                          +${Number(dep.amount_usd).toFixed(2)} {dep.token_symbol}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}

              <Link
                href={`/?paidOrderNo=${encodeURIComponent(orderNo)}`}
                className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 text-sm font-semibold text-white transition hover:bg-zinc-800"
              >
                <span>前往填写凭证激活套餐</span>
                <ArrowRight className="size-4" />
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              <div>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-zinc-500">
                    加密货币收银台
                  </p>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                    <ShieldCheck className="size-3" />
                    <span>多链累计 · 自由补差</span>
                  </span>
                </div>
                <h1 className="mt-1 text-xl font-semibold tracking-tight text-zinc-900">
                  连接钱包或跨多链转入
                </h1>
              </div>

              <div className="grid grid-cols-2 rounded-xl bg-zinc-100 p-1 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => setPayTab("wallet")}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
                    payTab === "wallet"
                      ? "bg-white font-semibold text-zinc-950 shadow-2xs"
                      : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  <Wallet className="size-3.5" />
                  <span>Web3 钱包连接器</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPayTab("address")}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-2 transition ${
                    payTab === "address"
                      ? "bg-white font-semibold text-zinc-950 shadow-2xs"
                      : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  <Copy className="size-3.5" />
                  <span>专属地址 / 多链转入</span>
                </button>
              </div>

              {payTab === "wallet" ? (
                <div className="space-y-4 rounded-2xl border border-zinc-200/90 bg-zinc-50/40 p-4">
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5">
                    {account.isConnected && account.address ? (
                      <>
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200">
                            <Wallet className="size-3.5" />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-xs font-semibold text-zinc-900">
                                {shortHex(account.address)}
                              </span>
                              {account.connector?.name ? (
                                <span className="truncate rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-medium text-zinc-600">
                                  {account.connector.name}
                                </span>
                              ) : null}
                            </div>
                            {tokenBalance !== null && activeTokenSpec ? (
                              <p className="text-[11px] text-zinc-500">
                                当前链余额：{tokenBalance} {activeTokenSpec.symbol}
                              </p>
                            ) : null}
                          </div>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleOpenWalletModal}
                            className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100"
                          >
                            切换
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDisconnectWallet()}
                            className="rounded-lg px-2 py-1 text-[11px] text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
                          >
                            断开
                          </button>
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="flex items-center gap-2.5">
                          <WalletProviderStack />
                          <div>
                            <div className="text-xs font-semibold text-zinc-900">
                              未连接 Web3 钱包
                            </div>
                            <div className="text-[11px] text-zinc-500">
                              MetaMask · OKX · Binance · WalletConnect
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleOpenWalletModal}
                          disabled={modalOpen}
                          className="group/wallet shrink-0 rounded-xl bg-zinc-950 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-60"
                        >
                          {modalOpen ? "打开中…" : "连接钱包"}
                        </button>
                      </>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-zinc-700">
                        选择稳定币
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(["USDT", "USDC"] as const).map((sym) => {
                          const active = selectedToken === sym;
                          return (
                            <button
                              key={sym}
                              type="button"
                              onClick={() => setSelectedToken(sym)}
                              className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition ${
                                active
                                  ? "border-zinc-900 bg-zinc-900 text-white"
                                  : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50"
                              }`}
                            >
                              <img
                                src={getTokenIcon(sym)}
                                width={15}
                                height={15}
                                alt=""
                                className="size-3.5 rounded-full"
                              />
                              <span>{sym}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-medium text-zinc-700">
                        选择付款网络
                      </label>
                      <div className="relative">
                        <select
                          value={activeNetwork?.chain_id ?? ""}
                          onChange={(e) =>
                            setSelectedChainId(Number(e.target.value))
                          }
                          className="h-[34px] w-full appearance-none rounded-xl border border-zinc-200 bg-white pr-7 pl-3 text-xs font-medium text-zinc-900 focus:border-zinc-900 focus:outline-none"
                        >
                          {availableNetworksForToken.map((net) => (
                            <option key={net.chain_id} value={net.chain_id}>
                              {net.name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-zinc-400" />
                      </div>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-center justify-between text-xs">
                      <label className="font-medium text-zinc-700">
                        本次钱包转出金额（可分多笔/多链凑齐）
                      </label>
                      {recommendedPayUsd &&
                        transferAmountInput !== recommendedPayUsd && (
                          <button
                            type="button"
                            onClick={() => {
                              setTransferAmountInput(recommendedPayUsd);
                              setUserEditedAmount(false);
                            }}
                            className="text-[11px] font-medium text-emerald-700 hover:underline"
                          >
                            填入待付额 ${recommendedPayUsd}
                          </button>
                        )}
                    </div>
                    <div className="relative flex items-center">
                      <span className="pointer-events-none absolute left-3.5 text-sm font-semibold text-zinc-400">
                        $
                      </span>
                      <input
                        type="text"
                        inputMode="decimal"
                        readOnly={session.mode === "single_wallet"}
                        value={transferAmountInput}
                        onChange={(e) => {
                          setTransferAmountInput(e.target.value);
                          setUserEditedAmount(true);
                        }}
                        placeholder={recommendedPayUsd || session.baseAmountUsd}
                        className="h-11 w-full rounded-xl border border-zinc-200 bg-white pr-16 pl-8 font-mono text-base font-semibold tabular-nums text-zinc-950 focus:border-zinc-900 focus:outline-none"
                      />
                      <span className="pointer-events-none absolute right-3.5 text-xs font-semibold text-zinc-500">
                        {selectedToken}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={walletBusy || isSwitchingChain || isWritingContract}
                    onClick={() => void handleWalletPay()}
                    className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-zinc-950 text-sm font-semibold text-white transition hover:bg-zinc-800 disabled:opacity-60"
                  >
                    {walletBusy || isSwitchingChain || isWritingContract ? (
                      <>
                        <Loader2 className="size-4 animate-spin" />
                        <span>
                          {isSwitchingChain
                            ? `正在切换至 ${activeNetwork?.name ?? "目标网络"}…`
                            : "请在钱包弹窗中确认转账…"}
                        </span>
                      </>
                    ) : !account.isConnected ? (
                      <>
                        <Wallet className="size-4" />
                        <span>连接 Web3 钱包一键支付</span>
                      </>
                    ) : account.chainId !== activeNetwork?.chain_id ? (
                      <span>
                        切换至 {activeNetwork?.name} 并支付 $
                        {transferAmountInput || recommendedPayUsd} {selectedToken}
                      </span>
                    ) : (
                      <span>
                        使用钱包支付 ${transferAmountInput || recommendedPayUsd}{" "}
                        {selectedToken}
                      </span>
                    )}
                  </button>
                </div>
              ) : (
                <div className="space-y-3.5 rounded-2xl border border-zinc-200/90 bg-zinc-50/40 p-4">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-medium text-zinc-700">
                      本单专属 EVM 收款地址（{networks.length || 8} 条链通用）
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowQrCode((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-600 hover:text-zinc-950"
                    >
                      <QrCode className="size-3.5" />
                      <span>{showQrCode ? "收起二维码" : "展开地址二维码"}</span>
                    </button>
                  </div>

                  {showQrCode && (
                    <div className="flex justify-center rounded-xl border border-zinc-200 bg-white py-3.5">
                      <QRCodeSVG
                        value={session.depositAddress}
                        size={164}
                        level="M"
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5">
                    <span className="truncate font-mono text-xs text-zinc-800">
                      {session.depositAddress}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyDepositAddress()}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-zinc-800"
                    >
                      {copiedAddr ? (
                        <>
                          <Check className="size-3 text-emerald-400" />
                          <span>已复制</span>
                        </>
                      ) : (
                        <>
                          <Copy className="size-3" />
                          <span>复制地址</span>
                        </>
                      )}
                    </button>
                  </div>

                  <p className="text-xs leading-5 text-zinc-500">
                    可从币安 / 欧易 OKX / 任意手机钱包通过{" "}
                    <strong className="font-medium text-zinc-800">
                      Base、Arbitrum、BNB Chain、Polygon、OP、Avalanche、Linea、Ethereum
                    </strong>{" "}
                    任意一条或多条链向该地址转入{" "}
                    <strong className="font-medium text-zinc-800">
                      USDT 或 USDC
                    </strong>
                    （应凑满{" "}
                    <strong className="font-medium text-zinc-900">
                      ${recommendedPayUsd || displayOrderUsd} USD
                    </strong>
                    ，扣提币手续费或分多链转入均可自动识别累计）。
                  </p>
                </div>
              )}

              {hasRiskBlocked && (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                  <span>
                    检测到部分转入地址触发安全风控，请联系站内在线客服协助核查。
                  </span>
                </div>
              )}

              {confirmedUsdNum > 0 && shortfallUsdNum > 0.01 && (
                <div className="rounded-xl border border-amber-200 bg-amber-50/90 px-3.5 py-3 text-xs leading-5 text-amber-950">
                  <div className="flex items-center justify-between font-semibold text-amber-900">
                    <span>已确认入账 ${confirmedUsdNum.toFixed(2)} USD</span>
                    <span>还差 ${shortfallUsdNum.toFixed(2)} USD</span>
                  </div>
                  <p className="mt-0.5 text-amber-800/90">
                    当前金额尚不足订单应付 ${session.baseAmountUsd}{" "}
                    USD；已转入部分已安全保留，请继续通过任意链补转差额{" "}
                    <strong className="font-semibold">
                      ${shortfallUsdNum.toFixed(2)} USD
                    </strong>
                    。
                  </p>
                </div>
              )}

              {confirmedUsdNum > 0 && overpaidUsdNum > 0.01 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 px-3.5 py-3 text-xs leading-5 text-emerald-950">
                  <div className="font-semibold text-emerald-900">
                    已检测足额并超付 +${overpaidUsdNum.toFixed(2)} USD
                  </div>
                  <p className="mt-0.5 text-emerald-800/90">
                    点击下方「确认结算」即可立即开通订单；多付的 $
                    {overpaidUsdNum.toFixed(2)} USD 结算后可联系管理员退回。
                  </p>
                </div>
              )}

              <div className="rounded-xl border border-zinc-200 bg-white">
                <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                  <button
                    type="button"
                    onClick={() => setShowChainBreakdown((v) => !v)}
                    className="flex items-center gap-1.5 text-xs font-medium text-zinc-600 hover:text-zinc-950"
                  >
                    <span>链上实时累计检测</span>
                    <CircleAlert className="size-3.5 text-zinc-400" />
                    <ChevronDown
                      className={`size-3.5 text-zinc-400 transition-transform ${
                        showChainBreakdown ? "rotate-180" : ""
                      }`}
                    />
                  </button>

                  <div className="flex items-center gap-1.5">
                    {confirmedUsdNum >= 0.01 ? (
                      <span className="font-mono text-sm font-semibold tabular-nums text-emerald-600">
                        +${confirmedUsdNum.toFixed(2)} / ${session.baseAmountUsd}{" "}
                        USD
                      </span>
                    ) : detectedUsdNum >= 0.01 ? (
                      <span className="font-mono text-sm font-semibold tabular-nums text-amber-600">
                        确认中 ${detectedUsdNum.toFixed(2)} USD
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-zinc-400">
                        等待链上转入…
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={refreshingScan}
                      onClick={() => void loadSession("GET", "force", true)}
                      title="强制扫描 8 条链最新余额"
                      className="inline-flex size-7 items-center justify-center rounded-lg text-zinc-500 transition hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`size-3.5 ${
                          refreshingScan ? "animate-spin" : ""
                        }`}
                      />
                    </button>
                  </div>
                </div>

                {showChainBreakdown && (
                  <div className="border-t border-zinc-100 bg-zinc-50/70 px-4 py-2.5 text-[11px]">
                    <div className="mb-1.5 flex items-center justify-between font-medium text-zinc-500">
                      <span>扫描网络</span>
                      <span>已检测 / 已确认计入</span>
                    </div>
                    <div className="space-y-1.5">
                      {perChainBreakdown.map((c) => (
                        <div
                          key={c.chainId}
                          className="flex items-center justify-between"
                        >
                          <span className="flex items-center gap-1.5 text-zinc-700">
                            <img
                              src={getNetworkIcon(c.id)}
                              width={13}
                              height={13}
                              alt=""
                              className="size-3.5 rounded-full object-contain"
                            />
                            <span>{c.name}</span>
                          </span>
                          <span className="font-mono tabular-nums">
                            <span
                              className={
                                c.detected > 0
                                  ? "text-zinc-900"
                                  : "text-zinc-400"
                              }
                            >
                              ${c.detected.toFixed(2)}
                            </span>
                            <span className="mx-1 text-zinc-300">/</span>
                            <span
                              className={
                                c.confirmed > 0
                                  ? "font-semibold text-emerald-600"
                                  : "text-zinc-400"
                              }
                            >
                              ${c.confirmed.toFixed(2)}
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {deposits.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-zinc-500">
                    本次检测到的多链转入明细（共 {deposits.length} 笔）
                  </p>
                  <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 bg-white text-xs">
                    {deposits.map((dep) => {
                      const isConfirming = dep.status === "detected";
                      const isBlocked =
                        dep.risk_status !== "allow" ||
                        dep.status === "risk_blocked";
                      return (
                        <div
                          key={dep.id}
                          className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <img
                              src={getNetworkIcon(dep.network)}
                              width={14}
                              height={14}
                              alt=""
                              className="size-3.5 shrink-0 object-contain"
                            />
                            <span className="font-mono font-semibold tabular-nums text-zinc-900">
                              +${Number(dep.amount_usd).toFixed(2)}{" "}
                              {dep.token_symbol}
                            </span>
                            <span className="truncate text-zinc-400">
                              {dep.network}
                            </span>
                            {dep.explorer_url ? (
                              <a
                                href={dep.explorer_url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-zinc-400 hover:text-zinc-800"
                              >
                                <ExternalLink className="size-3" />
                              </a>
                            ) : null}
                          </div>
                          <span
                            className={`shrink-0 font-medium ${
                              isBlocked
                                ? "text-red-600"
                                : isConfirming
                                ? "text-amber-600"
                                : "text-emerald-600"
                            }`}
                          >
                            {isBlocked
                              ? "风控拦截"
                              : isConfirming
                              ? `确认中 (${Math.min(
                                  dep.confirmations,
                                  Math.max(1, dep.required_confirmations)
                                )}/${Math.max(1, dep.required_confirmations)})`
                              : "已确认待结算"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={confirmingSettle}
                  onClick={() => void handleConfirmButtonClick()}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-zinc-900 bg-white text-sm font-semibold text-zinc-950 transition hover:bg-zinc-50 disabled:opacity-60"
                >
                  {confirmingSettle ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      <span>正在全链扫描并核对结算金额…</span>
                    </>
                  ) : confirmedDeposits.length > 0 ? (
                    <span>
                      确认归集结算（已确认 {confirmedDeposits.length} 笔 · $
                      {confirmedUsdNum.toFixed(2)} USD）
                    </span>
                  ) : confirmingDeposits.length > 0 ? (
                    <span>查看区块确认进度（${unconfirmedUsdNum.toFixed(2)} USD）</span>
                  ) : (
                    <span>我已完成转账，点击扫描确认结算</span>
                  )}
                </button>

                {actionError && (
                  <p className="text-center text-xs font-medium text-red-600">
                    {actionError}
                  </p>
                )}
                {settleNotice && (
                  <p className="text-center text-xs text-zinc-500">
                    {settleNotice}
                  </p>
                )}
              </div>

              <div className="mt-2 lg:hidden">{networksInfoCard}</div>
            </div>
          )}
        </div>
      </section>

      {shortfallDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 text-zinc-900 shadow-2xl">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                <CircleAlert className="size-5" />
              </span>
              <div>
                <h3 className="text-base font-semibold text-zinc-950">
                  到账金额尚不足订单总额，请补充差额
                </h3>
                <p className="mt-1 text-xs leading-5 text-zinc-500">
                  已检测到的款项已安全挂靠在本订单名下，不会丢失或过期。您只需在任意支持链继续补转剩余差额即可合并开通。
                </p>
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">订单应付总额</span>
                <span className="font-mono font-semibold text-zinc-900">
                  ${shortfallDialog.baseUsd} USD
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">当前已确认累计</span>
                <span className="font-mono font-semibold text-emerald-600">
                  +${shortfallDialog.confirmedUsd} USD
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-zinc-200 pt-2 text-sm">
                <span className="font-semibold text-zinc-900">还需补转差额</span>
                <span className="font-mono font-bold text-amber-600">
                  ${shortfallDialog.shortfallUsd} USD
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setPayTab("wallet");
                  setTransferAmountInput(shortfallDialog.shortfallUsd);
                  setUserEditedAmount(false);
                  setShortfallDialog(null);
                }}
                className="flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-zinc-950 text-xs font-semibold text-white hover:bg-zinc-800"
              >
                <Wallet className="size-3.5" />
                <span>
                  使用钱包连接器一键补齐差额（${shortfallDialog.shortfallUsd} USD）
                </span>
              </button>
              <button
                type="button"
                onClick={() => setShortfallDialog(null)}
                className="h-10 w-full rounded-xl border border-zinc-200 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                我知道了，稍后从交易所或其他链补转
              </button>
            </div>
          </div>
        </div>
      )}

      {confirmingDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 text-zinc-900 shadow-2xl">
            <div className="flex items-center gap-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600">
                <Clock className="size-4" />
              </span>
              <h3 className="text-base font-semibold text-zinc-950">
                已检测到您的转账，正在等待区块确认
              </h3>
            </div>
            <p className="text-xs leading-5 text-zinc-500">
              页面正在每 3 秒自动刷新链上区块进度，确认达标后点击结算即可立即合并开通。
            </p>

            {confirmingDeposits.length > 0 && (
              <div className="divide-y divide-zinc-200/80 rounded-xl border border-zinc-200 bg-zinc-50 text-xs">
                {confirmingDeposits.map((item) => {
                  const req = Math.max(1, item.required_confirmations || 1);
                  const cur = Math.min(item.confirmations, req);
                  const pct = Math.max(
                    8,
                    Math.min(100, Math.round((cur / req) * 100))
                  );
                  return (
                    <div key={item.id} className="space-y-2 px-3.5 py-3">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 font-medium text-zinc-900">
                          <img
                            src={getNetworkIcon(item.network)}
                            width={15}
                            height={15}
                            alt=""
                            className="size-4 rounded-full"
                          />
                          <span>
                            {item.network} · {item.token_symbol}
                          </span>
                        </span>
                        <span className="font-mono font-semibold text-zinc-900">
                          +${Number(item.amount_usd).toFixed(2)}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-zinc-500">区块确认数</span>
                          <span className="font-mono font-medium text-amber-600">
                            {cur} / {req}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
                          <div
                            className="h-full rounded-full bg-zinc-900 transition-all duration-500"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => setConfirmingDialogOpen(false)}
              className="h-11 w-full rounded-xl bg-zinc-950 text-xs font-semibold text-white hover:bg-zinc-800"
            >
              好的，稍等片刻
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// 【功能】导出包裹在 Wagmi + Reown AppKit 多钱包上下文中的加密收银台路由组件
export default function CryptoPayPage() {
  return (
    <CryptoWalletProvider>
      <Suspense
        fallback={
          <div className="flex min-h-svh items-center justify-center bg-white">
            <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
          </div>
        }
      >
        <CryptoPayCheckoutContent />
      </Suspense>
    </CryptoWalletProvider>
  );
}
