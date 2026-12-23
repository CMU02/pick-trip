"use client";

import { FavoriteIcon } from "@/components/FavoriteIcon";
import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { useBasket } from "@/hooks/useBasket";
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
  const { items: basketItems, add, remove } = useBasket();

  // isInBasket(id) 같은 스토어 함수를 렌더 중 직접 호출하면 React Compiler가
  // 이를 순수 함수로 오인해 메모이제이션한다(함수 참조와 content.id가 그대로라 재계산을 건너뜀).
  // items 배열을 직접 구독해 파생값을 계산해야 상태 변경 시 재렌더/재계산이 보장된다.
  const inBasket = basketItems.some((item) => item.content.id === content.id);

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        aria-pressed={inBasket}
        onClick={() => (inBasket ? remove(content.id) : add(content))}
        className={cn(
          SMALL_BUTTON_CLASS,
          "min-w-0 flex-1 px-2",
          inBasket && "border-transparent bg-muted shadow-none hover:bg-border",
        )}
      >
        {inBasket ? "담았어요" : "담기"}
      </button>
      {hasFavorite && <FavoriteButton content={content} />}
    </div>
  );
}

function FavoriteButton({ content }: { content: Content }) {
  const { active, toggle, pending } = useFavoriteHeart(content);

  return (
    <button
      type="button"
      aria-label={active ? "찜 해제" : "찜하기"}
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
