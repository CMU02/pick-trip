"use client";

import {
  Alert02Icon,
  ArrowDown01Icon,
  ArrowUp01Icon,
  Cancel01Icon,
  PinIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import { type ReactNode, type RefObject, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { ContentImage } from "@/components/ContentImage";
import { LinkPendingSpinner } from "@/components/LinkPending";
import { FOCUS_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { withEulReul } from "@/lib/dami/surfaceRules";
import {
  formatIncline,
  formatTravelMinutes,
  stayMinutes,
} from "@/lib/itinerary";
import { cn } from "@/lib/utils";
import { useMapStageStore } from "@/stores/mapStageStore";
import { CATEGORY_LABELS } from "@/types/content";
import type { Item } from "@/types/itinerary";
import type { ItemPlace } from "../_lib/useItemPlaces";

interface PlaceItemProps {
  item: Item;
  // 그 날의 몇 번째 장소인지(1부터). item.order는 서버가 1부터, 웹의 편집이 0부터
  // 매겨 기준이 섞이므로 표시에는 쓰지 않는다.
  number: number;
  // 사진과 분류. 아직 모르거나 조회하지 못하면 없다.
  place?: ItemPlace;
  // 다음 장소까지의 이동("차로 20분 · 4.8km", "직선 약 3.2km").
  leg?: string;
  isFirst?: boolean;
  isLast?: boolean;
  // 일정 생성 요청에 startContentId로 지정한 장소인지. 신규 생성 직후
  // 미리보기 화면에서만 안다(저장된 일정 재조회 경로는 원래 요청값을 모른다).
  isStartPoint?: boolean;
  // 이어지는 지도의 핀과 함께 강조할지. 자기 지도를 그리는 화면에서는 끈다.
  isMapLinked?: boolean;
  // 저장하는 동안 고치는 버튼을 막는다.
  isDisabled?: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onRemove?: () => void;
  onTogglePinned?: () => void;
  onOpenReplacePicker?: () => void;
}

const BADGE_CLASS =
  "inline-flex h-[22px] flex-none items-center gap-1 rounded-full bg-muted px-2 text-xs font-medium whitespace-nowrap";

const CONTROL_CLASS = `inline-flex h-8 min-w-8 flex-none items-center justify-center gap-1 rounded-md px-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40 max-md:h-11 max-md:min-w-11 pointer-coarse:h-11 pointer-coarse:min-w-11 ${FOCUS_CLASS}`;

// 줄을 가리키면 핀이, 핀을 가리키거나 고르면 줄이 강조된다.
function usePinLink(itemId: string, isMapLinked: boolean) {
  const isHot = useMapStageStore((s) => s.hotId === itemId);
  const isSelected = useMapStageStore((s) => s.selectedId === itemId);
  const hover = useMapStageStore((s) => s.hover);
  if (!isMapLinked) return {};
  return {
    "data-pin-card": itemId,
    "data-lit": isHot || isSelected || undefined,
    "aria-current": isSelected || undefined,
    onPointerEnter: () => hover(itemId),
    onPointerLeave: () => hover(null),
    onFocus: () => hover(itemId),
    onBlur: () => hover(null),
  };
}

function Badge({ children }: { children: ReactNode }) {
  return <span className={BADGE_CLASS}>{children}</span>;
}

// 시간표의 한 곳. 시각 · 번호와 세로선 · 장소를 나란히 놓고, 다음 장소까지의
// 이동도 같은 줄 안에 두어 세로선이 끊기지 않게 한다.
export function PlaceItem({
  item,
  number,
  place,
  leg,
  isFirst,
  isLast,
  isStartPoint,
  isMapLinked = false,
  isDisabled = false,
  onMoveUp,
  onMoveDown,
  onRemove,
  onTogglePinned,
  onOpenReplacePicker,
}: PlaceItemProps) {
  const pinLink = usePinLink(item.itemId, isMapLinked);
  const editable = Boolean(
    onMoveUp || onMoveDown || onRemove || onTogglePinned || onOpenReplacePicker,
  );
  const stayLabel = formatTravelMinutes(
    stayMinutes(item.startTime, item.endTime),
  );
  const inclineLabel = formatIncline(
    item.inclinePenaltyMinutes,
    item.elevationGainMeters,
  );
  const meta = [
    place?.category && CATEGORY_LABELS[place.category],
    stayLabel && `${stayLabel} 머물기`,
  ].filter(Boolean);
  const notes = item.notes ?? [];

  return (
    <li
      {...pinLink}
      data-testid="place"
      className="-ml-3 grid grid-cols-[46px_22px_minmax(0,1fr)] gap-x-2.5 rounded-md pl-3 transition-shadow duration-150 motion-reduce:transition-none data-[lit]:shadow-[inset_3px_0_0_0_var(--primary)] @md:grid-cols-[48px_22px_minmax(0,1fr)] @md:gap-x-3.5"
    >
      {/* 방문 시각이 없어도 열은 항상 유지해 시간표 정렬이 흐트러지지 않게 한다. */}
      <div className="pt-[18px] text-[15px] leading-5 whitespace-nowrap tabular-nums">
        {item.startTime ? (
          <>
            <p className="font-semibold">{item.startTime}</p>
            {item.endTime && (
              <p className="text-xs leading-4 text-muted-foreground">
                {item.endTime}
              </p>
            )}
          </>
        ) : (
          <p aria-hidden="true" className="text-center text-muted-foreground">
            ·
          </p>
        )}
      </div>

      <div className="relative flex justify-center pt-[17px]">
        {!(isFirst && isLast) && (
          <span
            aria-hidden="true"
            className={cn(
              "absolute left-1/2 w-0.5 -translate-x-1/2 bg-foreground",
              isFirst ? "top-7" : "top-0",
              isLast ? "h-7" : "bottom-0",
            )}
          />
        )}
        <span
          data-testid="place-number"
          className="relative flex size-[22px] items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground ring-3 ring-background"
        >
          {number}
        </span>
      </div>

      <div className={cn("min-w-0", !isLast && !leg && "pb-6")}>
        <div className="flex items-center gap-3">
          <span className="relative h-14 w-[72px] flex-none overflow-hidden rounded-md bg-muted">
            <ContentImage
              src={place?.imageUrl}
              alt=""
              category={place?.category}
              size="sm"
              sizes="72px"
            />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1">
              <Link
                href={`/contents/${encodeURIComponent(item.contentId)}`}
                className={cn(
                  "inline-flex min-w-0 items-center rounded-sm text-[15px] leading-5 font-medium underline-offset-4 hover:underline max-md:min-h-11 pointer-coarse:min-h-11",
                  FOCUS_CLASS,
                )}
              >
                {item.title}
                <LinkPendingSpinner />
              </Link>
              {item.pinned && (
                <Badge>
                  <HugeiconsIcon icon={PinIcon} size={12} strokeWidth={2} />
                  고정
                </Badge>
              )}
              {isStartPoint && <Badge>출발</Badge>}
              {/* addedByAi/addedForRest는 동시에 true가 되지 않는다(서버 계약). */}
              {item.addedByAi && <Badge>AI 추천</Badge>}
              {item.addedForRest && <Badge>휴식</Badge>}
            </div>
            {meta.length > 0 && (
              <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">
                {meta.join(" · ")}
              </p>
            )}
          </div>
        </div>

        {inclineLabel && (
          <p className="mt-2 text-[13px] leading-5 text-muted-foreground">
            {inclineLabel}
          </p>
        )}

        {item.reason && (
          <p className="mt-2 text-[13px] leading-5 text-muted-foreground">
            {item.reason}
          </p>
        )}

        {notes.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1.5">
            {notes.map((note) => (
              <li
                key={note}
                className="flex items-start gap-2 rounded-md bg-muted px-3 py-2 text-[13px] leading-5"
              >
                <HugeiconsIcon
                  icon={Alert02Icon}
                  size={14}
                  strokeWidth={2}
                  className="mt-[3px] flex-none"
                />
                <span className="min-w-0">{note}</span>
              </li>
            ))}
          </ul>
        )}

        {editable && (
          <PlaceControls
            title={item.title}
            isPinned={item.pinned}
            isFirst={isFirst}
            isLast={isLast}
            isDisabled={isDisabled}
            onMoveUp={onMoveUp}
            onMoveDown={onMoveDown}
            onRemove={onRemove}
            onTogglePinned={onTogglePinned}
            onOpenReplacePicker={onOpenReplacePicker}
          />
        )}

        {leg && (
          <p className="flex min-h-[46px] items-center text-[13px] leading-5 text-muted-foreground">
            {leg}
          </p>
        )}
      </div>
    </li>
  );
}

interface PlaceControlsProps
  extends Pick<
    PlaceItemProps,
    | "isFirst"
    | "isLast"
    | "isDisabled"
    | "onMoveUp"
    | "onMoveDown"
    | "onRemove"
    | "onTogglePinned"
    | "onOpenReplacePicker"
  > {
  title: string;
  isPinned: boolean;
}

// 같은 버튼이 줄마다 되풀이되므로 이름에 장소를 넣는다.
function PlaceControls({
  title,
  isPinned,
  isFirst,
  isLast,
  isDisabled,
  onMoveUp,
  onMoveDown,
  onRemove,
  onTogglePinned,
  onOpenReplacePicker,
}: PlaceControlsProps) {
  const [isAsking, setIsAsking] = useState(false);
  const questionId = useId();
  const upRef = useRef<HTMLButtonElement>(null);
  const downRef = useRef<HTMLButtonElement>(null);
  const removeRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  // 끝에 닿으면 누른 버튼이 꺼져 초점을 잃는다.
  function handleMove(
    move: (() => void) | undefined,
    pressed: RefObject<HTMLButtonElement | null>,
    opposite: RefObject<HTMLButtonElement | null>,
  ) {
    flushSync(() => move?.());
    if (pressed.current?.disabled) opposite.current?.focus();
  }

  function setAsking(next: boolean) {
    flushSync(() => setIsAsking(next));
    (next ? cancelRef : removeRef).current?.focus();
  }

  if (isAsking) {
    return (
      // 묻는 말을 버튼이 있던 자리에 두어, 연달아 눌러도 빼기가 눌리지 않게 한다.
      // biome-ignore lint/a11y/useSemanticElements: 이름만 붙이는 버튼 묶음이라 fieldset의 모양이 필요 없다
      <div role="group" aria-labelledby={questionId} className="mt-1">
        <p
          id={questionId}
          className="flex min-h-8 items-center text-sm leading-5 max-md:min-h-11 pointer-coarse:min-h-11"
        >
          {withEulReul(title)} 일정에서 뺄까요?
        </p>
        <div className="mt-1 flex gap-2">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => setAsking(false)}
            className={SMALL_BUTTON_CLASS}
          >
            취소
          </button>
          <button
            type="button"
            disabled={isDisabled}
            onClick={onRemove}
            className={cn(
              SMALL_BUTTON_CLASS,
              "text-destructive disabled:opacity-50",
            )}
          >
            빼기
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mt-1 -ml-2 flex flex-wrap items-center">
      <button
        ref={upRef}
        type="button"
        disabled={isDisabled || isFirst}
        onClick={() => handleMove(onMoveUp, upRef, downRef)}
        aria-label={`${title} 위로 옮기기`}
        className={CONTROL_CLASS}
      >
        <HugeiconsIcon icon={ArrowUp01Icon} size={18} strokeWidth={2} />
      </button>
      <button
        ref={downRef}
        type="button"
        disabled={isDisabled || isLast}
        onClick={() => handleMove(onMoveDown, downRef, upRef)}
        aria-label={`${title} 아래로 옮기기`}
        className={CONTROL_CLASS}
      >
        <HugeiconsIcon icon={ArrowDown01Icon} size={18} strokeWidth={2} />
      </button>
      <button
        type="button"
        disabled={isDisabled}
        onClick={onTogglePinned}
        aria-label={`${title} 고정`}
        aria-pressed={isPinned}
        className={cn(CONTROL_CLASS, isPinned && "bg-muted text-foreground")}
      >
        <HugeiconsIcon icon={PinIcon} size={16} strokeWidth={2} />
      </button>
      <button
        type="button"
        disabled={isDisabled}
        onClick={onOpenReplacePicker}
        aria-label={`${title} 다른 곳으로 바꾸기`}
        className={CONTROL_CLASS}
      >
        바꾸기
      </button>
      <button
        ref={removeRef}
        type="button"
        disabled={isDisabled}
        onClick={() => setAsking(true)}
        aria-label={`${title} 일정에서 빼기`}
        className={CONTROL_CLASS}
      >
        <HugeiconsIcon icon={Cancel01Icon} size={16} strokeWidth={2} />
      </button>
    </div>
  );
}
