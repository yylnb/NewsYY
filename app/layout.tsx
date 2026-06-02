import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "NewsYY 每日晨报控制台",
    template: "%s | NewsYY 每日晨报",
  },
  description: "可个性化设置主题与关键词的每日晨报控制台",
  icons: {
    icon: "/assets/newsyy-logo.png",
    shortcut: "/assets/newsyy-logo.png",
    apple: "/assets/newsyy-logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body suppressHydrationWarning>{children}</body>
    </html>
  );
}
