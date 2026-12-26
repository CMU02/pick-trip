"use client";

import {
  Logout01Icon,
  PencilEdit02Icon,
  SidebarLeftIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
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
import { MEMBER_HOME } from "@/lib/memberHint";
import { useDamiStore } from "@/stores/damiStore";
import { showNotice } from "@/stores/noticeStore";

import {
  BASKET_HREF,
  isCurrentNav,
  KEPT_NAV,
  MAIN_NAV,
  type MemberNavItem,
  MY_PAGE_NAV,
} from "./memberNav";

const KEPT_HEADING_ID = "sidebar-kept";

interface SidebarLinkProps {
  item: MemberNavItem;
  children?: ReactNode;
}

function SidebarLink({ item, children }: SidebarLinkProps) {
  const { setIsMobileOpen } = useSidebar();
  const pathname = useRoutePathname();
  const { href, label, icon } = item;

  return (
    <li>
      <SidebarButton asChild tooltip={label}>
        <Link
          href={href}
          aria-current={isCurrentNav(item, pathname) ? "page" : undefined}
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
  const pathname = useRoutePathname();
  const router = useRouter();
  const { isCollapsed, isMobile, setIsMobileOpen, toggleSidebar } =
    useSidebar();

  // 바구니는 앞 회원의 것일 수 있어 로그인이 확인된 뒤에만 보인다.
  const isMember = status === "authenticated";
  const toggleLabel = isCollapsed ? "사이드바 펼치기" : "사이드바 접기";

  // 서랍을 연 채 뒤로 가기로 화면이 바뀌면 닫는다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 주소가 바뀔 때만 닫는다
  useEffect(() => {
    setIsMobileOpen(false);
  }, [pathname]);

  function handleNewChat() {
    setIsMobileOpen(false);
    if (!useDamiStore.getState().newTalk()) {
      showNotice("답을 기다리는 중이에요. 답이 오면 새로 시작할 수 있어요.");
      return;
    }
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

      <nav
        aria-label="주요 메뉴"
        className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto"
      >
        <SidebarMenu>
          {MAIN_NAV.map((item) => (
            <SidebarLink key={item.href} item={item}>
              {item.href === BASKET_HREF && isMember && isBasketReady && (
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
        <p
          id={KEPT_HEADING_ID}
          className="mt-6 mb-1.5 px-[11px] text-xs font-medium whitespace-nowrap text-muted-foreground md:in-data-[sidebar=collapsed]:invisible md:in-data-[sidebar=collapsed]:my-0 md:in-data-[sidebar=collapsed]:h-6 md:in-data-[sidebar=collapsed]:overflow-hidden"
        >
          모아 둔 것
        </p>
        <SidebarMenu aria-labelledby={KEPT_HEADING_ID}>
          {KEPT_NAV.map((item) => (
            <SidebarLink key={item.href} item={item} />
          ))}
        </SidebarMenu>
      </nav>

      <SidebarMenu className="flex-none pt-3">
        <SidebarLink item={MY_PAGE_NAV}>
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
