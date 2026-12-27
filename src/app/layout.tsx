import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OrbitPay · AI 自动订阅充值中心",
  description: "ChatGPT、Grok、Google One 免注册自动订阅充值平台",
};

// 【功能】应用根布局组件
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-[#f5f7f3] text-[#141915]">
        {children}
      </body>
    </html>
  );
}
