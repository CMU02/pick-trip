"use client";

import Link from "next/link";

import { ContentImage } from "@/components/ContentImage";
import { FavoriteIcon } from "@/components/FavoriteIcon";
import { FOCUS_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { Icon } from "@/components/ui/icon";
import { useFavoriteHeart } from "@/hooks/useFavoriteHeart";
import { cn } from "@/lib/utils";
import {
  type BasketItem,
  type BasketPriority,
  PRIORITY_LABELS,
  STAY_MINUTES_OPTIONS,
} from "@/types/basket";
import { CATEGORY_LABELS } from "@/types/content";
import { REGION_LABELS } from "@/types/region";

const PRIORITY_LEVELS = ["MUST", "SHOULD", "OPTIONAL"] as const;

const ICON_BUTTON = cn(
  SMALL_BUTTON_CLASS,
  "w-8 border-transparent bg-transparent px-0 shadow-none max-md:w-11 pointer-coarse:w-11",
);

interface BasketRowProps {
  number: number;
  item: BasketItem;
  onRemove: () => void;
  onSetPriority: (priority: BasketPriority | null) => void;
  onSetStayMinutes: (minutes: number | null) => void;
}

export function BasketRow({
  number,
  item,
  onRemove,
  onSetPriority,
  onSetStayMinutes,
}: BasketRowProps) {
  const { content } = item;
  const favorite = useFavoriteHeart(content);
  const meta = [
    content.category ? CATEGORY_LABELS[content.category] : null,
    REGION_LABELS[content.region] ?? content.region,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <li className="flex gap-3 px-4 py-5 @sm:px-6">
      <span className="mt-4 flex size-6 flex-none items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums">
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <div className="flex items-center gap-1">
          <Link
            href={`/contents/${content.id}`}
            className={cn(
              FOCUS_CLASS,
              "group flex min-w-0 flex-1 items-center gap-3 rounded-md",
            )}
          >
            <span className="relative h-14 w-14 flex-none overflow-hidden rounded-md bg-muted @sm:w-[72px]">
              <ContentImage
                src={content.imageUrl}
                alt=""
                category={content.category}
                size="sm"
                sizes="72px"
              />
            </span>
            <span className="min-w-0">
              <span className="block text-sm leading-5 font-medium break-keep group-hover:underline group-hover:underline-offset-4">
                {content.name}
              </span>
              <span className="block truncate text-[13px] leading-[18px] text-muted-foreground">
                {meta}
              </span>
            </span>
          </Link>
          <button
            type="button"
            aria-label={`${content.name} ${favorite.active ? "찜 해제" : "찜하기"}`}
            aria-pressed={favorite.active}
            onClick={favorite.toggle}
            disabled={favorite.pending}
            className={cn(ICON_BUTTON, "text-muted-foreground")}
          >
            <FavoriteIcon active={favorite.active} />
          </button>
          <button
            type="button"
            aria-label={`${content.name} 삭제`}
            title="빼기"
            onClick={onRemove}
            className={cn(ICON_BUTTON, "text-muted-foreground")}
          >
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className="flex items-center gap-2 text-[13px] text-muted-foreground">
            머무는 시간
            <select
              aria-label={`${content.name} 머무는 시간`}
              value={item.desiredStayMinutes ?? ""}
              onChange={(event) =>
                onSetStayMinutes(
                  event.target.value ? Number(event.target.value) : null,
                )
              }
              // 16px보다 작으면 iOS가 화면을 확대한다.
              className={cn(
                FOCUS_CLASS,
                "h-9 rounded-md border border-input bg-background px-2 text-base text-foreground shadow-xs max-md:h-11 md:text-sm pointer-coarse:h-11 pointer-coarse:text-base",
              )}
            >
              {STAY_MINUTES_OPTIONS.map((option) => (
                <option key={option.label} value={option.value ?? ""}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {/* biome-ignore lint/a11y/useSemanticElements: 이름만 붙이는 버튼 묶음이라 fieldset의 모양이 필요 없다 */}
          <div
            role="group"
            aria-label={`${content.name} 우선순위`}
            className="flex flex-wrap gap-1"
          >
            {PRIORITY_LEVELS.map((level) => {
              const isSelected = item.priority === level;
              return (
                <button
                  key={level}
                  type="button"
                  aria-pressed={isSelected}
                  // 고른 것을 다시 누르면 우선순위를 푼다.
                  onClick={() => onSetPriority(isSelected ? null : level)}
                  className={cn(
                    SMALL_BUTTON_CLASS,
                    isSelected && "border-foreground bg-accent font-semibold",
                  )}
                >
                  {PRIORITY_LABELS[level]}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </li>
  );
}
