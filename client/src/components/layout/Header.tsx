"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Icon } from "@/components/ui/icon";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useAuth } from "@/hooks/useAuth";
import { useBasket } from "@/hooks/useBasket";
import { useFavorites } from "@/hooks/useFavorites";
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

const DASHBOARD_NAV_ITEMS = [
  { href: "/dashboard", matchPath: "/dashboard", label: "대시보드" },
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

// 콘텐츠 탐색(/explore)이나 AI일정 생성 흐름(/select, /itinerary)에서 로그인하면
// 원래 있던 페이지로 되돌리지 않고 대시보드로 보낸다.
const DASHBOARD_REDIRECT_PATH_PREFIXES = ["/explore", "/select", "/itinerary"];

function loginNextPath(pathname: string) {
  const shouldGoToDashboard = DASHBOARD_REDIRECT_PATH_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
  return shouldGoToDashboard ? "/dashboard" : pathname;
}

export function Header() {
  const { status, user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();

  // 로그인 상태 전용 화면(대시보드 등)에 남아있으면 로그아웃 직후 어색하게
  // 비어 보이거나 재로그인을 유도하게 되므로, 로그아웃하면 홈으로 보낸다.
  async function handleLogout() {
    await logout();
    router.push("/");
  }
  const { items: basketItems } = useBasket();
  const { items: favoriteItems } = useFavorites();
  const isChat = pathname === "/chat";
  // 랜딩과 담이 채팅은 메뉴가 짧은 같은 헤더를 쓴다.
  const isLanding = pathname === "/" || isChat;
  const baseNavItems = isLanding ? LANDING_NAV_ITEMS : NAV_ITEMS;
  const navItems =
    status === "authenticated"
      ? [...baseNavItems, ...DASHBOARD_NAV_ITEMS]
      : baseNavItems;

  // 일정 공유 페이지와 로그인 페이지는 헤더 없는 화면이다. 로그인 페이지는
  // 자체적으로 좌측에 브랜드 영역을 갖고 있어 헤더가 중복으로 보인다.
  if (pathname.startsWith("/share/") || pathname === "/login") return null;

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
                    // 좁은 화면에서는 자리가 모자라 사용자 메뉴 안에서 보여 준다.
                    isLanding && item.href === "/dashboard" && "max-md:hidden",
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
          {status === "authenticated" && !isLanding && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Link
                  href="/basket"
                  aria-label={`바구니 ${basketItems.length}개`}
                  className="flex h-11 w-11 items-center justify-center text-primary transition-colors hover:text-primary/80"
                >
                  {/* 링크는 44x44 히트 영역을 갖되, 개수 뱃지는 커진 링크가
                      아니라 아이콘 모서리에 붙어야 해서 한 겹 더 감싼다. */}
                  <span className="relative flex h-7 w-7 items-center justify-center">
                    <Icon name="bookmark" size={20} />
                    {basketItems.length > 0 && (
                      <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                        {basketItems.length}
                      </span>
                    )}
                  </span>
                </Link>
              </TooltipTrigger>
              <TooltipContent>장바구니</TooltipContent>
            </Tooltip>
          )}

          {status === "authenticated" && user && (
            <DropdownMenu>
              <DropdownMenuTrigger className="flex min-h-11 items-center gap-2 rounded-full border border-border py-1 pr-3 pl-1 text-sm text-foreground outline-none transition-colors hover:border-[oklch(0.82_0.06_30)]">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-[oklch(0.63_0.2_30)] to-[oklch(0.53_0.2_16)] text-xs font-semibold text-white">
                  {user.nickname[0]}
                </span>
                {/* 랜딩은 바구니·대시보드까지 한 줄에 놓여 좁은 화면에서 이름을 숨긴다. */}
                <span className={cn(isLanding && "max-md:sr-only")}>
                  {user.nickname}
                </span>
                <Icon
                  name="chevron-down"
                  size={16}
                  className="text-muted-foreground"
                />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {isLanding && (
                  <DropdownMenuItem asChild className="md:hidden">
                    <Link href="/dashboard">
                      <Icon name="compass-outline" size={17} />
                      대시보드
                    </Link>
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem asChild>
                  <Link href="/mypage">
                    {/* user 아이콘은 24x24 grid 안에서 실제 그림이 차지하는
                        영역(16x16)이 heart(20x18.35)보다 작아, 같은 size 값을
                        줘도 눈에는 더 작아 보인다. 체감 크기를 맞추려고
                        살짝 키운다. */}
                    <Icon name="user" size={19} />
                    마이페이지
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/favorites">
                    <Icon name="heart" size={16} />
                    찜한 콘텐츠
                    {favoriteItems.length > 0 && (
                      <span className="ml-auto flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
                        {favoriteItems.length}
                      </span>
                    )}
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => handleLogout()}
                >
                  <Icon name="logout" size={16} />
                  로그아웃
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}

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
