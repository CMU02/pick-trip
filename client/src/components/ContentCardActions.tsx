"use client";

import { FavoriteIcon } from "@/components/FavoriteIcon";
import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { useBasketToggle } from "@/hooks/useBasketToggle";
import { useFavoriteHeart } from "@/hooks/useFavoriteHeart";
import { cn } from "@/lib/utils";
import type { Content } from "@/types/content";

interface ContentCardActionsProps {
  content: Content;
  /** 찜 버튼을 함께 둘지. 탐색 카드는 담기만 둔다. */
  hasFavorite?: boolean;
}

// 콘텐츠 카드 아래의 담기와 찜 버튼.
export function ContentCardActions({
  content,
  hasFavorite = true,
}: ContentCardActionsProps) {
  const { inBasket, canAdd, isBlocked, toggle } = useBasketToggle(content);

  return (
    <div className="flex items-center gap-2">
      {(canAdd || inBasket) && (
        <button
          type="button"
          aria-pressed={inBasket}
          aria-disabled={isBlocked}
          onClick={toggle}
          className={cn(
            SMALL_BUTTON_CLASS,
            "min-w-0 flex-1 px-2 aria-disabled:opacity-50",
            inBasket &&
              "border-transparent bg-muted shadow-none hover:bg-border",
          )}
        >
          {inBasket ? "담았어요" : "담기"}
        </button>
      )}
      {hasFavorite && <FavoriteButton content={content} />}
    </div>
  );
}

function FavoriteButton({ content }: { content: Content }) {
  const { active, toggle, pending } = useFavoriteHeart(content);

  return (
    <button
      type="button"
      aria-label="찜하기"
      aria-pressed={active}
      onClick={toggle}
      disabled={pending}
      className={cn(
        SMALL_BUTTON_CLASS,
        "w-8 px-0 disabled:opacity-50",
        !active && "text-muted-foreground",
      )}
    >
      <FavoriteIcon active={active} />
    </button>
  );
}
