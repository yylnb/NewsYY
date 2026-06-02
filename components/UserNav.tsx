"use client";

import { usePathname } from "next/navigation";
import { BrandLockup } from "@/components/BrandLockup";

const NAV_ITEMS = [
  { href: "/", label: "首页" },
  { href: "/preferences", label: "偏好设置" },
  { href: "/history", label: "发送记录" },
  { href: "/account", label: "账号管理" },
] as const;

export function UserNav({ statusLabel }: { statusLabel: string }) {
  const pathname = usePathname();

  return (
    <header className="site-nav glass-panel">
      <BrandLockup />
      <nav className="nav-links" aria-label="主导航">
        {NAV_ITEMS.map((item) => (
          <a key={item.href} href={item.href} data-current={pathname === item.href ? "true" : undefined}>
            {item.label}
          </a>
        ))}
      </nav>
      <span className="env-chip">{statusLabel}</span>
    </header>
  );
}
