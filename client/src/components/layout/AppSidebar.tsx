"use client";

import {
  Album02Icon,
  Bookmark02Icon,
  Home09Icon,
  Logout01Icon,
  Message01Icon,
  PencilEdit02Icon,
  Search01Icon,
  ShoppingBasket03Icon,
  SidebarLeftIcon,
  UserIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect } from "react";

import {
  Sidebar,
  SidebarButton,
  SidebarLabel,
  SidebarMenu,
  useSidebar,
} from "@/components/ui/sidebar";
import { useAuth } from "@/hooks/useAuth";
import { useBasket } from "@/hooks/useBasket";
import { useRoutePathname } from "@/hooks/useRoutePathname";
import { tripRegionOf } from "@/lib/dami/snapshot";
import { tripTitle } from "@/lib/dami/surfaceRules";
import { MEMBER_HOME } from "@/lib/memberHint";
import { useDamiStore } from "@/stores/damiStore";

const NAV_ITEMS = [
  {
    href: MEMBER_HOME,
    label: "홈",
    icon: Home09Icon,
    matchPaths: [MEMBER_HOME],
  },
  {
    href: "/explore",
    label: "탐색",
    icon: Search01Icon,
    matchPaths: ["/explore", "/contents", "/regions"],
  },
  {
    href: "/collection",
    label: "모아보기",
    icon: Album02Icon,
    matchPaths: ["/collection", "/favorites"],
  },
  {
    href: "/basket",
    label: "바구니",
    icon: ShoppingBasket03Icon,
    matchPaths: ["/basket"],
  },
  {
    href: "/itineraries",
    label: "저장한 일정",
    icon: Bookmark02Icon,
    matchPaths: ["/itineraries"],
  },
];

const isUnder = (pathname: string, path: string) =>
  pathname === path || pathname.startsWith(`${path}/`);

interface SidebarLinkProps {
  href: string;
  label: string;
  icon: IconSvgElement;
  isCurrent: boolean;
  children?: ReactNode;
}

function SidebarLink({
  href,
  label,
  icon,
  isCurrent,
  children,
}: SidebarLinkProps) {
  const { setIsMobileOpen } = useSidebar();

  return (
    <li>
      <SidebarButton asChild tooltip={label}>
        <Link
          href={href}
          aria-current={isCurrent ? "page" : undefined}
          onClick={() => setIsMobileOpen(false)}
        >
          <HugeiconsIcon icon={icon} strokeWidth={2} />
          {/* 가운데 공백은 화면에 보이지 않고, 이름을 읽을 때 뒤의 말과 떼어 준다. */}
          <SidebarLabel>{label}</SidebarLabel> {children}
        </Link>
      </SidebarButton>
    </li>
  );
}

export function AppSidebar() {
  const { status, user, logout } = useAuth();
  const { items: basket, hydrated: isBasketReady } = useBasket();
  const messages = useDamiStore((s) => s.messages);
  const trip = useDamiStore((s) => s.trip);
  const pathname = useRoutePathname();
  const router = useRouter();
  const { isCollapsed, isMobile, setIsMobileOpen, toggleSidebar } =
    useSidebar();

  // 바구니와 대화는 앞 회원의 것일 수 있어 로그인이 확인된 뒤에만 보인다.
  const isMember = status === "authenticated";
  const { title } = tripTitle(trip, tripRegionOf({ trip, basket }));
  const toggleLabel = isCollapsed ? "사이드바 펼치기" : "사이드바 접기";

  // 서랍을 연 채 뒤로 가기로 화면이 바뀌면 닫는다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 주소가 바뀔 때만 닫는다
  useEffect(() => {
    setIsMobileOpen(false);
  }, [pathname]);

  function handleNewChat() {
    useDamiStore.getState().reset();
    setIsMobileOpen(false);
    router.push("/chat");
  }

  async function handleLogout() {
    setIsMobileOpen(false);
    await logout();
    // 로그인 전용 화면의 가드도 "/"로 옮기므로 방문 기록이 겹치지 않게 한다.
    router.replace("/");
  }

  return (
    <Sidebar>
      <div className="mb-4 flex min-h-10 flex-none items-center justify-between pl-[5px] md:in-data-[sidebar=collapsed]:justify-center md:in-data-[sidebar=collapsed]:pl-0">
        <Link
          href={MEMBER_HOME}
          aria-label="PickTrip 홈"
          className="flex min-h-11 flex-none items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-foreground md:min-h-0 md:in-data-[sidebar=collapsed]:hidden"
          onClick={() => setIsMobileOpen(false)}
        >
          <Image
            src="/wordmark.png"
            alt=""
            width={350}
            height={102}
            loading="eager"
            className="h-[26px] w-auto"
          />
        </Link>
        <SidebarButton
          variant="icon"
          tooltip={toggleLabel}
          aria-label={isMobile ? "메뉴 닫기" : toggleLabel}
          aria-expanded={isMobile ? undefined : !isCollapsed}
          onClick={toggleSidebar}
        >
          <HugeiconsIcon icon={SidebarLeftIcon} strokeWidth={2} />
        </SidebarButton>
      </div>

      <SidebarButton
        variant="outline"
        tooltip="새 대화"
        className="mb-4"
        onClick={handleNewChat}
      >
        <HugeiconsIcon icon={PencilEdit02Icon} strokeWidth={2} />
        <SidebarLabel>새 대화</SidebarLabel>
      </SidebarButton>

      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        <nav aria-label="주요 메뉴">
          <SidebarMenu>
            {NAV_ITEMS.map(({ href, label, icon, matchPaths }) => (
              <SidebarLink
                key={href}
                href={href}
                label={label}
                icon={icon}
                isCurrent={matchPaths.some((path) => isUnder(pathname, path))}
              >
                {href === "/basket" && isMember && isBasketReady && (
                  <>
                    <span className="sr-only">담은 곳 {basket.length}곳</span>
                    <span
                      aria-hidden="true"
                      className="ml-auto flex h-5 min-w-5 flex-none items-center justify-center rounded-full bg-[#0a0a0a] px-[7px] text-xs text-white tabular-nums md:in-data-[sidebar=collapsed]:hidden"
                    >
                      {basket.length}
                    </span>
                  </>
                )}
              </SidebarLink>
            ))}
          </SidebarMenu>
        </nav>

        {isMember && messages.length > 0 && (
          <div className="mt-6">
            <p className="mb-1.5 px-[11px] text-xs font-medium whitespace-nowrap text-muted-foreground md:in-data-[sidebar=collapsed]:hidden">
              지금 대화
            </p>
            <SidebarMenu>
              <SidebarLink
                href="/chat"
                label={title}
                icon={Message01Icon}
                isCurrent={pathname === "/chat"}
              />
            </SidebarMenu>
          </div>
        )}
      </div>

      <SidebarMenu className="flex-none pt-3">
        <SidebarLink
          href="/mypage"
          label="내 정보"
          icon={UserIcon}
          isCurrent={isUnder(pathname, "/mypage")}
        >
          {isMember && user && (
            <SidebarLabel className="ml-auto shrink-[99] text-[13px] font-normal text-muted-foreground">
              {user.nickname}
            </SidebarLabel>
          )}
        </SidebarLink>
        <li>
          {/* 세션을 확인하는 중에 로그아웃하면 늦게 온 세션 응답이 덮어쓴다. */}
          <SidebarButton
            tooltip="로그아웃"
            disabled={!isMember}
            onClick={handleLogout}
          >
            <HugeiconsIcon icon={Logout01Icon} strokeWidth={2} />
            <SidebarLabel>로그아웃</SidebarLabel>
          </SidebarButton>
        </li>
      </SidebarMenu>
    </Sidebar>
  );
}
