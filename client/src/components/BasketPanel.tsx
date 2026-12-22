"use client";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import type { BasketItem, BasketPriority } from "@/types/basket";
import { PRIORITY_LABELS } from "@/types/basket";
import { CATEGORY_LABELS } from "@/types/content";

interface BasketPanelProps {
  items: BasketItem[];
  onRemove: (contentId: string) => void;
  onSetPriority: (contentId: string, priority: BasketPriority | null) => void;
  onClear: () => void;
  canGenerate: boolean;
  onGenerate: () => void;
}

const PRIORITY_LEVELS = ["MUST", "SHOULD", "OPTIONAL"] as const;

export function BasketPanel({
  items,
  onRemove,
  onSetPriority,
  onClear,
  canGenerate,
  onGenerate,
}: BasketPanelProps) {
  return (
    <div className="sticky top-[calc(var(--header-h)+20px)] flex max-h-[calc(100vh-var(--header-h)-46px)] flex-col rounded-[20px] border border-border bg-card p-5 shadow-[0_14px_34px_oklch(0.5_0.02_30/0.06)]">
      <div className="mb-3 flex shrink-0 items-center justify-between">
        <h2 className="flex items-center gap-1.5 font-semibold">
          <Icon name="bookmark" size={16} className="text-primary" />
          여행 바구니{" "}
          <span className="text-sm font-normal text-muted-foreground">
            {items.length}개
          </span>
        </h2>
        {items.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex min-h-11 items-center text-xs text-muted-foreground hover:text-destructive"
          >
            전체 비우기
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">
          담은 콘텐츠가 없습니다
        </p>
      ) : (
        // 담은 콘텐츠가 많아도 패널이 화면 밖으로 자라지 않게 목록만 내부
        // 스크롤한다 — 헤더와 "AI 일정 생성" 버튼은 항상 보이게 유지.
        // 4개 이상이면 3개가 온전히 보이는 높이로 고정해 그 안에서 스크롤한다.
        <ul
          className={cn(
            "flex min-h-0 flex-col gap-2.5 overflow-y-auto",
            items.length >= 4 && "max-h-[16rem] pr-1",
          )}
        >
          {items.map((item) => (
            <li
              key={item.content.id}
              className="rounded-lg bg-muted/50 px-3 py-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium leading-tight">
                    {item.content.name}
                  </p>
                  {item.content.category && (
                    <p className="text-[11px] leading-tight text-muted-foreground">
                      {CATEGORY_LABELS[item.content.category]}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onRemove(item.content.id)}
                  className="flex h-7 w-7 shrink-0 items-center justify-center text-muted-foreground hover:text-destructive"
                  aria-label={`${item.content.name} 삭제`}
                >
                  <Icon name="trash" size={14} />
                </button>
              </div>

              <div className="mt-1.5 flex gap-1">
                {PRIORITY_LEVELS.map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() =>
                      onSetPriority(
                        item.content.id,
                        item.priority === level ? null : level,
                      )
                    }
                    className={cn(
                      "flex min-h-7 flex-1 items-center justify-center rounded px-1 text-[10px] transition-colors",
                      item.priority === level
                        ? "bg-primary text-primary-foreground"
                        : "bg-muted text-muted-foreground hover:bg-muted/80",
                    )}
                  >
                    {PRIORITY_LABELS[level]}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-4 flex shrink-0 flex-col gap-2">
        <Button className="w-full" disabled={!canGenerate} onClick={onGenerate}>
          AI 일정 생성
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          {canGenerate
            ? "AI가 이동 거리를 고려해 배치합니다"
            : "2개 이상 담으면 일정을 만들 수 있어요"}
        </p>
      </div>
    </div>
  );
}
