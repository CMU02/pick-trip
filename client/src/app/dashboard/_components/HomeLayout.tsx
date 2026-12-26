import type { ReactElement, ReactNode } from "react";

import {
  HOME_VIEW_TOGGLE_SIZE,
  HomeViewToggle,
} from "@/components/layout/HomeViewToggle";
import { cn } from "@/lib/utils";

import styles from "./home.module.css";

const CONTAINER_CLASS = "mx-auto w-full max-w-[1104px] px-4 md:px-8";

interface HomeLayoutProps {
  // 추천을 못 받으면 없다. 그때는 지역 카드가 두 칸을 다 쓴다.
  week: ReactNode;
  region: ReactNode;
  shortcuts: ReactElement[];
  dock: ReactNode;
  // 세션을 확인하는 동안의 자리표시인지.
  isPlaceholder?: boolean;
}

// 홈의 배치. 자리표시와 실제 화면이 같은 칸을 쓴다. 칸이 그대로 남아 있어야 로그인이
// 확인될 때 올라오는 움직임이 다시 나오지 않으므로, 감싸는 요소를 바꾸지 않는다.
// 비로그인으로 보이는 방문자에게는 .member-only가 자리표시를 감춘다.
export function HomeLayout({
  week,
  region,
  shortcuts,
  dock,
  isPlaceholder = false,
}: HomeLayoutProps) {
  return (
    <div
      aria-hidden={isPlaceholder || undefined}
      className={cn(
        styles.home,
        isPlaceholder && "member-only",
        "flex min-h-[calc(100dvh-var(--header-h)-var(--tabbar-h))] flex-col",
      )}
    >
      <div className={cn(CONTAINER_CLASS, "flex-1 pt-6 pb-6 md:pt-10")}>
        <div className="@container flex flex-col gap-6">
          <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
            <div className="min-w-0 flex-1 basis-80">
              <h1 className="text-[26px] leading-8 font-semibold tracking-[-0.025em] md:text-[30px] md:leading-9">
                고른 곳을 하루 길로 이어 드려요
              </h1>
              <p className="mt-1 text-base leading-6 text-muted-foreground">
                어디로, 며칠, 누구와 가는지 아래에 적어 주세요. 담이가 고른 곳은
                지도에 바로 표시돼요.
              </p>
            </div>
            {isPlaceholder ? (
              <div className={HOME_VIEW_TOGGLE_SIZE} />
            ) : (
              <HomeViewToggle current="dashboard" />
            )}
          </div>
          <div className="grid grid-cols-1 gap-6 @min-[860px]:grid-cols-[minmax(0,1fr)_420px]">
            {week && (
              <div
                className={cn(
                  styles.rise,
                  "h-[400px] min-w-0 @2xl:h-(--row-h)",
                )}
              >
                {week}
              </div>
            )}
            <div
              className={cn(
                styles.rise,
                "h-[480px] min-w-0 @2xl:h-(--row-h)",
                week ? "[animation-delay:70ms]" : "@min-[860px]:col-span-2",
              )}
            >
              {region}
            </div>
          </div>
          <ul className="grid grid-cols-1 gap-2 @min-[860px]:grid-cols-3 @min-[860px]:gap-6">
            {shortcuts.map((shortcut, i) => (
              <li
                key={shortcut.key}
                className={cn(styles.rise, "min-w-0")}
                style={{ animationDelay: `${i * 70}ms` }}
              >
                {shortcut}
              </li>
            ))}
          </ul>
        </div>
      </div>
      {/* 세로가 낮은 화면(가로로 든 휴대폰, 화면 키보드)에서는 붙이지 않는다. */}
      <div
        data-slot="home-dock"
        className="pointer-events-none sticky bottom-(--tabbar-h) z-10 bg-linear-to-t from-background from-75% to-transparent [@media(max-height:559px)]:static"
      >
        <div
          className={cn(
            CONTAINER_CLASS,
            "pt-2 pb-[max(14px,var(--bottom-inset))] md:pb-7",
          )}
        >
          {dock}
        </div>
      </div>
    </div>
  );
}
