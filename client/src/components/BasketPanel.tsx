"use client";

import type { ReactNode } from "react";

import {
  BasketAction,
  BasketCount,
  BasketList,
  basketNote,
  ClearButton,
} from "@/components/BasketItems";
import { CARD_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";
import type { BasketItem, BasketPriority } from "@/types/basket";

interface BasketPanelProps {
  items: BasketItem[];
  onRemove: (contentId: string) => void;
  onSetPriority: (contentId: string, priority: BasketPriority | null) => void;
  onClear: () => void;
  canGenerate: boolean;
  /** 없으면 주된 버튼이 "바구니 보기"가 된다. */
  onGenerate?: () => void;
  /** 바구니 위에 붙는 지도. */
  map?: ReactNode;
}

export function BasketPanel({
  items,
  onRemove,
  onSetPriority,
  onClear,
  canGenerate,
  onGenerate,
  map,
}: BasketPanelProps) {
  return (
    // 화면 높이를 넘지 않게 지도가 먼저 줄고, 그다음 목록이 안에서 스크롤된다.
    // 제목과 주된 버튼은 항상 보인다.
    <div
      className={cn(
        CARD_CLASS,
        "sticky top-[calc(var(--header-h)+20px)] flex max-h-[calc(100dvh-var(--header-h)-40px)] flex-col",
      )}
    >
      {map}
      <div className="flex-none px-6 pt-5 pb-2">
        <div className="flex min-h-8 items-center gap-2">
          <h2 className="text-base leading-6 font-semibold">바구니</h2>
          <BasketCount count={items.length} />
          {items.length > 0 && <ClearButton onClear={onClear} />}
        </div>
        <p className="text-sm leading-5 text-muted-foreground">
          {basketNote(items.length)}
        </p>
      </div>

      {items.length > 0 && (
        <BasketList
          items={items}
          onRemove={onRemove}
          onSetPriority={onSetPriority}
          className={cn("px-6 pb-3", items.length >= 4 && "max-h-[15.5rem]")}
        />
      )}

      <div className="mt-2 flex-none border-t border-border bg-sidebar px-6 py-4">
        <BasketAction canGenerate={canGenerate} onGenerate={onGenerate} />
      </div>
    </div>
  );
}
