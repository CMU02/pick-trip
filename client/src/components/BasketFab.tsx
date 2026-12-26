"use client";

import { ShoppingBasket03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";

interface BasketFabProps {
  count: number;
  onOpen: () => void;
}

export function BasketFab({ count, onOpen }: BasketFabProps) {
  return (
    <button
      type="button"
      data-slot="basket-fab"
      onClick={onOpen}
      aria-label="여행 바구니 열기"
      className={cn(
        FOCUS_CLASS,
        "fixed right-4 bottom-[calc(1rem+var(--tabbar-h)+var(--bottom-inset))] z-40 flex h-12 items-center gap-2 rounded-full border border-border bg-background pr-3.5 pl-4 text-sm font-medium shadow-lg transition-colors hover:bg-muted lg:hidden",
      )}
    >
      <HugeiconsIcon icon={ShoppingBasket03Icon} size={18} strokeWidth={2} />
      바구니
      <span className="min-w-5 rounded-full bg-foreground px-1.5 text-center text-xs leading-5 text-background tabular-nums">
        {count}
      </span>
    </button>
  );
}
