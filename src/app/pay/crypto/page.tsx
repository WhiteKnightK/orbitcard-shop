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
  Loader2,
  RefreshCw,
  ShieldAlert,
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

interface BelowThresholdItem {
  chain_id: number;
  network: string;
  token_symbol: string;
  accumulated_usd: string;
  min_sweep_usd: string;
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
  below_threshold?: BelowThresholdItem[];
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
const MIN_VISIBLE_DEPOSIT_USD = 0.01;

// 【功能】获取指定链 ID 对应的官方图标路径
function networkIcon(id: string): string {
  return NETWORK_ICONS[(id || "").toLowerCase()] ?? "/brand/payout/ethereum.svg";
}

// 【功能】获取指定代币符号对应的官方图标路径
function tokenIcon(symbol: string): string {
  return (symbol || "").toUpperCase().startsWith("USDT")
    ? "/brand/payout/usdt.svg"
    : "/brand/payout/usdc.svg";
}

// 【功能】缩短链上地址或交易哈希用于界面展示
function shortHex(hex: string): string {
  const s = (hex || "").trim();
  if (s.length <= 14) return s;
  return `${s.slice(0, 6)}…${s.slice(-4)}`;
}

// 【功能】渲染三钱包叠层徽标（MetaMask + OKX + Binance）
function WalletProviderStack() {
  return (
    <span className="flex shrink-0 items-center">
      <span className="relative z-30 flex size-[22px] items-center justify-center overflow-hidden rounded-full bg-[#fffaf5] ring-1 ring-zinc-200">
        <img src="/brand/wallets/metamask-fox.svg" width={14} height={13} alt="" />
      </span>
      <span className="relative z-20 -ml-2 flex size-[22px] overflow-hidden rounded-full ring-1 ring-white">
        <img src="/brand/wallets/okx.svg" width={22} height={22} alt="" />
      </span>
      <span className="relative z-10 -ml-2 flex size-[22px] overflow-hidden rounded-full ring-1 ring-white">
        <img src="/brand/wallets/binance.svg" width={22} height={22} alt="" />
      </span>
    </span>
  );
}

// 【功能】将钱包错误对象转换为面向普通用户的简洁中文提示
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
    return "已取消钱包请求";
  }
  if (lower.includes("insufficient funds") || lower.includes("exceeds balance")) {
    return "当前钱包代币余额或链上 Gas 手续费不足";
  }
  return raw || "钱包调用未完成，请检查当前网络与余额";
}

// 【功能】渲染原版左右分栏加密货币收银台（专属地址二维码 + Web3 钱包连接器 + 8 链检测表 + 归集满额校验）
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

  const [copied, setCopied] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [confirming, setConfirming] = useState<boolean>(false);
  const [showBreakdown, setShowBreakdown] = useState<boolean>(false);
  const [walletDrawerOpen, setWalletDrawerOpen] = useState<boolean>(false);

  const [selectedToken, setSelectedToken] = useState<"USDC" | "USDT">("USDT");
  const [selectedChainId, setSelectedChainId] = useState<number | null>(null);
  const [walletAmount, setWalletAmount] = useState<string>("");
  const [userEditedAmount, setUserEditedAmount] = useState<boolean>(false);
  const [tokenBalance, setTokenBalance] = useState<string | null>(null);
  const [walletBusy, setWalletBusy] = useState<boolean>(false);

  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmNotice, setConfirmNotice] = useState<string | null>(null);

  const [belowModal, setBelowModal] = useState<
    Array<{
      network: string;
      name: string;
      token_symbol: string;
      accumulated_usd: string;
      min_sweep_usd: string;
      shortfall_usd: string;
    }> | null
  >(null);
  const [shortfallModal, setShortfallModal] = useState<{
    confirmedUsd: string;
    baseUsd: string;
    shortfallUsd: string;
  } | null>(null);
  const [unconfirmedDialogOpen, setUnconfirmedDialogOpen] =
    useState<boolean>(false);

  const pollInFlightRef = useRef<boolean>(false);
  const lastChainScanAtRef = useRef<number>(0);
  const lastUserActivityAtRef = useRef<number>(Date.now());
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
      if (scanMode === "force") setRefreshing(true);
      if (scanMode === "auto" || scanMode === "force") {
        lastChainScanAtRef.current = Date.now();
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
          throw new Error(data.error || "加载充值地址失败");
        }
        setSession(data);
        setFatalError(null);
        return data;
      } catch (err) {
        if (!silent) {
          setFatalError(
            err instanceof Error ? err.message : "加载充值地址失败"
          );
        }
        return null;
      } finally {
        pollInFlightRef.current = false;
        if (!silent) setLoading(false);
        if (scanMode === "force") setRefreshing(false);
      }
    },
    [orderNo]
  );

  useEffect(() => {
    if (!orderNo) {
      setFatalError("缺少订单号参数，请返回商品页重新下单");
      setLoading(false);
      return;
    }
    lastUserActivityAtRef.current = Date.now();
    void (async () => {
      const init = await loadSession("POST", "none", false);
      if (init && init.status !== "paid") {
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
      for (const item of map[orderNo] || []) {
        if (item?.chainId && item?.txHash) {
          void submitTxToBackend(item.chainId, item.txHash);
        }
      }
    } catch {
      return;
    }
  }, [session, orderNo, submitTxToBackend]);

  const isSettledPaid = Boolean(
    session &&
      (session.status === "paid" ||
        (session.order && session.order.status !== "pending_payment"))
  );

  useEffect(() => {
    if (!orderNo || !session || isSettledPaid) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      const activeWindow = now - lastUserActivityAtRef.current <= 180_000;
      const intervalMs = activeWindow ? 10_000 : 24_000;
      const shouldScan = now - lastChainScanAtRef.current >= intervalMs;
      void loadSession("GET", shouldScan ? "auto" : "none", true);
    }, 3_000);
    return () => window.clearInterval(timer);
  }, [orderNo, session, isSettledPaid, loadSession]);

  useEffect(() => {
    if (account.isConnected) {
      setWalletDrawerOpen(true);
    }
  }, [account.isConnected]);

  const networks = useMemo(() => session?.networks ?? [], [session?.networks]);
  const deposits = useMemo(() => session?.deposits ?? [], [session?.deposits]);

  const baseUsd = Number(session?.baseAmountUsd || "0");
  const totalConfirmedUsd = Number(session?.confirmedTotalUsd || "0");
  const totalDetectedUsd = Number(session?.detectedTotalUsd || "0");
  const shortfallUsd = Math.max(0, Number(session?.shortfallUsd ?? baseUsd));
  const overpaidUsd = Math.max(
    0,
    Number(
      session?.overpaidUsd ||
        session?.order?.cryptoOverpaidUsd ||
        Math.max(0, totalConfirmedUsd - baseUsd).toFixed(2)
    )
  );

  const recommendedPayStr = useMemo(() => {
    if (!session) return "";
    if (session.mode === "single_wallet") {
      return session.payAmountUsd || session.baseAmountUsd;
    }
    const rem = Math.max(0, baseUsd - totalDetectedUsd);
    if (rem > 0.01) return rem.toFixed(2);
    if (shortfallUsd > 0.01) return shortfallUsd.toFixed(2);
    return baseUsd.toFixed(2);
  }, [session, baseUsd, totalDetectedUsd, shortfallUsd]);

  useEffect(() => {
    if (!userEditedAmount && recommendedPayStr) {
      setWalletAmount(recommendedPayStr);
    }
  }, [recommendedPayStr, userEditedAmount]);

  const availableNetworksForToken = useMemo(
    () =>
      networks
        .filter((n) =>
          n.tokens.some((t) => t.symbol.toUpperCase() === selectedToken)
        )
        .sort((a, b) =>
          a.chain_id === 8453 ? -1 : b.chain_id === 8453 ? 1 : a.chain_id - b.chain_id
        ),
    [networks, selectedToken]
  );

  useEffect(() => {
    if (availableNetworksForToken.length === 0) return;
    if (
      account.chainId &&
      selectedChainId === null &&
      availableNetworksForToken.some((n) => n.chain_id === account.chainId)
    ) {
      setSelectedChainId(account.chainId);
      return;
    }
    if (
      selectedChainId === null ||
      !availableNetworksForToken.some((n) => n.chain_id === selectedChainId)
    ) {
      setSelectedChainId(availableNetworksForToken[0].chain_id);
    }
  }, [availableNetworksForToken, selectedChainId, account.chainId]);

  const activeNet = useMemo(
    () =>
      availableNetworksForToken.find((n) => n.chain_id === selectedChainId) ??
      availableNetworksForToken[0] ??
      null,
    [availableNetworksForToken, selectedChainId]
  );

  const activeTok = useMemo(
    () =>
      activeNet?.tokens.find((t) => t.symbol.toUpperCase() === selectedToken) ??
      null,
    [activeNet, selectedToken]
  );

  useEffect(() => {
    let cancelled = false;
    async function readBal() {
      if (!account.address || !activeNet || !activeTok) {
        setTokenBalance(null);
        return;
      }
      try {
        const client = getPublicClient(wagmiConfig, {
          chainId: activeNet.chain_id as 1 | 10 | 56 | 137 | 8453 | 42161 | 43114 | 59144,
        });
        if (!client) return;
        const raw = await client.readContract({
          address: getAddress(activeTok.address),
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [getAddress(account.address)],
        });
        if (!cancelled) {
          const val = Number(formatUnits(raw, activeTok.decimals));
          setTokenBalance(Number.isFinite(val) ? val.toFixed(2) : "0.00");
        }
      } catch {
        if (!cancelled) setTokenBalance(null);
      }
    }
    void readBal();
    return () => {
      cancelled = true;
    };
  }, [account.address, activeNet, activeTok, session?.detectedTotalUsd]);

  const allChainsBreakdown = useMemo(() => {
    const map = new Map<
      number,
      {
        chainId: number;
        network: string;
        name: string;
        minSweep: number;
        detectedUsd: number;
        countedUsd: number;
        hasSubThreshold: boolean;
      }
    >();
    for (const n of networks) {
      map.set(n.chain_id, {
        chainId: n.chain_id,
        network: n.id,
        name: n.name,
        minSweep: Number(n.min_sweep_usd || "0"),
        detectedUsd: 0,
        countedUsd: 0,
        hasSubThreshold: false,
      });
    }
    const bucketSums = new Map<string, { chainId: number; sum: number; confirmed: number }>();
    for (const d of deposits) {
      if (d.risk_status !== "allow" || d.status === "failed") continue;
      const amt = Number(d.amount_usd) || 0;
      const key = `${d.chain_id}:${d.token_symbol.toUpperCase()}`;
      const b = bucketSums.get(key) ?? { chainId: d.chain_id, sum: 0, confirmed: 0 };
      b.sum += amt;
      if (d.status === "confirmed" || d.status === "settled") {
        b.confirmed += amt;
      }
      bucketSums.set(key, b);
    }
    for (const b of bucketSums.values()) {
      const row = map.get(b.chainId);
      if (!row) continue;
      row.detectedUsd += b.sum;
      if (b.confirmed >= row.minSweep) {
        row.countedUsd += b.confirmed;
      } else if (b.sum > 0) {
        row.hasSubThreshold = true;
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.detectedUsd > 0 !== b.detectedUsd > 0) return a.detectedUsd > 0 ? -1 : 1;
      return a.chainId === 8453 ? -1 : b.chainId === 8453 ? 1 : a.chainId - b.chainId;
    });
  }, [networks, deposits]);

  const liveDetectedDeposits = useMemo(
    () => deposits.filter((d) => d.status === "detected"),
    [deposits]
  );
  const confirmedDeposits = useMemo(
    () => deposits.filter((d) => d.status === "confirmed" || d.status === "settled"),
    [deposits]
  );
  const hasRiskDeposit = useMemo(
    () =>
      deposits.some(
        (d) => d.risk_status !== "allow" || d.status === "risk_blocked"
      ),
    [deposits]
  );

  async function copyAddress() {
    if (!session?.depositAddress) return;
    lastUserActivityAtRef.current = Date.now();
    try {
      await navigator.clipboard.writeText(session.depositAddress);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      return;
    }
  }

  async function handleManualRefresh() {
    lastUserActivityAtRef.current = Date.now();
    setActionError(null);
    await loadSession("GET", "force", true);
  }

  function handleOpenWallet() {
    lastUserActivityAtRef.current = Date.now();
    setActionError(null);
    setWalletDrawerOpen(true);
    void openAppKit({
      view: account.isConnected ? "Account" : "Connect",
    }).catch((err) => {
      setActionError(formatWalletError(err));
    });
  }

  async function handleWalletTransfer() {
    if (!session || !activeNet || !activeTok) return;
    lastUserActivityAtRef.current = Date.now();
    setActionError(null);
    setConfirmNotice(null);

    if (!account.isConnected || !account.address) {
      handleOpenWallet();
      return;
    }
    const cleanAmt = walletAmount.trim();
    if (!/^\d+(\.\d{1,4})?$/.test(cleanAmt) || Number(cleanAmt) <= 0) {
      setActionError("请输入有效的转账金额");
      return;
    }

    setWalletBusy(true);
    try {
      if (account.chainId !== activeNet.chain_id) {
        await switchChainAsync({ chainId: activeNet.chain_id });
      }
      const atomic = parseUnits(cleanAmt, activeTok.decimals);
      const txHash = await writeContractAsync({
        chainId: activeNet.chain_id,
        address: getAddress(activeTok.address),
        abi: erc20Abi,
        functionName: "transfer",
        args: [getAddress(session.depositAddress), atomic],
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
        list.push({ chainId: activeNet.chain_id, txHash });
        map[orderNo] = list.slice(-10);
        window.localStorage.setItem(PENDING_TX_STORAGE_KEY, JSON.stringify(map));
      } catch {
        void 0;
      }

      setConfirmNotice("钱包转账已广播，正在自动确认区块并累计金额…");
      await submitTxToBackend(activeNet.chain_id, txHash);
      void loadSession("GET", "force", true);
    } catch (err) {
      setActionError(formatWalletError(err));
    } finally {
      setWalletBusy(false);
    }
  }

  async function executeConfirmPayment() {
    if (!orderNo) return;
    setUnconfirmedDialogOpen(false);
    setConfirming(true);
    setConfirmNotice(null);
    setActionError(null);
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
        throw new Error(data.error || "确认入账失败");
      }
      setSession(data);
      const st = data.settlement;
      if (data.status === "paid" || st?.enough) {
        setShortfallModal(null);
        setBelowModal(null);
        return;
      }

      const below = (st?.below_threshold ?? []).filter(
        (b) => (Number(b.accumulated_usd) || 0) >= MIN_VISIBLE_DEPOSIT_USD
      );
      if (below.length > 0 && Number(st?.confirmed_total_usd || "0") === 0) {
        setBelowModal(
          below.map((b) => {
            const acc = Number(b.accumulated_usd || 0);
            const min = Number(b.min_sweep_usd || 0);
            const netName =
              networks.find((n) => n.id === b.network)?.name ?? b.network;
            return {
              network: b.network,
              name: netName,
              token_symbol: b.token_symbol,
              accumulated_usd: acc.toFixed(2),
              min_sweep_usd: min.toFixed(2),
              shortfall_usd: Math.max(0, min - acc).toFixed(2),
            };
          })
        );
        return;
      }

      if (st?.outcome === "confirming") {
        setUnconfirmedDialogOpen(true);
      } else if (st?.outcome === "underpaid") {
        setShortfallModal({
          confirmedUsd: st.confirmed_total_usd || data.confirmedTotalUsd || "0.00",
          baseUsd: st.base_amount_usd || data.baseAmountUsd,
          shortfallUsd: st.shortfall_usd || data.shortfallUsd || "0.00",
        });
      } else if (st?.outcome === "risk_blocked") {
        setActionError("检测到转入地址触发安全风控，请联系客服处理。");
      } else {
        setConfirmNotice(
          "暂未检测到待入账的转账，链上发出后请稍等片刻再刷新查看。"
        );
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "确认入账失败");
    } finally {
      setConfirming(false);
    }
  }

  async function handleConfirmPayment() {
    if (liveDetectedDeposits.length > 0 && totalConfirmedUsd + 0.01 < baseUsd) {
      setUnconfirmedDialogOpen(true);
      return;
    }
    await executeConfirmPayment();
  }

  useEffect(() => {
    if (!isSettledPaid || !orderNo) return;
    if (overpaidUsd > 0.01) return;
    const timer = window.setTimeout(() => {
      router.push(`/?paidOrderNo=${encodeURIComponent(orderNo)}`);
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [isSettledPaid, overpaidUsd, orderNo, router]);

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
        <div className="max-w-md rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {fatalError || "加密货币收银台暂不可用"}
        </div>
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-zinc-800"
        >
          <ArrowLeft className="size-4" />
          <span>返回商品工作台</span>
        </Link>
      </div>
    );
  }

  const shownAmount = Number(
    isSettledPaid
      ? session.paidAmountUsd ||
          session.order?.cryptoPaidUsd ||
          (totalConfirmedUsd > 0 ? totalConfirmedUsd : session.baseAmountUsd)
      : session.mode === "hd_xpub"
      ? session.baseAmountUsd
      : session.payAmountUsd
  );

  const networksCard =
    networks.length > 0 ? (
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
            <span>USDC / USDT 支持网络</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {networks.map((item) => (
              <span
                key={item.id}
                className="inline-flex items-center gap-1.5 rounded-md bg-white/[0.07] px-2.5 py-1 text-[11px] text-zinc-200 ring-1 ring-white/[0.06]"
              >
                <img
                  src={networkIcon(item.id)}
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
              全部支持链共用同一个以太坊收款地址，无需选择网络或代币；既可连接钱包直转，也可从以上任意网络转入 USDC / USDT（含多链分笔转入），系统均可自动扫描识别。
            </span>
          </li>
          <li className="flex items-start gap-2">
            <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-400" />
            <span>
              单笔转多少都可扫描入库（交易所扣手续费也不受影响）；全部转完后点击「确认入账」归集结算：满订单金额立即开通（多付部分可联系管理员退回），未满订单金额会提示补齐差额。
            </span>
          </li>
          <li className="flex items-start gap-2">
            <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-400" />
            <span>
              该收款地址为本订单专属绑定。转入该地址的支持网络 USDC / USDT 均以链上记录为准，即便关闭页面或遇到网络延迟，资金也绝不会丢失。
            </span>
          </li>
        </ul>
      </div>
    ) : null;

  return (
    <div className="min-h-svh bg-white lg:grid lg:grid-cols-2">
      <section className="flex flex-col bg-[#111] px-4 py-4 pt-[max(1rem,env(safe-area-inset-top))] text-zinc-100 sm:px-6 sm:py-6 lg:items-end lg:px-16 lg:py-24">
        <div className="flex w-full max-w-md flex-1 flex-col max-lg:mx-auto">
          <Link
            href={backHref}
            className="inline-flex min-h-9 w-fit items-center gap-1.5 text-xs text-zinc-400 transition-colors hover:text-zinc-100"
          >
            <ArrowLeft className="size-4" />
            <span>返回订单</span>
          </Link>

          <div className="mt-2 flex items-center gap-3 sm:mt-6 sm:gap-4">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] ring-1 ring-white/10 lg:size-14">
              <Wallet className="size-6 text-white lg:size-7" />
            </span>
            <div className="min-w-0">
              <p className="min-w-0 break-words text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl lg:text-4xl">
                {shownAmount.toFixed(2)} USD
              </p>
              <p className="mt-0.5 text-xs text-zinc-400 lg:hidden">
                {session.order?.planName
                  ? `${session.order.planName} · ¥${session.order.amountCny.toFixed(2)}`
                  : session.orderNo}
              </p>
            </div>
          </div>

          <p className="mt-3 hidden text-sm text-zinc-400 lg:block">
            {session.order?.planName
              ? `${session.order.planName}（${session.order.paymentRegion} 区 · ¥${session.order.amountCny.toFixed(
                  2
                )}）`
              : `订单 ${session.orderNo}`}
          </p>

          {!isSettledPaid && totalDetectedUsd > 0 ? (
            <p className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-300 ring-1 ring-emerald-500/20">
              <span className="size-1.5 rounded-full bg-emerald-400" />
              <span>
                链上已检测到待入账 ${totalDetectedUsd.toFixed(2)} USD
                {shortfallUsd > 0.01 ? `（还差 $${shortfallUsd.toFixed(2)}）` : ""}
              </span>
            </p>
          ) : null}

          <div className="mt-6 hidden items-center gap-3 rounded-xl bg-white/[0.06] px-4 py-3.5 ring-1 ring-white/10 lg:mt-8 lg:flex">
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
            <span className="flex-1 text-sm font-medium">加密货币支付</span>
            <CheckCircle2 className="size-5 text-white" />
          </div>

          {networksCard ? (
            <div className="mt-6 hidden lg:block">{networksCard}</div>
          ) : null}

          <p className="mt-auto hidden pt-10 text-xs leading-5 text-zinc-500 lg:block">
            从你自己的钱包连接或扫码转账，本站不接触你的私钥。
          </p>
        </div>
      </section>

      <section className="flex px-4 py-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-8 lg:px-16 lg:py-24">
        <div className="mx-auto w-full max-w-md lg:mx-0">
          <p className="hidden text-xs font-medium text-zinc-500 lg:block">
            加密货币支付
          </p>
          <h1 className="mb-4 text-lg font-semibold tracking-tight text-zinc-900 lg:mt-8 lg:mb-6 lg:text-xl">
            支付详情
          </h1>

          {isSettledPaid ? (
            <div className="flex flex-col gap-6">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-zinc-950 text-white">
                  <Check className="size-4 stroke-[2.5]" />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[17px] font-semibold tracking-tight text-zinc-950">
                    充值已到账 · 订单已解锁
                  </h2>
                  <p className="mt-0.5 text-[13px] leading-5 text-zinc-500">
                    已按实际链上到账金额完成归集结算，现在可立即填写账号凭证激活套餐。
                  </p>
                </div>
              </div>

              <div className="border-y border-zinc-200/80 py-5">
                <div className="flex items-center justify-between gap-2 text-xs text-zinc-500">
                  <span>本次入账金额</span>
                  <span>订单应付 ${session.baseAmountUsd} USD</span>
                </div>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="text-[34px] leading-none font-semibold tracking-tight tabular-nums text-zinc-950">
                    +${shownAmount.toFixed(2)}
                  </span>
                  <span className="text-sm font-medium text-zinc-400">USD</span>
                </div>
              </div>

              {overpaidUsd > 0.01 ? (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-950">
                  <p className="font-semibold text-amber-900">
                    多付退差提示：您本次多付了 +${overpaidUsd.toFixed(2)} USD
                  </p>
                  <p className="mt-1 text-amber-900/90">
                    订单已为您正常开通！多付的 ${overpaidUsd.toFixed(2)} USD 请凭订单号{" "}
                    <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">
                      {session.orderNo}
                    </code>{" "}
                    联系站内在线客服或 Telegram 管理员退回。
                  </p>
                </div>
              ) : null}

              {confirmedDeposits.length > 0 ? (
                <div className="divide-y divide-zinc-100">
                  {confirmedDeposits.map((dep) => {
                    const netMeta = networks.find((n) => n.id === dep.network);
                    const chainName = netMeta?.name ?? dep.network;
                    const txUrl =
                      dep.explorer_url ||
                      (dep.tx_hash.startsWith("0x") && netMeta?.explorer_tx_url
                        ? `${netMeta.explorer_tx_url}${dep.tx_hash}`
                        : "");
                    return (
                      <div
                        key={dep.id}
                        className="flex items-center justify-between gap-3 py-3 first:pt-0"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="relative flex size-8 shrink-0 items-center justify-center rounded-full bg-white ring-1 ring-zinc-200/80">
                            <img
                              src={tokenIcon(dep.token_symbol)}
                              width={20}
                              height={20}
                              alt=""
                              className="size-5 rounded-full object-contain"
                            />
                            <img
                              src={networkIcon(dep.network)}
                              width={14}
                              height={14}
                              alt=""
                              className="absolute -right-0.5 -bottom-0.5 size-3.5 rounded-full bg-white object-contain ring-2 ring-white"
                            />
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-[13px]">
                              <span className="truncate font-medium text-zinc-900">
                                {chainName}
                              </span>
                              <span className="shrink-0 text-xs text-zinc-400">
                                · {dep.token_symbol}
                              </span>
                            </div>
                            {txUrl ? (
                              <a
                                href={txUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="mt-0.5 inline-flex items-center gap-0.5 font-mono text-[11px] text-zinc-400 hover:text-zinc-800"
                              >
                                <span>{shortHex(dep.tx_hash)}</span>
                                <ArrowUpRight className="size-3" />
                              </a>
                            ) : (
                              <p className="mt-0.5 text-[11px] text-zinc-400">
                                链上已确认
                              </p>
                            )}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-[13px] font-semibold tabular-nums text-zinc-950">
                            +${Number(dep.amount_usd).toFixed(2)}
                          </p>
                          <p className="mt-0.5 text-[11px] text-zinc-400">
                            {dep.token_symbol}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : null}

              <Link
                href={`/?paidOrderNo=${encodeURIComponent(orderNo)}`}
                className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-xl bg-zinc-950 text-sm font-medium text-white transition-colors hover:bg-zinc-800"
              >
                <span>前往填写凭证激活套餐</span>
                <ArrowRight className="size-4" />
              </Link>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              <div className="flex flex-col items-center gap-3 pt-1 pb-2">
                <div className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
                  <span className="flex items-center -space-x-1">
                    <img
                      src="/brand/payout/usdc.svg"
                      width={14}
                      height={14}
                      alt="USDC"
                      className="size-3.5 rounded-full ring-1 ring-white"
                    />
                    <img
                      src="/brand/payout/usdt.svg"
                      width={14}
                      height={14}
                      alt="USDT"
                      className="size-3.5 rounded-full ring-1 ring-white"
                    />
                  </span>
                  <span>
                    您的专属收款地址 · USDC / USDT {networks.length || 8} 条链通用
                  </span>
                </div>
                <QRCodeSVG value={session.depositAddress} size={176} level="M" />
                <button
                  type="button"
                  onClick={() => void copyAddress()}
                  className="inline-flex max-w-full items-center gap-1.5 font-mono text-xs text-zinc-500 transition-colors hover:text-zinc-950"
                >
                  <span className="truncate">{session.depositAddress}</span>
                  {copied ? (
                    <Check className="size-3.5 shrink-0 text-emerald-600" />
                  ) : (
                    <Copy className="size-3.5 shrink-0" />
                  )}
                </button>
                <p className="text-center text-xs text-zinc-500">
                  请向该地址转入约 $
                  {recommendedPayStr || Number(session.baseAmountUsd).toFixed(2)}{" "}
                  USDC / USDT（支持多链分笔累计）
                </p>
              </div>

              <div className="rounded-xl border border-zinc-200 bg-zinc-50/50 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <WalletProviderStack />
                    <div className="min-w-0 text-xs">
                      {account.isConnected && account.address ? (
                        <span className="font-mono font-semibold text-zinc-900">
                          {shortHex(account.address)}
                          {tokenBalance !== null && activeTok
                            ? ` · ${tokenBalance} ${activeTok.symbol}`
                            : ""}
                        </span>
                      ) : (
                        <span className="font-medium text-zinc-700">
                          或使用钱包连接器直接付款
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {account.isConnected ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setWalletDrawerOpen((v) => !v)}
                          className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-100"
                        >
                          {walletDrawerOpen ? "收起" : "展开"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void disconnectAppKit({ namespace: "eip155" }).catch(
                              () => undefined
                            )
                          }
                          className="rounded-lg px-2 py-1 text-[11px] text-zinc-400 hover:text-zinc-700"
                        >
                          断开
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={handleOpenWallet}
                        disabled={modalOpen}
                        className="rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                      >
                        {modalOpen ? "连接中…" : "连接钱包"}
                      </button>
                    )}
                  </div>
                </div>

                {walletDrawerOpen && (
                  <div className="mt-3 space-y-2.5 border-t border-zinc-200/80 pt-3">
                    <div className="grid grid-cols-12 gap-2">
                      <div className="col-span-4 grid grid-cols-2 gap-1">
                        {(["USDT", "USDC"] as const).map((sym) => (
                          <button
                            key={sym}
                            type="button"
                            onClick={() => setSelectedToken(sym)}
                            className={`rounded-lg border py-1.5 text-[11px] font-semibold ${
                              selectedToken === sym
                                ? "border-zinc-900 bg-zinc-900 text-white"
                                : "border-zinc-200 bg-white text-zinc-700"
                            }`}
                          >
                            {sym}
                          </button>
                        ))}
                      </div>
                      <div className="relative col-span-4">
                        <select
                          value={activeNet?.chain_id ?? ""}
                          onChange={(e) =>
                            setSelectedChainId(Number(e.target.value))
                          }
                          className="h-full w-full appearance-none rounded-lg border border-zinc-200 bg-white pr-6 pl-2 text-[11px] font-medium text-zinc-900 focus:outline-none"
                        >
                          {availableNetworksForToken.map((n) => (
                            <option key={n.chain_id} value={n.chain_id}>
                              {n.name}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="pointer-events-none absolute top-1/2 right-1.5 size-3 -translate-y-1/2 text-zinc-400" />
                      </div>
                      <div className="relative col-span-4">
                        <span className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-[11px] text-zinc-400">
                          $
                        </span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={walletAmount}
                          onChange={(e) => {
                            setWalletAmount(e.target.value);
                            setUserEditedAmount(true);
                          }}
                          className="h-full w-full rounded-lg border border-zinc-200 bg-white pr-2 pl-4 font-mono text-xs font-semibold text-zinc-900 focus:border-zinc-900 focus:outline-none"
                        />
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={walletBusy || isSwitchingChain || isWritingContract}
                      onClick={() => void handleWalletTransfer()}
                      className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-zinc-900 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                    >
                      {walletBusy || isSwitchingChain || isWritingContract ? (
                        <>
                          <Loader2 className="size-3.5 animate-spin" />
                          <span>等待钱包确认…</span>
                        </>
                      ) : !account.isConnected ? (
                        <span>选择钱包并继续</span>
                      ) : (
                        <span>
                          通过 {activeNet?.name} 转入 ${walletAmount || recommendedPayStr}{" "}
                          {selectedToken}
                        </span>
                      )}
                    </button>
                  </div>
                )}
              </div>

              {hasRiskDeposit ? (
                <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
                  <ShieldAlert className="mt-0.5 size-4 shrink-0" />
                  <span>检测到转入地址触发安全风控，请联系客服协助处理。</span>
                </div>
              ) : null}

              <div className="rounded-xl border border-zinc-200 text-sm">
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setShowBreakdown((v) => !v)}
                    className="flex items-center gap-1.5 text-zinc-500 hover:text-zinc-900"
                  >
                    <span>链上已检测</span>
                    <CircleAlert className="size-3.5" />
                  </button>
                  <div className="flex items-center gap-1.5">
                    {totalConfirmedUsd >= MIN_VISIBLE_DEPOSIT_USD ? (
                      <span className="font-mono font-semibold tabular-nums text-emerald-600">
                        +${totalConfirmedUsd.toFixed(2)} USD
                      </span>
                    ) : totalDetectedUsd >= MIN_VISIBLE_DEPOSIT_USD ? (
                      <span className="font-mono font-semibold tabular-nums text-amber-600">
                        ${totalDetectedUsd.toFixed(2)} USD
                      </span>
                    ) : (
                      <span className="text-xs font-medium text-zinc-400">
                        等待链上转入…
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={refreshing}
                      onClick={() => void handleManualRefresh()}
                      title="刷新检测余额"
                      className="inline-flex size-7 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50"
                    >
                      <RefreshCw
                        className={`size-3.5 ${refreshing ? "animate-spin" : ""}`}
                      />
                    </button>
                  </div>
                </div>

                {showBreakdown && (
                  <div className="border-t border-zinc-100 bg-zinc-950 p-3 text-[11px] text-zinc-100 rounded-b-xl">
                    <div className="flex items-center justify-between border-b border-white/10 pb-1.5 font-medium text-zinc-300">
                      <span>网络</span>
                      <span>链上金额 / 本次计入</span>
                    </div>
                    <div className="mt-1.5 flex flex-col gap-1.5">
                      {allChainsBreakdown.map((c) => (
                        <div
                          key={c.chainId}
                          className="flex items-center justify-between gap-2"
                        >
                          <span className="flex min-w-0 items-center gap-1.5 text-zinc-200">
                            <img
                              src={networkIcon(c.network)}
                              width={13}
                              height={13}
                              alt=""
                              className="size-3.5 shrink-0 rounded-full object-contain"
                            />
                            <span className="truncate">{c.name}</span>
                          </span>
                          <span className="shrink-0 font-mono tabular-nums">
                            <span
                              className={
                                c.detectedUsd > 0 ? "text-zinc-100" : "text-zinc-500"
                              }
                            >
                              ${c.detectedUsd.toFixed(2)}
                            </span>
                            <span className="mx-1 text-zinc-600">/</span>
                            <span
                              className={
                                c.countedUsd > 0
                                  ? "font-semibold text-emerald-400"
                                  : c.hasSubThreshold
                                  ? "font-medium text-amber-400"
                                  : "text-zinc-500"
                              }
                            >
                              算 ${c.countedUsd.toFixed(2)}
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={confirming}
                  onClick={() => void handleConfirmPayment()}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 text-[15px] font-medium text-white transition hover:bg-zinc-800 disabled:opacity-80"
                >
                  {confirming ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : null}
                  <span>
                    {confirming
                      ? "正在扫描并归集核对，请稍候…"
                      : confirmedDeposits.length > 0 &&
                        totalConfirmedUsd >= MIN_VISIBLE_DEPOSIT_USD
                      ? `确认入账（${confirmedDeposits.length} 笔 · $${totalConfirmedUsd.toFixed(
                          2
                        )}）`
                      : liveDetectedDeposits.length > 0
                      ? "查看区块确认进度"
                      : "我已转账，确认入账"}
                  </span>
                </button>
                {actionError ? (
                  <p className="text-center text-xs text-red-600" role="alert">
                    {actionError}
                  </p>
                ) : null}
                {confirmNotice ? (
                  <p className="text-center text-xs text-zinc-500">
                    {confirmNotice}
                  </p>
                ) : null}
              </div>

              <p className="text-center text-xs text-zinc-400">
                可单笔或多链分笔转入，全部转完后点击上方按钮归集结算（满 ${session.baseAmountUsd} USD 即可开通）
              </p>

              {deposits.length > 0 ? (
                <div className="space-y-1.5 pt-1">
                  <p className="text-xs font-medium text-zinc-500">本次转入</p>
                  <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 text-xs">
                    {deposits.slice(0, 8).map((dep) => {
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
                              src={networkIcon(dep.network)}
                              width={14}
                              height={14}
                              alt=""
                              className="size-3.5 shrink-0 object-contain"
                            />
                            <span className="font-mono font-medium tabular-nums text-zinc-900">
                              +${Number(dep.amount_usd).toFixed(2)}{" "}
                              {dep.token_symbol}
                            </span>
                            <span className="truncate text-zinc-500">
                              {dep.network}
                            </span>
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
                              ? "请联系客服"
                              : isConfirming
                              ? `区块确认中 (${Math.min(
                                  dep.confirmations,
                                  Math.max(1, dep.required_confirmations)
                                )}/${Math.max(1, dep.required_confirmations)})`
                              : "已检测到账 · 请点确认"}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          )}

          {networksCard ? (
            <div className="mt-6 lg:hidden">{networksCard}</div>
          ) : null}
          <p className="mt-5 text-center text-xs leading-5 text-zinc-500 lg:hidden">
            从你自己的钱包连接或扫码转账，本站不接触你的私钥。
          </p>
        </div>
      </section>

      {belowModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-[420px] space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 text-zinc-900 shadow-2xl">
            <div className="space-y-1.5">
              <h3 className="text-base font-semibold tracking-tight text-zinc-900">
                未达到该网络最小归集限额
              </h3>
              <p className="text-xs leading-5 text-zinc-500">
                这笔资金会继续保存在您的专属地址中不会丢失，但未满该网络最小限额暂无法归集。
              </p>
            </div>
            <div className="divide-y divide-zinc-200/80 rounded-xl border border-zinc-200/80 bg-zinc-50/70 text-xs">
              {belowModal.map((item) => (
                <div
                  key={`${item.network}-${item.token_symbol}`}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <img
                      src={networkIcon(item.network)}
                      width={16}
                      height={16}
                      alt=""
                      className="size-4 shrink-0 object-contain"
                    />
                    <span className="truncate font-medium text-zinc-900">
                      {item.name}
                    </span>
                    <span className="text-zinc-500">{item.token_symbol}</span>
                  </div>
                  <div className="shrink-0 text-right font-mono tabular-nums">
                    <div className="font-semibold text-amber-600">
                      当前 ${item.accumulated_usd}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      最小 ${item.min_sweep_usd}（差 ${item.shortfall_usd}）
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setBelowModal(null)}
              className="h-11 w-full rounded-xl bg-zinc-900 text-sm font-medium text-white hover:bg-zinc-800"
            >
              我知道了
            </button>
          </div>
        </div>
      )}

      {shortfallModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-[420px] space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 text-zinc-900 shadow-2xl">
            <div className="space-y-1.5">
              <h3 className="text-base font-semibold tracking-tight text-zinc-900">
                金额未满订单总额，暂无法归集入账
              </h3>
              <p className="text-xs leading-5 text-zinc-500">
                归集结算要求累计有效到账金额达到订单应付金额；已转入资金安全保存在本单专属地址中，请补转剩余差额后再点击确认入账。
              </p>
            </div>
            <div className="space-y-2 rounded-xl border border-zinc-200/80 bg-zinc-50/70 p-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">订单要求金额</span>
                <span className="font-mono font-semibold text-zinc-900">
                  ${shortfallModal.baseUsd} USD
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-zinc-500">当前已到账</span>
                <span className="font-mono font-semibold text-emerald-600">
                  +${shortfallModal.confirmedUsd} USD
                </span>
              </div>
              <div className="flex items-center justify-between border-t border-zinc-200 pt-2 text-sm">
                <span className="font-semibold text-zinc-900">还需补齐差额</span>
                <span className="font-mono font-bold text-amber-600">
                  ${shortfallModal.shortfallUsd} USD
                </span>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setWalletDrawerOpen(true);
                  setWalletAmount(shortfallModal.shortfallUsd);
                  setUserEditedAmount(false);
                  setShortfallModal(null);
                }}
                className="h-11 w-full rounded-xl bg-zinc-900 text-xs font-medium text-white hover:bg-zinc-800"
              >
                用钱包连接器补转差额（${shortfallModal.shortfallUsd} USD）
              </button>
              <button
                type="button"
                onClick={() => setShortfallModal(null)}
                className="h-10 w-full rounded-xl border border-zinc-200 bg-white text-xs font-medium text-zinc-700 hover:bg-zinc-50"
              >
                我知道了，直接扫码或复制地址补转
              </button>
            </div>
          </div>
        </div>
      )}

      {unconfirmedDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-[420px] space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 text-zinc-900 shadow-2xl">
            <div className="flex items-center gap-2.5">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-600">
                <Clock className="size-4" />
              </span>
              <h3 className="text-base font-semibold tracking-tight text-zinc-900">
                正在等待链上区块确认，建议稍等片刻
              </h3>
            </div>
            <p className="text-xs leading-5 text-zinc-500">
              已检测到您的转账，正在等待区块确认完成以便合并归集入账，页面自动刷新进度中。
            </p>
            {liveDetectedDeposits.length > 0 ? (
              <div className="divide-y divide-zinc-200/80 rounded-xl border border-zinc-200/80 bg-zinc-50/70 text-xs">
                {liveDetectedDeposits.map((item) => {
                  const req = Math.max(1, item.required_confirmations || 1);
                  const cur = Math.min(item.confirmations, req);
                  const pct = Math.max(
                    4,
                    Math.min(100, Math.round((cur / req) * 100))
                  );
                  return (
                    <div key={item.id} className="space-y-2 px-3.5 py-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="flex items-center gap-2 font-medium text-zinc-900">
                          <img
                            src={networkIcon(item.network)}
                            width={16}
                            height={16}
                            alt=""
                            className="size-4 shrink-0 object-contain"
                          />
                          <span>
                            {item.network} · {item.token_symbol}
                          </span>
                        </span>
                        <span className="font-mono font-semibold tabular-nums text-zinc-900">
                          ${Number(item.amount_usd).toFixed(2)}
                        </span>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="text-zinc-500">区块确认进度</span>
                          <span className="font-mono font-medium tabular-nums text-amber-600">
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
            ) : null}
            <button
              type="button"
              onClick={() => setUnconfirmedDialogOpen(false)}
              className="h-11 w-full rounded-xl bg-zinc-900 text-sm font-medium text-white hover:bg-zinc-800"
            >
              好的，稍等片刻
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// 【功能】导出包裹在 Wagmi + Reown AppKit 多钱包上下文中的加密收银台页面
export default function CryptoPayPage() {
  return (
    <CryptoWalletProvider>
      <Suspense
        fallback={
          <div className="flex min-h-svh items-center justify-center bg-white">
            <Loader2 className="size-6 animate-spin text-zinc-400" />
          </div>
        }
      >
        <CryptoPayCheckoutContent />
      </Suspense>
    </CryptoWalletProvider>
  );
}
