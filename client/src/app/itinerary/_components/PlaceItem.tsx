"use client";

import {
  Alert02Icon,
  ArrowDown01Icon,
  ArrowUp01Icon,
  Cancel01Icon,
  PinIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type ReactNode, useState } from "react";

import { ContentImage } from "@/components/ContentImage";
import { FOCUS_CLASS } from "@/components/surfaceStyles";
import {
  formatIncline,
  formatTravelMinutes,
  stayMinutes,
} from "@/lib/itinerary";
import { cn } from "@/lib/utils";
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
  // 다음 장소까지의 이동("차로 20분 · 4.8km").
  leg?: string;
  isFirst?: boolean;
  isLast?: boolean;
  // 일정 생성 요청에 startContentId로 지정한 장소인지. 신규 생성 직후
  // 미리보기 화면에서만 안다(저장된 일정 재조회 경로는 원래 요청값을 모른다).
  isStartPoint?: boolean;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onRemove?: () => void;
  onTogglePinned?: () => void;
  onOpenReplacePicker?: () => void;
  // AI 추천(addedByAi) 배지를 저장 전 바로 지우는 전용 액션. 일반 삭제
  // (onRemove, 확인 단계 있음)와 별개로 미리보기(저장 전) 화면에서만 쓴다 —
  // 저장 후 화면은 이미 있는 삭제 버튼을 그대로 쓴다.
  onDismissAiSuggestion?: () => void;
}

const BADGE_CLASS =
  "inline-flex h-[22px] flex-none items-center gap-1 rounded-full bg-muted px-2 text-xs font-medium whitespace-nowrap";

const CONTROL_CLASS = `inline-flex h-8 min-w-8 flex-none items-center justify-center gap-1 rounded-md px-1.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-40 max-md:h-11 max-md:min-w-11 pointer-coarse:h-11 pointer-coarse:min-w-11 ${FOCUS_CLASS}`;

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
  onMoveUp,
  onMoveDown,
  onRemove,
  onTogglePinned,
  onOpenReplacePicker,
  onDismissAiSuggestion,
}: PlaceItemProps) {
  const [confirmingRemove, setConfirmingRemove] = useState(false);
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
    <li className="grid grid-cols-[46px_22px_minmax(0,1fr)] gap-x-2.5 md:grid-cols-[48px_22px_minmax(0,1fr)] md:gap-x-3.5">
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
        <span className="relative flex size-[22px] items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground ring-3 ring-background">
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
              <p className="text-[15px] leading-5 font-medium">{item.title}</p>
              {item.pinned && (
                <Badge>
                  <HugeiconsIcon icon={PinIcon} size={12} strokeWidth={2} />
                  고정
                </Badge>
              )}
              {isStartPoint && <Badge>출발</Badge>}
              {/* addedByAi/addedForRest는 동시에 true가 되지 않는다(서버 계약). */}
              {item.addedByAi &&
                (onDismissAiSuggestion ? (
                  <button
                    type="button"
                    onClick={onDismissAiSuggestion}
                    aria-label="AI 추천 삭제"
                    className={cn(
                      "group inline-flex items-center rounded-full max-md:-my-[11px] max-md:h-11 pointer-coarse:-my-[11px] pointer-coarse:h-11",
                      FOCUS_CLASS,
                    )}
                  >
                    <span
                      className={cn(
                        BADGE_CLASS,
                        "transition-colors group-hover:bg-border",
                      )}
                    >
                      AI 추천
                      <HugeiconsIcon
                        icon={Cancel01Icon}
                        size={12}
                        strokeWidth={2}
                      />
                    </span>
                  </button>
                ) : (
                  <Badge>AI 추천</Badge>
                ))}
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
          <div className="mt-1 -ml-2 flex flex-wrap items-center">
            <button
              type="button"
              disabled={isFirst}
              onClick={onMoveUp}
              aria-label="위로 이동"
              className={CONTROL_CLASS}
            >
              <HugeiconsIcon icon={ArrowUp01Icon} size={18} strokeWidth={2} />
            </button>
            <button
              type="button"
              disabled={isLast}
              onClick={onMoveDown}
              aria-label="아래로 이동"
              className={CONTROL_CLASS}
            >
              <HugeiconsIcon icon={ArrowDown01Icon} size={18} strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={onTogglePinned}
              aria-label={item.pinned ? "고정됨" : "고정"}
              aria-pressed={item.pinned}
              className={cn(
                CONTROL_CLASS,
                item.pinned && "bg-muted text-foreground",
              )}
            >
              <HugeiconsIcon icon={PinIcon} size={16} strokeWidth={2} />
            </button>
            <button
              type="button"
              onClick={onOpenReplacePicker}
              aria-label="대체 장소"
              className={CONTROL_CLASS}
            >
              대체
            </button>
            <button
              type="button"
              aria-label={confirmingRemove ? "정말 삭제?" : "삭제"}
              onClick={() => {
                if (confirmingRemove) {
                  onRemove?.();
                  setConfirmingRemove(false);
                } else {
                  setConfirmingRemove(true);
                }
              }}
              className={cn(
                CONTROL_CLASS,
                confirmingRemove &&
                  "bg-destructive/10 text-destructive hover:bg-destructive/15 hover:text-destructive",
              )}
            >
              <HugeiconsIcon icon={Cancel01Icon} size={16} strokeWidth={2} />
              {confirmingRemove && <span>삭제</span>}
            </button>
          </div>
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
