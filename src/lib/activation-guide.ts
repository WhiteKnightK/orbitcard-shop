import {
  ActivationGuideInfo,
  OrderStatus,
  ServiceCode,
} from "@/types/subscription";

const GOOGLE_EXTENSION_URL =
  "https://file.orbitcard.cc/extensions/google-cookie.zip";

const SERVER_ACTIVATION_GUIDES: Record<ServiceCode, ActivationGuideInfo> = {
  chatgpt: {
    label: "ChatGPT",
    credentialTitle: "目标账号开通资料 JSON",
    credentialBarLabel: "开通资料 JSON",
    credentialPlaceholder: "粘贴浏览器页面返回的完整 {...} JSON 文本",
    guideTitle: "如何获取开通资料？",
    guideSteps: [
      "在电脑浏览器登录需要开通会员的 ChatGPT 账号（chatgpt.com）。",
      "在当前浏览器新标签页访问 https://chatgpt.com/api/auth/session。",
      "全选并复制页面返回的完整 JSON 文本，粘贴到输入框提交即可。",
    ],
    supportsJsonFormat: true,
    quickLinkUrl: "https://chatgpt.com/api/auth/session",
    quickLinkLabel: "一键跳转获取",
  },
  grok: {
    label: "Grok",
    credentialTitle: "目标账号开通资料",
    credentialBarLabel: "开通资料",
    credentialPlaceholder: "粘贴按上方指引复制的目标账号资料文本",
    guideTitle: "如何获取 Grok 开通资料？",
    guideSteps: [
      "在浏览器登录目标 Grok 账号（grok.com），并保持停留在 grok.com 标签页内。",
      "Windows 按 F12，Mac 双指点右键选择「检查」（或按 ⌥+⌘+I），进入 Application → Cookies → https://grok.com。",
      "在右侧列表找到名称为 sso 的那一行，双击复制其 Value（值）粘贴到输入框提交即可。",
    ],
    supportsJsonFormat: false,
    quickLinkUrl: "https://grok.com",
    quickLinkLabel: "打开 Grok",
  },
  "google-one": {
    label: "Google One",
    credentialTitle: "目标账号导出资料 JSON",
    credentialBarLabel: "导出资料 JSON",
    credentialPlaceholder: "粘贴浏览器扩展一键导出的完整 JSON 文本",
    guideTitle: "如何获取 Google One 开通资料？",
    guideSteps: [
      "点击上方「下载扩展程序」获取官方导出插件压缩包并解压安装到浏览器。",
      "在浏览器登录需要开通会员的 Google 账号。",
      "点击扩展图标一键导出完整 JSON 文本，粘贴到输入框提交即可。",
    ],
    supportsJsonFormat: true,
    showExtensionDownload: true,
    extensionDownloadUrl: GOOGLE_EXTENSION_URL,
  },
};

// 【功能】判断订单状态是否已完成付款且允许下发服务端开通指引
export function isOrderEligibleForActivationGuide(
  status: OrderStatus
): boolean {
  return status !== "pending_payment" && status !== "cancelled";
}

// 【功能】仅在服务端为已付款订单或已核验有效卡密动态返回对应平台的自助开通指引
export function getServerActivationGuide(
  serviceCode: ServiceCode
): ActivationGuideInfo {
  return SERVER_ACTIVATION_GUIDES[serviceCode] ?? SERVER_ACTIVATION_GUIDES.chatgpt;
}
