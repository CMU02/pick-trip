"use client";

import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";

import { useAuth } from "@/hooks/useAuth";
import { useBasket } from "@/hooks/useBasket";
import { useRoutePathname } from "@/hooks/useRoutePathname";

import {
  BASKET_HREF,
  isCurrentNav,
  KEPT_NAV,
  MAIN_NAV,
  MY_PAGE_NAV,
} from "./memberNav";

const TABS = [
  ...MAIN_NAV,
  // 모아 둔 것은 탭에 없고 내 정보에서 간다.
  {
    ...MY_PAGE_NAV,
    matchPaths: [MY_PAGE_NAV, ...KEPT_NAV].flatMap((item) => item.matchPaths),
  },
];

// 로그인한 좁은 화면의 메뉴. 높이는 globals.css의 --tabbar-h와 같다.
export function BottomTabBar() {
  const { status } = useAuth();
  const { items: basket, hydrated: isBasketReady } = useBasket();
  const pathname = useRoutePathname();
  // 바구니는 앞 회원의 것일 수 있어 로그인이 확인된 뒤에만 센다.
  const hasCount = status === "authenticated" && isBasketReady;

  return (
    <nav
      aria-label="하단 메뉴"
      className="fixed inset-x-0 bottom-0 z-30 h-(--tabbar-h) border-t border-border bg-background pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <ul className="grid h-full grid-cols-5">
        {TABS.map((tab) => (
          <li key={tab.href} className="min-w-0">
            <Link
              href={tab.href}
              aria-current={isCurrentNav(tab, pathname) ? "page" : undefined}
              className="relative flex h-full flex-col items-center justify-center gap-1 text-[11px] leading-[14px] font-medium whitespace-nowrap text-sidebar-foreground outline-none transition-colors focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-inset motion-reduce:transition-none aria-[current=page]:text-primary aria-[current=page]:before:absolute aria-[current=page]:before:-top-px aria-[current=page]:before:h-0.5 aria-[current=page]:before:w-8 aria-[current=page]:before:bg-primary"
            >
              <HugeiconsIcon icon={tab.icon} size={20} strokeWidth={2} />
              <span>{tab.label}</span>
              {tab.href === BASKET_HREF && hasCount && (
                <>
                  {" "}
                  <span className="sr-only">담은 곳 {basket.length}곳</span>
                  <span
                    aria-hidden="true"
                    className="absolute top-1.5 left-[calc(50%+4px)] flex h-4 min-w-4 items-center justify-center rounded-full bg-foreground px-1 text-[10px] text-background tabular-nums"
                  >
                    {basket.length}
                  </span>
                </>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
