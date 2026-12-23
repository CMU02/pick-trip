"use client";

import type { ReactNode } from "react";

import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import {
  CATEGORY_LABELS,
  CONTENT_CATEGORIES,
  type ContentCategory,
} from "@/types/content";

interface ContentFilterProps {
  selectedCategories: ContentCategory[];
  keyword: string;
  onCategoryChange: (categories: ContentCategory[]) => void;
  onKeywordChange: (keyword: string) => void;
}

// 검색창과 종류. 자리가 있으면 한 줄, 좁으면 두 줄로 두고 종류 줄만 옆으로 넘긴다.
// 폭은 이 필터를 담은 @container를 기준으로 한다.
export function ContentFilter({
  selectedCategories,
  keyword,
  onCategoryChange,
  onKeywordChange,
}: ContentFilterProps) {
  function toggleCategory(category: ContentCategory) {
    if (selectedCategories.includes(category)) {
      onCategoryChange(selectedCategories.filter((c) => c !== category));
    } else {
      onCategoryChange([...selectedCategories, category]);
    }
  }

  return (
    <div className="flex flex-col gap-3 @min-[620px]:flex-row">
      <div className="flex h-11 items-center gap-2 rounded-lg border border-input bg-background px-3 shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30 md:h-9 @min-[620px]:min-w-0 @min-[620px]:flex-1 pointer-coarse:h-11">
        <Icon
          name="search"
          size={16}
          className="flex-none text-muted-foreground"
        />
        <input
          type="search"
          aria-label="장소 검색"
          placeholder="장소 이름이나 주소로 검색"
          value={keyword}
          onChange={(e) => onKeywordChange(e.target.value)}
          // 16px보다 작으면 iOS가 화면을 확대한다.
          className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
        />
      </div>

      {/* 화면 끝까지 넘겨 볼 수 있게 본문 여백만큼 넓힌다. */}
      {/* biome-ignore lint/a11y/useSemanticElements: 이름만 붙이는 버튼 묶음이라 fieldset의 모양이 필요 없다 */}
      <div
        role="group"
        aria-label="종류"
        className="-mx-4 flex gap-1 overflow-x-auto px-4 py-1 [scrollbar-width:none] @min-[620px]:mx-0 @min-[620px]:flex-none @min-[620px]:overflow-visible @min-[620px]:p-0 [&::-webkit-scrollbar]:hidden"
      >
        <CategoryButton
          selected={selectedCategories.length === 0}
          onClick={() => onCategoryChange([])}
        >
          전체
        </CategoryButton>
        {CONTENT_CATEGORIES.map((category) => (
          <CategoryButton
            key={category}
            selected={selectedCategories.includes(category)}
            onClick={() => toggleCategory(category)}
          >
            {CATEGORY_LABELS[category]}
          </CategoryButton>
        ))}
      </div>
    </div>
  );
}

function CategoryButton({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        FOCUS_CLASS,
        "h-11 min-w-11 flex-none rounded-md px-2.5 text-sm font-medium whitespace-nowrap transition-colors hover:bg-muted md:h-9 md:min-w-0 pointer-coarse:h-11 pointer-coarse:min-w-11",
        selected && "bg-muted font-semibold",
      )}
    >
      {children}
    </button>
  );
}
