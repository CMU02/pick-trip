import type { ReactElement, ReactNode } from "react";

import {
  HOME_VIEW_TOGGLE_SIZE,
  HomeViewToggle,
} from "@/components/layout/HomeViewToggle";
import { CARD_HEAD_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";

import { HomeSearch } from "./HomeSearch";
import styles from "./home.module.css";

const CONTAINER_CLASS = "mx-auto w-full max-w-[1104px] px-4 md:px-8";
const PLACEHOLDER_CLASS = "rounded-lg bg-muted";

// 추천 카드의 머리. 좁은 폭에서는 두 줄 이름에 맞춰 둬, 이름 길이에 따라 사진 크기가
// 바뀌지 않는다. 아주 좁으면 이름 아래 줄도 두 줄이 된다.
// loading.tsx도 자리표시에 쓰므로 "use client"가 없는 이 파일에 둔다.
export const WEEK_HEAD_CLASS = cn(
  CARD_HEAD_CLASS,
  "min-h-[92px] py-3 @sm:min-h-0 @max-[340px]:min-h-[112px]",
);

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
                담이에게 묻거나, 지역을 골라 직접 둘러보세요.
              </p>
            </div>
            <div className="flex gap-3 max-md:w-full max-md:flex-col md:items-center">
              <div
                className={cn(
                  "h-[46px] w-full flex-none md:h-9 md:w-[260px] pointer-coarse:h-[46px]",
                  isPlaceholder && PLACEHOLDER_CLASS,
                )}
              >
                {!isPlaceholder && <HomeSearch />}
              </div>
              {isPlaceholder ? (
                <div className={cn(HOME_VIEW_TOGGLE_SIZE, PLACEHOLDER_CLASS)} />
              ) : (
                <HomeViewToggle current="dashboard" />
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-6 @min-[860px]:grid-cols-[minmax(0,1fr)_420px]">
            {week && (
              <div
                className={cn(
                  styles.rise,
                  "h-[418px] min-w-0 @2xl:h-(--row-h)",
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
        className="pointer-events-none sticky bottom-(--tabbar-h) z-10 bg-linear-to-t from-background from-90% to-transparent [@media(max-height:559px)]:static"
      >
        <div
          className={cn(
            CONTAINER_CLASS,
            "pt-4 pb-[max(14px,var(--bottom-inset))] md:pb-7",
          )}
        >
          {dock}
        </div>
      </div>
    </div>
  );
}
