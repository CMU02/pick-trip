import Link from "next/link";

import { LinkPendingSpinner } from "@/components/LinkPending";
import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import {
  type BasketItem,
  type BasketPriority,
  PRIORITY_LABELS,
} from "@/types/basket";

const PRIORITY_LEVELS = ["MUST", "SHOULD", "OPTIONAL"] as const;

// 오른쪽 카드는 lg부터, 서랍은 그보다 좁을 때만 보인다. 서랍에서는 44px로 누른다.
const TOUCH = "max-lg:h-11 pointer-coarse:h-11";

interface BasketListProps {
  items: BasketItem[];
  onRemove: (contentId: string) => void;
  onSetPriority: (contentId: string, priority: BasketPriority | null) => void;
  className?: string;
}

/** 담은 곳 목록. 번호는 지도의 핀 번호와 같다. */
export function BasketList({
  items,
  onRemove,
  onSetPriority,
  className,
}: BasketListProps) {
  return (
    <ol className={cn("min-h-0 overflow-y-auto overscroll-contain", className)}>
      {items.map(({ content, priority }, index) => (
        <li key={content.id} className="py-1.5">
          <div className="flex items-center gap-3">
            <span className="flex size-[22px] flex-none items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground tabular-nums">
              {index + 1}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {content.name}
            </span>
            <button
              type="button"
              onClick={() => onRemove(content.id)}
              aria-label={`${content.name} 삭제`}
              className={cn(
                FOCUS_CLASS,
                TOUCH,
                "-mr-1.5 flex h-7 w-7 flex-none items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:-outline-offset-2 max-lg:-mr-3 max-lg:w-11 pointer-coarse:-mr-3 pointer-coarse:w-11",
              )}
            >
              <Icon name="close" size={16} />
            </button>
          </div>
          {/* biome-ignore lint/a11y/useSemanticElements: 이름만 붙이는 버튼 묶음이라 fieldset의 모양이 필요 없다 */}
          <div
            role="group"
            aria-label={`${content.name} 우선순위`}
            className="mt-0.5 flex gap-1 pl-[26px]"
          >
            {PRIORITY_LEVELS.map((level) => {
              const isSelected = priority === level;
              return (
                <button
                  key={level}
                  type="button"
                  aria-pressed={isSelected}
                  // 고른 것을 다시 누르면 우선순위를 푼다.
                  onClick={() =>
                    onSetPriority(content.id, isSelected ? null : level)
                  }
                  className={cn(
                    FOCUS_CLASS,
                    TOUCH,
                    "h-7 rounded-md border border-transparent px-2 text-xs whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted focus-visible:-outline-offset-2",
                    isSelected &&
                      "border-ring bg-muted font-semibold text-foreground",
                  )}
                >
                  {PRIORITY_LABELS[level]}
                </button>
              );
            })}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** 바구니 머리에 두는 개수. */
export function BasketCount({ count }: { count: number }) {
  return (
    <span className="rounded-full bg-muted px-2 text-xs leading-[22px] font-medium whitespace-nowrap tabular-nums">
      {count}곳
    </span>
  );
}

export function ClearButton({ onClear }: { onClear: () => void }) {
  return (
    <button
      type="button"
      onClick={onClear}
      className={cn(
        FOCUS_CLASS,
        TOUCH,
        "-mr-2 ml-auto h-8 flex-none rounded-md px-2 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
      )}
    >
      전체 비우기
    </button>
  );
}

interface BasketActionProps {
  canGenerate: boolean;
  /** 없으면 일정을 만드는 대신 바구니 화면으로 보낸다. */
  onGenerate?: () => void;
}

/** 바구니의 주된 버튼. */
export function BasketAction({ canGenerate, onGenerate }: BasketActionProps) {
  if (!onGenerate) {
    return (
      <Button asChild className="w-full">
        <Link href="/basket">
          바구니 보기
          <LinkPendingSpinner />
        </Link>
      </Button>
    );
  }
  return (
    <>
      <Button className="w-full" disabled={!canGenerate} onClick={onGenerate}>
        AI 일정 생성
      </Button>
      {!canGenerate && (
        <p className="mt-2 text-center text-[13px] leading-[18px] text-muted-foreground">
          2곳 이상 담으면 일정을 만들 수 있어요
        </p>
      )}
    </>
  );
}

export function basketNote(count: number): string {
  return count > 0
    ? "이동 시간은 일정을 만들 때 계산해요."
    : "마음에 드는 곳을 담으면 여기에 모여요.";
}
