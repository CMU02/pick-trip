"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useBasket } from "@/hooks/useBasket";
import { MEMBER_HOME } from "@/lib/memberHint";
import { cn } from "@/lib/utils";
import { ALL_REGIONS_QUERY } from "@/types/region";

const NAV_ITEMS = [
  { href: "/", matchPath: "/", label: "홈" },
  {
    href: "/explore",
    matchPath: "/explore",
    label: "콘텐츠 탐색",
  },
  {
    href: `/select/conditions?regions=${ALL_REGIONS_QUERY}`,
    matchPath: "/select/conditions",
    label: "AI일정",
  },
] as const;

// 랜딩("/")에서는 둘러보기에 필요한 것만 남긴다. AI 일정은 표지 버튼이 맡는다.
const LANDING_NAV_ITEMS = [
  { href: "/explore", matchPath: "/explore", label: "탐색" },
  { href: "/basket", matchPath: "/basket", label: "바구니" },
] as const;

function isNavActive(pathname: string, matchPath: string) {
  if (matchPath === "/") return pathname === "/";
  return pathname === matchPath || pathname.startsWith(`${matchPath}/`);
}

// 랜딩은 비로그인 화면이고, 콘텐츠 탐색(/explore)이나 AI일정 생성 흐름(/select, /itinerary)에서 로그인하면
// 원래 있던 페이지로 되돌리지 않고 홈으로 보낸다.
const HOME_REDIRECT_PATH_PREFIXES = ["/explore", "/select", "/itinerary"];

function loginNextPath(pathname: string) {
  const shouldGoHome =
    pathname === "/" ||
    HOME_REDIRECT_PATH_PREFIXES.some(
      (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
    );
  return shouldGoHome ? MEMBER_HOME : pathname;
}

// 비로그인 화면의 헤더. 세션을 확인하는 동안에도 그려진다(AppShell).
export function Header() {
  const { status } = useAuth();
  const pathname = usePathname();
  const { items: basketItems } = useBasket();
  const isChat = pathname === "/chat";
  // 랜딩과 담이 채팅은 메뉴가 짧은 같은 헤더를 쓴다.
  const isLanding = pathname === "/" || isChat;
  const navItems = isLanding ? LANDING_NAV_ITEMS : NAV_ITEMS;

  // 랜딩의 "하루 따라가기"가 화면 맨 위에 붙어 움직이므로, 랜딩에서는 헤더를
  // 고정하지 않는다.
  return (
    <header
      className={cn(
        "z-40",
        isLanding
          ? "relative h-16 bg-white"
          : "sticky top-0 h-[66px] border-b border-border bg-white/[.93] backdrop-blur-[14px]",
        isLanding && (isChat ? "border-b border-[#e5e5e5]" : "md:h-22"),
      )}
    >
      <div
        className={cn(
          "mx-auto flex h-full items-center justify-between px-4",
          isLanding ? "max-w-[1264px] md:px-8" : "max-w-7xl",
          isChat && "max-w-none md:px-5",
        )}
      >
        <div
          className={cn(
            "flex items-center gap-6",
            isLanding && "flex-1 justify-between gap-2",
          )}
        >
          {isLanding ? (
            <Link href="/" aria-label="PickTrip 홈">
              <Image
                src="/wordmark.png"
                alt=""
                width={350}
                height={102}
                preload
                className="-ml-1.5 h-7 w-auto md:h-9"
              />
            </Link>
          ) : (
            <Link href="/" className="flex items-center gap-2">
              <Image src="/pick-trip-icon.svg" alt="" width={24} height={24} />
              <span className="text-[20px] font-extrabold tracking-[-0.035em] text-foreground">
                Pick<span className="text-primary">Trip</span>
              </span>
            </Link>
          )}
          <nav className="flex items-center gap-1 text-sm font-medium">
            {navItems.map((item) => {
              const active = isNavActive(pathname, item.matchPath);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-[13px] py-2 transition-colors",
                    active
                      ? "bg-accent font-bold text-accent-foreground"
                      : "text-muted-foreground hover:text-foreground",
                    isLanding &&
                      "px-2 whitespace-nowrap text-foreground hover:bg-muted md:px-3.5 md:text-[15px]",
                  )}
                >
                  {item.label}
                  {isLanding && item.href === "/basket" && (
                    <span className="ml-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#0a0a0a] px-1.5 text-xs font-medium text-white tabular-nums">
                      {basketItems.length}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div
          className={cn(
            "flex items-center gap-3",
            isLanding && "ml-1.5 md:ml-3",
          )}
        >
          {status === "unauthenticated" && (
            <Button
              asChild
              size="sm"
              variant={isLanding ? "outline" : "default"}
              className={cn(isLanding && "rounded-lg bg-white px-3.5")}
            >
              <Link
                href={`/login?next=${encodeURIComponent(loginNextPath(pathname))}`}
              >
                로그인
              </Link>
            </Button>
          )}

          {status === "loading" && (
            <div className="h-8 w-20" aria-hidden="true" />
          )}
        </div>
      </div>
    </header>
  );
}
