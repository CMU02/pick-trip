"use client";

import { useRouter } from "next/navigation";
import { type CSSProperties, type ReactNode, useEffect, useState } from "react";

import { MapStage } from "@/components/map/MapStage";
import { SidebarProvider } from "@/components/ui/sidebar";
import { useAuth } from "@/hooks/useAuth";
import { useRoutePathname } from "@/hooks/useRoutePathname";
import {
  setSidebarCollapsed,
  useSidebarCollapsed,
} from "@/hooks/useSidebarCollapsed";
import { mapRouteOf } from "@/lib/mapRoutes";
import { MEMBER_HOME, readMemberHint } from "@/lib/memberHint";
import { cn } from "@/lib/utils";
import { useMapStageStore } from "@/stores/mapStageStore";

import { AppSidebar } from "./AppSidebar";
import { BottomTabBar } from "./BottomTabBar";
import { MemberFooter } from "./MemberFooter";
import { MemberTopBar } from "./MemberTopBar";
import { NoticeHost } from "./NoticeHost";
import { RegionConfirmHost } from "./RegionConfirmHost";
import styles from "./shell.module.css";

// 화면 높이에 맞춘 화면이라 푸터를 두지 않는다.
const FOOTERLESS_PATHS = ["/chat", "/chat/history", MEMBER_HOME];

// 붙는 요소가 없는 화면에서는 비켜 줄 높이도 없다.
const BARE_STYLE = {
  "--header-h": "0px",
  "--tabbar-h": "0px",
  "--bottom-inset": "env(safe-area-inset-bottom)",
} as CSSProperties;

interface AppShellProps {
  // 비로그인 화면의 헤더와 푸터.
  header: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}

// 로그인 전후로 화면 틀을 바꾼다. 세션을 확인하는 동안에는 두 틀을 모두 그리고
// <html data-member>를 보는 CSS(.guest-only, .member-only)로 하나만 보인다.
//
// 본문은 어떤 상태에서도 같은 자리에 둔다. 다시 마운트되면 일정 자동 생성이 두 번
// 돈다. 그래서 틀은 없앨 때도 자리를 남기는 `조건 && 요소`로만 켜고 끈다. 본문을 감싼
// 열과 지도 자리도 지도를 쓰지 않는 화면까지 늘 같은 모양으로 둔다.
export function AppShell({ header, footer, children }: AppShellProps) {
  const { status, user } = useAuth();
  const pathname = useRoutePathname();
  const router = useRouter();
  const isCollapsed = useSidebarCollapsed();
  const chatPanel = useMapStageStore((s) => s.panel);

  const mapRoute = mapRouteOf(pathname);
  const panel = mapRoute === "history" ? "open" : mapRoute && chatPanel;
  // 지도는 처음 쓸 때 만들고, 그 뒤에는 지우지 않고 감춘다. 다시 만들면 깜박이고 보던
  // 곳을 잃는다.
  const [hasShownMap, setHasShownMap] = useState(mapRoute !== null);
  if (mapRoute && !hasShownMap) setHasShownMap(true);

  const isLoading = status === "loading";
  const isMember = status === "authenticated";
  const isBare = pathname === "/login" || pathname.startsWith("/share/");
  const hasGuestFrame = !isBare && !isMember;
  const hasMemberFrame = !isBare && (isMember || isLoading);
  const hasFooter = !FOOTERLESS_PATHS.includes(pathname);
  const isLanding = pathname === "/";
  const shouldGoHome = isMember && isLanding;

  // contents로 감싸야 안쪽 요소의 sticky가 화면 전체 높이를 기준으로 움직인다.
  const guestClass = cn("contents", isLoading && "guest-only");
  const memberClass = cn("contents", isLoading && "member-only");

  // 새로 들어올 때는 <head>의 스크립트가 옮긴다. 여기서는 앱 안 이동을 맡는다.
  useEffect(() => {
    if (shouldGoHome) router.replace(MEMBER_HOME);
  }, [shouldGoHome, router]);

  // 뒤로 가기로 되살아난 화면은 떠날 때의 회원 그대로다.
  const uid = user?.uid ?? null;
  useEffect(() => {
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted && readMemberHint() !== uid) {
        window.location.reload();
      }
    };
    window.addEventListener("pageshow", handlePageShow);
    return () => window.removeEventListener("pageshow", handlePageShow);
  }, [uid]);

  return (
    <SidebarProvider
      isCollapsed={isCollapsed}
      onCollapsedChange={setSidebarCollapsed}
      className="flex-1"
      style={isBare ? BARE_STYLE : undefined}
    >
      {hasMemberFrame && (
        <div className={memberClass}>
          <AppSidebar />
        </div>
      )}
      <div className={cn(styles.frame, "flex min-w-0 flex-1 flex-col")}>
        {hasGuestFrame && <div className={guestClass}>{header}</div>}
        {hasMemberFrame && !mapRoute && (
          <div className={memberClass}>
            <MemberTopBar />
          </div>
        )}
        <div
          data-slot="app-stage"
          data-map-route={mapRoute ?? undefined}
          data-panel={panel ?? undefined}
          className={styles.stage}
        >
          <div data-slot="app-column" className={styles.column}>
            {/* 내용이 짧아도 푸터가 화면 맨 아래에 오도록 남는 높이를 채운다. */}
            <div
              data-slot="app-body"
              hidden={shouldGoHome}
              className={cn(
                styles.body,
                "flex-1",
                isLoading && isLanding && "guest-only",
              )}
            >
              {children}
            </div>
            {hasGuestFrame && hasFooter && (
              <div className={guestClass}>{footer}</div>
            )}
            {hasMemberFrame && hasFooter && (
              <div className={memberClass}>
                <MemberFooter />
              </div>
            )}
          </div>
          {hasShownMap && (
            <div className={styles.map}>
              <MapStage isVisible={mapRoute !== null} />
            </div>
          )}
        </div>
        {hasMemberFrame && (
          <div className={memberClass}>
            <BottomTabBar />
          </div>
        )}
        <NoticeHost />
        <RegionConfirmHost />
      </div>
    </SidebarProvider>
  );
}
