import type { Metadata } from "next";
import type { ReactNode } from "react";
import Script from "next/script";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "NewsYY 每日晨报控制台",
    template: "%s | NewsYY 每日晨报",
  },
  description: "可个性化设置主题与关键词的每日晨报控制台",
  icons: {
    icon: [
      { url: "/assets/brand/yy-favicon-32.png", sizes: "32x32" },
      { url: "/assets/brand/yy-favicon-96.png", sizes: "96x96" },
    ],
    apple: "/assets/brand/yy-favicon-192.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body suppressHydrationWarning>
        {children}
        <footer className="site-footer app-shell">
          <span>NewsYY 每日晨报</span>
          <div className="footer-links">
            <a href="https://leonyeung.com" target="_blank" rel="noreferrer">
              leonyeung.com
            </a>
            <a href="/admin">运营后台</a>
          </div>
        </footer>
        <Script src="/assets/press-feedback.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
