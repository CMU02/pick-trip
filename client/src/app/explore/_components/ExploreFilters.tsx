"use client";

import type { ComponentProps } from "react";

import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import {
  CATEGORY_LABELS,
  CONTENT_CATEGORIES,
  type ContentCategory,
} from "@/types/content";
import { REGION_LABELS, REGIONS, type Region } from "@/types/region";

/** 지도를 접은 넓은 화면에서 조건과 목록이 함께 쓰는 폭. */
export const EXPLORE_WIDTH_CLASS = "mx-auto w-full max-w-[1104px]";

const NO_SCROLLBAR_CLASS =
  "overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden";

interface ExploreFiltersProps {
  // null이면 모든 지역.
  region: Region | null;
  categories: ContentCategory[];
  keyword: string;
  /** 모아보기의 테마로 고른 곳만 보고 있는지. */
  hasIds: boolean;
  onRegionChange: (region: Region | null) => void;
  onCategoriesChange: (categories: ContentCategory[]) => void;
  onKeywordChange: (keyword: string) => void;
  onClearIds: () => void;
}

export function ExploreFilters({
  region,
  categories,
  keyword,
  hasIds,
  onRegionChange,
  onCategoriesChange,
  onKeywordChange,
  onClearIds,
}: ExploreFiltersProps) {
  function toggleCategory(category: ContentCategory) {
    onCategoriesChange(
      categories.includes(category)
        ? categories.filter((value) => value !== category)
        : [...categories, category],
    );
  }

  return (
    <div
      className={cn(
        EXPLORE_WIDTH_CLASS,
        "flex flex-col gap-3 px-4 py-3.5 md:px-5",
      )}
    >
      <div className="flex flex-wrap items-center gap-3">
        {/* 지역이 늘면 옆으로 넘긴다. */}
        {/* biome-ignore lint/a11y/useSemanticElements: 이름만 붙이는 버튼 묶음이라 fieldset의 모양이 필요 없다 */}
        <div
          role="group"
          aria-label="지역"
          className={cn(
            NO_SCROLLBAR_CLASS,
            "flex max-w-full flex-none rounded-lg bg-muted p-[3px]",
          )}
        >
          <RegionTab
            aria-pressed={region === null}
            onClick={() => onRegionChange(null)}
          >
            전체
          </RegionTab>
          {REGIONS.map((value) => (
            <RegionTab
              key={value}
              aria-pressed={region === value}
              onClick={() => onRegionChange(value)}
            >
              {REGION_LABELS[value]}
            </RegionTab>
          ))}
        </div>

        <div className="flex h-10 min-w-0 flex-[1_1_220px] items-center gap-2 rounded-lg border border-input bg-background px-3 shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30 max-md:h-11 pointer-coarse:h-11">
          <Icon
            name="search"
            size={16}
            className="flex-none text-muted-foreground"
          />
          <input
            type="search"
            aria-label="장소 검색"
            placeholder="장소 이름이나 주소로 검색"
            enterKeyHint="search"
            value={keyword}
            onChange={(event) => onKeywordChange(event.target.value)}
            onKeyDown={(event) => {
              // 적는 대로 찾으므로 Enter는 화면 자판만 내린다. 한글을 조합하는 중의
              // Enter는 글자를 확정하는 것이다.
              if (event.key !== "Enter" || event.nativeEvent.isComposing) {
                return;
              }
              if (window.matchMedia("(pointer: coarse)").matches) {
                event.currentTarget.blur();
              }
            }}
            // 16px보다 작으면 iOS가 화면을 확대한다.
            className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm pointer-coarse:text-base"
          />
        </div>
      </div>

      {/* 휴대폰에서는 화면 끝까지 넘겨 볼 수 있게 본문 여백만큼 넓힌다. */}
      {/* biome-ignore lint/a11y/useSemanticElements: 이름만 붙이는 버튼 묶음이라 fieldset의 모양이 필요 없다 */}
      <div
        role="group"
        aria-label="종류"
        className={cn(
          NO_SCROLLBAR_CLASS,
          "flex gap-1.5 max-md:-mx-4 max-md:px-4 md:flex-wrap",
        )}
      >
        {hasIds && (
          <Chip
            aria-label="테마로 고른 곳 해제"
            data-on=""
            onClick={onClearIds}
          >
            테마로 고른 곳
            <Icon name="close" size={14} />
          </Chip>
        )}
        <Chip
          aria-pressed={categories.length === 0}
          onClick={() => onCategoriesChange([])}
        >
          전체
        </Chip>
        {CONTENT_CATEGORIES.map((category) => (
          <Chip
            key={category}
            aria-pressed={categories.includes(category)}
            onClick={() => toggleCategory(category)}
          >
            {CATEGORY_LABELS[category]}
          </Chip>
        ))}
      </div>
    </div>
  );
}

// 넘치는 줄 안에 있어 초점 테두리를 안쪽에 그린다.
const INNER_FOCUS_CLASS = "focus-visible:-outline-offset-2";

function RegionTab(props: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        FOCUS_CLASS,
        INNER_FOCUS_CLASS,
        "h-[34px] flex-none rounded-md px-3 text-sm font-medium whitespace-nowrap transition-[background-color,box-shadow] hover:bg-background/60 aria-pressed:bg-background aria-pressed:font-semibold aria-pressed:shadow-xs max-md:h-11 max-md:min-w-11 pointer-coarse:h-11 pointer-coarse:min-w-11",
      )}
      {...props}
    />
  );
}

function Chip(props: ComponentProps<"button">) {
  return (
    <button
      type="button"
      className={cn(
        FOCUS_CLASS,
        INNER_FOCUS_CLASS,
        "inline-flex h-8 flex-none items-center gap-1 rounded-full border border-input bg-background px-3 text-[13px] leading-5 font-medium whitespace-nowrap transition-colors hover:bg-accent aria-pressed:border-primary aria-pressed:bg-primary/8 aria-pressed:text-primary data-on:border-primary data-on:bg-primary/8 data-on:text-primary max-md:h-11 max-md:min-w-11 max-md:justify-center pointer-coarse:h-11 pointer-coarse:min-w-11 pointer-coarse:justify-center",
      )}
      {...props}
    />
  );
}
