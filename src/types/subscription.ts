export type ServiceCode = "chatgpt" | "grok" | "google-one";

export type PlanCategory = "subscription" | "credits";

export type NavTab = "subscribe" | "orders" | "assistant";

export interface ActivationGuideInfo {
  label: string;
  credentialTitle: string;
  credentialBarLabel: string;
  credentialPlaceholder: string;
  guideTitle: string;
  guideSteps: string[];
  supportsJsonFormat: boolean;
  showExtensionDownload?: boolean;
  extensionDownloadUrl?: string;
  quickLinkUrl?: string;
  quickLinkLabel?: string;
}

export interface RegionOption {
  code: string;
  label: string;
  default?: boolean;
  priceCny: number;
  refUsd?: number;
}

export interface PlanItem {
  type: string;
  serviceCode: ServiceCode;
  category: PlanCategory;
  name: string;
  badge?: string;
  subBadge?: string;
  billingCycle?: "月付" | "年付" | "一次性";
  requiresSeatQuantity?: boolean;
  minSeats?: number;
  maxSeats?: number;
  basePriceCny: number;
  regions: RegionOption[];
  description?: string;
}

export type OrderStatus =
  | "pending_payment"
  | "awaiting_credential"
  | "queued"
  | "processing"
  | "awaiting_captcha"
  | "captcha_submitted"
  | "succeeded"
  | "failed"
  | "cancelled";

export interface CaptchaTask {
  id: string;
  status: "pending" | "submitted";
  url: string;
  expiresAt: string;
}

export type PaymentMethod = "direct" | "redeem_code";

export type RedeemCodeStatus = "unused" | "used" | "disabled";

export interface RedeemCodeRecord {
  code: string;
  serviceCode: ServiceCode;
  planType: string;
  planName: string;
  paymentRegion: string;
  seatQuantity?: number;
  priceCny: number;
  status: RedeemCodeStatus;
  note?: string;
  orderNo?: string;
  usedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionOrder {
  orderNo: string;
  serviceCode: ServiceCode;
  planType: string;
  planName: string;
  paymentRegion: string;
  seatConfiguration?: string;
  seatQuantity?: number;
  amountCny: number;
  paymentMethod: PaymentMethod;
  redeemCode?: string;
  status: OrderStatus;
  subscriptionSucceeded: boolean | null;
  subscriptionCancelled: boolean | null;
  targetEmail?: string;
  captcha?: CaptchaTask;
  failureMessage?: string;
  cryptoPaidUsd?: string;
  cryptoOverpaidUsd?: string;
  activationGuide?: ActivationGuideInfo;
  createdAt: string;
  updatedAt: string;
}

export interface AdminOrderRecord extends SubscriptionOrder {
  estimatedUsd: number;
  actualCostUsd?: number;
  serviceFeeUsdt?: string;
  feeStatus?: string;
  fxRate: number;
  costCny: number;
  profitCny: number;
  cardId?: number;
  upstreamTaskNo?: string;
}
