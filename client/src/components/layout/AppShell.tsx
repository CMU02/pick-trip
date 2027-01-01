"use client";

import {
  ArrowLeft01Icon,
  LeftToRightListBulletIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useRouter } from "next/navigation";
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { MapStage } from "@/components/map/MapStage";
import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { SidebarProvider } from "@/components/ui/sidebar";
import { useAuth } from "@/hooks/useAuth";
import {
  type FoldRoute,
  isFoldRoute,
  resetNarrowMap,
  useMapFold,
} from "@/hooks/useMapFold";
import { useIsMobile } from "@/hooks/useMediaQuery";
import { useTrackPlaceTrail } from "@/hooks/usePlaceTrail";
import { useRoutePathname } from "@/hooks/useRoutePathname";
import {
  setSidebarCollapsed,
  useSidebarCollapsed,
} from "@/hooks/useSidebarCollapsed";
import { isPageScrolled, mapRouteOf } from "@/lib/mapRoutes";
import { MEMBER_HOME, readMemberHint } from "@/lib/memberHint";
import { cn } from "@/lib/utils";
import { useMapStageStore } from "@/stores/mapStageStore";
import { usePlaceTrailStore } from "@/stores/placeTrailStore";

import { AiConsentHost } from "./AiConsentHost";
import { AppSidebar } from "./AppSidebar";
import { BottomTabBar } from "./BottomTabBar";
import { MemberFooter } from "./MemberFooter";
import { MemberTopBar } from "./MemberTopBar";
import { MY_PAGE_NAV } from "./memberNav";
import { NoticeHost } from "./NoticeHost";
import { RegionConfirmHost } from "./RegionConfirmHost";
import { SessionNotice } from "./SessionNotice";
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
  const blankOwner = useMapStageStore((s) => s.blankOwner);
  const isMobile = useIsMobile();
  const folds = {
    basket: useMapFold("basket"),
    explore: useMapFold("explore"),
    place: useMapFold("place"),
  };

  const mapRoute = mapRouteOf(pathname);
  const scroll = mapRoute && (isPageScrolled(mapRoute) ? "page" : "inside");
  const isLoading = status === "loading";
  const isMember = status === "authenticated";
  // 저장한 일정은 회원의 것이라 비회원에게는 지도에 보일 것이 없다.
  const isSavedMap = mapRoute === "saved" || mapRoute === "trip";
  const isBlank =
    mapRoute !== null &&
    (blankOwner === mapRoute || (isSavedMap && status === "unauthenticated"));
  const foldRoute = isFoldRoute(mapRoute) ? mapRoute : null;
  const fold = foldRoute && folds[foldRoute];
  // 대화를 접어 둔 상태가 다른 화면의 알림 자리를 바꾸지 않게 대화 화면에만 적는다.
  let panel: typeof chatPanel = null;
  if (mapRoute === "chat") panel = chatPanel;
  else if (mapRoute === "history") panel = "open";
  let isMapShown = mapRoute !== null;
  if (fold) isMapShown = fold.isReady && !fold.isFolded && !isBlank;
  else if (isSavedMap) {
    isMapShown = isMember && !isBlank && !(mapRoute === "saved" && isMobile);
  }
  // 지도는 처음 보일 때 만들고, 그 뒤에는 지우지 않고 감춘다. 다시 만들면 깜박이고 보던
  // 곳을 잃는다. 감춘 채로도 만들면 SDK를 받으므로, 접힌 바구니나 휴대폰의 일정 목록에서는
  // 만들지 않는다.
  // 상세는 본문이 붙어야 지도가 없는 곳인지(NoMap) 안다. 주소를 적는 것이 그 바로
  // 뒤이므로, 적힌 다음에 만든다.
  const isBodyKnown = usePlaceTrailStore(
    (s) => mapRoute !== "place" || s.entries[s.cursor] === pathname,
  );
  const shouldHaveMap = isMapShown && isBodyKnown;
  const [hasShownMap, setHasShownMap] = useState(shouldHaveMap);
  if (shouldHaveMap && !hasShownMap) setHasShownMap(true);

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

  useTrackPlaceTrail(pathname);

  // 휴대폰에서 연 지도는 떠날 때 접는다. 탐색의 지도는 거기서 연 상세에 다녀오는 동안
  // 열어 두어야 해서, 정리 함수가 아니라 앞뒤 화면을 견줘 정한다.
  const pathnameBeforeRef = useRef(pathname);
  useLayoutEffect(() => {
    const before = pathnameBeforeRef.current;
    if (before === pathname) return;
    pathnameBeforeRef.current = pathname;
    const from = mapRouteOf(before);
    const to = mapRouteOf(pathname);
    if (from === "basket") resetNarrowMap("basket");
    if (from === "place") resetNarrowMap("place");
    const wasExploring = from === "explore" || from === "place";
    const isExploring = to === "explore" || to === "place";
    if (wasExploring && !isExploring) resetNarrowMap("explore");
  }, [pathname]);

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
        {hasMemberFrame && scroll !== "inside" && (
          <div className={memberClass}>
            <MemberTopBar />
          </div>
        )}
        <div
          data-slot="app-stage"
          data-map-route={mapRoute ?? undefined}
          data-scroll={scroll ?? undefined}
          data-panel={panel ?? undefined}
          data-map-blank={isBlank || undefined}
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
                {/* 휴대폰의 내 정보에는 같은 링크가 본문에 있다. */}
                <div
                  className={cn(
                    pathname === MY_PAGE_NAV.href && "max-md:hidden",
                  )}
                >
                  <MemberFooter />
                </div>
              </div>
            )}
          </div>
          {/* 접을 수 있는 지도는 확정된 뒤에야 그리므로 자리는 늘 두어 배치가 튀지 않게 한다. */}
          <div className={styles.map}>
            {hasShownMap && <MapStage isVisible={isMapShown} />}
            {foldRoute && isMapShown && isMobile && (
              <MapCloseButton
                key={foldRoute}
                route={foldRoute}
                onClick={folds[foldRoute].toggle}
              />
            )}
          </div>
        </div>
        {hasMemberFrame && (
          <div className={memberClass}>
            <BottomTabBar />
          </div>
        )}
        <SessionNotice />
        <NoticeHost />
        <RegionConfirmHost />
        <AiConsentHost />
      </div>
    </SidebarProvider>
  );
}

interface MapCloseButtonProps {
  route: FoldRoute;
  onClick: () => void;
}

// 휴대폰에서 지도를 열면 누른 버튼이 본문과 함께 감춰지므로 초점을 여기로 옮긴다.
function MapCloseButton({ route, onClick }: MapCloseButtonProps) {
  const isPill = route !== "basket";
  const isPlace = route === "place";
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <button
      ref={ref}
      type="button"
      onClick={onClick}
      className={cn(
        FOCUS_CLASS,
        "absolute top-3 z-10 flex h-11 items-center text-sm font-medium",
        isPill
          ? "left-1/2 -translate-x-1/2 gap-2 rounded-full bg-foreground px-5 text-background shadow-lg"
          : "left-3 rounded-[10px] border border-border bg-background px-4 shadow-sm",
      )}
    >
      {isPill && (
        <HugeiconsIcon
          icon={isPlace ? ArrowLeft01Icon : LeftToRightListBulletIcon}
          size={16}
          strokeWidth={2}
          aria-hidden="true"
        />
      )}
      {isPlace ? "상세 보기" : "목록 보기"}
    </button>
  );
}
