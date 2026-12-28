"use client";

import { Route01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { Button } from "@/components/ui/button";
import { useBasketToggle } from "@/hooks/useBasketToggle";
import type { ContentDetail } from "@/types/content";

interface PlaceActionBarProps {
  content: ContentDetail;
  hasCoord: boolean;
}

const DIRECTIONS_LABEL = "카카오맵으로 길찾기";

/** 화면 아래에 붙어 있는 담기와 길찾기. 할 수 있는 것이 없으면 두지 않는다. */
export function PlaceActionBar({ content, hasCoord }: PlaceActionBarProps) {
  const { inBasket, canAdd, isBlocked, toggle } = useBasketToggle(content);
  const hasToggle = canAdd || inBasket;
  if (!hasToggle && !hasCoord) return null;

  const { name, latitude, longitude } = content;

  return (
    <div
      data-slot="action-bar"
      className="sticky bottom-(--tabbar-h) z-10 mt-auto flex gap-2 border-t bg-background px-4 pt-3 pb-[max(12px,var(--bottom-inset))]"
    >
      {hasToggle && (
        <Button
          type="button"
          size="lg"
          variant={inBasket ? "secondary" : "default"}
          aria-pressed={inBasket}
          aria-disabled={isBlocked}
          className="flex-1 aria-disabled:opacity-50"
          onClick={() => void toggle()}
        >
          {inBasket ? "담았어요" : "바구니에 담기"}
        </Button>
      )}
      {hasCoord && (
        <Button
          asChild
          size="lg"
          variant="outline"
          className={hasToggle ? "w-12 px-0" : "flex-1"}
        >
          <a
            href={`https://map.kakao.com/link/to/${encodeURIComponent(name)},${latitude},${longitude}`}
            target="_blank"
            rel="noopener noreferrer"
            title={DIRECTIONS_LABEL}
          >
            <HugeiconsIcon
              icon={Route01Icon}
              size={18}
              strokeWidth={2}
              aria-hidden="true"
            />
            <span className={hasToggle ? "sr-only" : undefined}>
              {DIRECTIONS_LABEL}
            </span>
          </a>
        </Button>
      )}
    </div>
  );
}
