import Link from "next/link";
import { useId } from "react";

import { ContentImage } from "@/components/ContentImage";
import { LinkPendingSpinner } from "@/components/LinkPending";
import { FOCUS_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { Icon } from "@/components/ui/icon";
import { useFavoriteHeart } from "@/hooks/useFavoriteHeart";
import { formatMinutes } from "@/lib/dami/surfaceRules";
import { cn } from "@/lib/utils";
import { useMapStageStore } from "@/stores/mapStageStore";
import {
  type BasketItem,
  type BasketPriority,
  DEFAULT_PRIORITY,
  PRIORITY_LABELS,
  priorityOf,
} from "@/types/basket";

import { basketRowId } from "../_lib/basketFocus";
import { type StaySource, StayStepper } from "./StayStepper";
import { ChoiceChip } from "./TripConditions";

const PRIORITY_LEVELS: BasketPriority[] = ["MUST", "SHOULD", "OPTIONAL"];

const ACTION_CLASS = cn(
  SMALL_BUTTON_CLASS,
  "shadow-none aria-disabled:opacity-50",
);

interface BasketRowProps {
  number: number;
  item: BasketItem;
  // 머물기 시작하는 예상 시각. 하루를 넘기면 null이다.
  time: string | null;
  kmFromPrevious: number | null;
  stayMinutes: number;
  staySource: StaySource;
  isExpanded: boolean;
  // 비슷한 곳을 찾고 있는 줄. 하나를 찾는 동안 다른 줄도 막는다.
  replacing: "self" | "other" | null;
  onToggle: () => void;
  onRemove: () => void;
  onPriority: (priority: BasketPriority) => void;
  onStayStep: (dir: 1 | -1) => void;
  onStayRetry: () => void;
  onReplace: () => void;
  onToggleStart: () => void;
}

// 줄과 지도의 핀을 잇는다. 줄을 가리키면 핀이, 핀을 가리키거나 고르면 줄이 강조된다.
function usePinLink(id: string) {
  const isHot = useMapStageStore((s) => s.hotId === id);
  const isSelected = useMapStageStore((s) => s.selectedId === id);
  const hover = useMapStageStore((s) => s.hover);
  return {
    "data-pin-card": id,
    "data-lit": isHot || isSelected || undefined,
    "aria-current": isSelected || undefined,
    onPointerEnter: () => hover(id),
    onPointerLeave: () => hover(null),
    onFocus: () => hover(id),
    onBlur: () => hover(null),
  };
}

export function BasketRow({
  number,
  item,
  time,
  kmFromPrevious,
  stayMinutes,
  staySource,
  isExpanded,
  replacing,
  onToggle,
  onRemove,
  onPriority,
  onStayStep,
  onStayRetry,
  onReplace,
  onToggleStart,
}: BasketRowProps) {
  const { content, isStart } = item;
  const { id, name } = content;
  const panelId = useId();
  const pinLink = usePinLink(id);
  const priority = priorityOf(item);
  const summary = [
    isStart && "출발",
    priority !== DEFAULT_PRIORITY && PRIORITY_LABELS[priority],
    `${formatMinutes(stayMinutes)} 머물기`,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <li>
      {number > 1 && (
        <div className="grid grid-cols-[48px_minmax(0,1fr)] items-center gap-x-2">
          <span />
          <p className="ml-6 flex min-h-7 items-center border-l pl-9 text-[13px] text-muted-foreground tabular-nums">
            {/* 아주 가까운 곳이 0km로 보이지 않게 한다. */}
            {kmFromPrevious !== null &&
              `직선 약 ${Math.max(0.1, kmFromPrevious).toFixed(1)}km`}
          </p>
        </div>
      )}
      <div
        {...pinLink}
        className="grid grid-cols-[48px_minmax(0,1fr)_auto] items-start gap-x-2 rounded-md transition-shadow duration-150 data-[lit]:shadow-[inset_3px_0_0_0_var(--primary)] motion-reduce:transition-none"
      >
        <span className="pt-[18px] text-right text-[13px] leading-5 font-medium text-muted-foreground tabular-nums">
          {time ?? "–"}
        </span>
        <button
          id={basketRowId(id)}
          type="button"
          aria-expanded={isExpanded}
          aria-controls={isExpanded ? panelId : undefined}
          className={cn(
            FOCUS_CLASS,
            "flex min-h-14 min-w-0 items-center gap-3 rounded-md py-1 text-left transition-colors hover:bg-accent",
          )}
          onClick={onToggle}
        >
          <span className="relative size-12 flex-none overflow-hidden rounded-md">
            <ContentImage
              src={content.imageUrl}
              alt=""
              category={content.category}
              size="sm"
              sizes="48px"
            />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2 text-sm font-semibold">
              <span className="grid size-[22px] flex-none place-items-center rounded-full bg-primary text-xs text-primary-foreground tabular-nums">
                {number}
              </span>{" "}
              <span className="min-w-0 break-words">{name}</span>
            </span>{" "}
            <span className="mt-0.5 block text-[13px] leading-snug text-muted-foreground">
              {summary}
            </span>
          </span>
          <Icon
            name={isExpanded ? "chevron-up" : "chevron-down"}
            size={18}
            className="flex-none text-muted-foreground"
          />
        </button>
        <button
          type="button"
          aria-label={`${name} 바구니에서 빼기`}
          className={cn(
            FOCUS_CLASS,
            "mt-1.5 grid size-11 flex-none place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
          )}
          // 빼면 다음 줄이 같은 자리로 올라와, 두 번 누르면 다음 곳까지 빠진다.
          onClick={(event) => event.detail <= 1 && onRemove()}
        >
          <Icon name="close" size={16} />
        </button>
        {isExpanded && (
          <div
            id={panelId}
            className="col-span-2 col-start-2 flex flex-col gap-3 pt-2 pb-4"
          >
            {/* biome-ignore lint/a11y/useSemanticElements: 이름만 붙이는 버튼 묶음이라 fieldset의 모양이 필요 없다 */}
            <div
              role="group"
              aria-label={`${name} 우선순위`}
              className="flex flex-wrap gap-1.5"
            >
              {PRIORITY_LEVELS.map((level) => (
                <ChoiceChip
                  key={level}
                  label={PRIORITY_LABELS[level]}
                  isSelected={priority === level}
                  onPress={() => onPriority(level)}
                />
              ))}
            </div>
            <StayStepper
              name={name}
              minutes={stayMinutes}
              source={staySource}
              onStep={onStayStep}
              onRetry={onStayRetry}
            />
            <div className="flex flex-wrap gap-1.5">
              <Link
                href={`/contents/${encodeURIComponent(id)}`}
                aria-label={`${name} 자세히`}
                className={ACTION_CLASS}
              >
                자세히
                <LinkPendingSpinner />
              </Link>
              <FavoriteButton item={item} />
              {/* 분류를 모르면 다른 분류의 장소로 바뀔 수 있다. */}
              {content.category && content.category !== "FESTIVAL" && (
                <button
                  type="button"
                  aria-label={
                    replacing === "self"
                      ? `${name} 비슷한 곳 찾는 중`
                      : `${name} 비슷한 곳으로 바꾸기`
                  }
                  aria-disabled={replacing !== null || undefined}
                  className={ACTION_CLASS}
                  onClick={() => replacing === null && onReplace()}
                >
                  {replacing === "self"
                    ? "비슷한 곳 찾는 중"
                    : "비슷한 곳으로 바꾸기"}
                </button>
              )}
              <button
                type="button"
                aria-label={
                  isStart ? `${name} 출발 장소 해제` : `${name} 여기서 출발`
                }
                className={ACTION_CLASS}
                onClick={onToggleStart}
              >
                {isStart ? "출발 장소 해제" : "여기서 출발"}
              </button>
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

function FavoriteButton({ item: { content } }: { item: BasketItem }) {
  const { active, pending, toggle } = useFavoriteHeart(content);
  return (
    <button
      type="button"
      aria-label={`${content.name} 찜하기`}
      aria-pressed={active}
      aria-disabled={pending || undefined}
      className={cn(
        ACTION_CLASS,
        "aria-pressed:border-primary aria-pressed:text-primary",
      )}
      onClick={toggle}
    >
      <Icon
        name="heart"
        size={14}
        className={active ? undefined : "text-muted-foreground"}
      />
      찜
    </button>
  );
}
