"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useBasket } from "@/hooks/useBasket";
import { useRoutePathname } from "@/hooks/useRoutePathname";
import { isPageScrolled, mapRouteOf } from "@/lib/mapRoutes";
import { MEMBER_HOME } from "@/lib/memberHint";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  {
    href: "/explore",
    matchPaths: ["/explore", "/contents", "/regions"],
    label: "탐색",
  },
  {
    href: "/basket",
    matchPaths: ["/basket", "/select", "/itinerary"],
    label: "바구니",
  },
] as const;

function isNavActive(pathname: string, matchPaths: readonly string[]) {
  return matchPaths.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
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
  const router = useRouter();
  const pathname = useRoutePathname();
  const loginNext = loginNextPath(pathname);
  const { items: basketItems, hydrated: isBasketReady } = useBasket();
  // 화면을 꽉 채우는 대화 화면. 헤더도 폭을 다 쓰고, 스크롤이 없어 고정하지 않는다.
  const mapRoute = mapRouteOf(pathname);
  const isFullScreen = mapRoute !== null && !isPageScrolled(mapRoute);
  // 랜딩의 "하루 따라가기"가 화면 맨 위에 붙어 움직이므로, 랜딩에서는 헤더를
  // 고정하지 않는다.
  const isLanding = pathname === "/";

  return (
    <header
      className={cn(
        "z-40 h-16 bg-background",
        isLanding ? "relative md:h-22" : "border-b border-border",
        isFullScreen ? "relative" : !isLanding && "sticky top-0",
      )}
    >
      <div
        className={cn(
          "mx-auto flex h-full items-center justify-between gap-2 px-4",
          isFullScreen ? "md:px-5" : "md:px-8",
          !isFullScreen && (isLanding ? "max-w-[1264px]" : "max-w-[1104px]"),
        )}
      >
        <Link
          href="/"
          aria-label="PickTrip 홈"
          className="flex min-h-11 flex-none items-center"
        >
          <Image
            src="/wordmark.png"
            alt=""
            width={350}
            height={102}
            preload
            className={cn("-ml-1.5 h-7 w-auto", isLanding && "md:h-9")}
          />
        </Link>
        <div className="flex items-center gap-1 min-[360px]:gap-1.5 md:gap-3">
          <nav
            aria-label="주 메뉴"
            className="flex items-center text-sm font-medium md:gap-1 md:text-[15px]"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = isNavActive(pathname, item.matchPaths);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-1.5 whitespace-nowrap min-[360px]:px-2 transition-colors hover:bg-muted md:px-3.5",
                    isActive &&
                      "font-semibold after:absolute after:inset-x-2 after:bottom-1 after:h-0.5 after:bg-primary md:after:inset-x-3.5",
                  )}
                >
                  {item.label}
                  {item.href === "/basket" && (
                    <>
                      {/* 담은 곳을 불러오기 전에 0이 잠깐 보이지 않게 자리만 둔다. */}
                      <span
                        aria-hidden="true"
                        className={cn(
                          "ml-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-foreground px-1.5 text-xs font-medium text-background tabular-nums",
                          !isBasketReady && "invisible",
                        )}
                      >
                        {basketItems.length}
                      </span>{" "}
                      <span className="sr-only">
                        담은 곳 {basketItems.length}곳
                      </span>
                    </>
                  )}
                </Link>
              );
            })}
          </nav>

          {status === "unauthenticated" && (
            <Button asChild size="sm" variant="outline" className="px-3.5">
              <Link
                href={`/login?next=${encodeURIComponent(loginNext)}`}
                // 고른 여행 조건은 쿼리에 있다. 렌더할 때 읽으면 모든 화면이 정적으로
                // 그려지지 않으므로 누를 때 붙인다.
                onNavigate={(event) => {
                  const { search } = window.location;
                  if (loginNext !== pathname || !search) return;
                  event.preventDefault();
                  router.push(
                    `/login?next=${encodeURIComponent(`${loginNext}${search}`)}`,
                  );
                }}
              >
                로그인
              </Link>
            </Button>
          )}
          {status === "loading" && (
            <div className="h-11 w-[66px]" aria-hidden="true" />
          )}
        </div>
      </div>
    </header>
  );
}
