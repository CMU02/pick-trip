"use client";

import { Add01Icon, Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import { useState } from "react";

import { ContentImage } from "@/components/ContentImage";
import { PAGE_CLASS, PageHeading } from "@/components/PageHeading";
import {
  CARD_CLASS,
  FOCUS_CLASS,
  SMALL_BUTTON_CLASS,
} from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { useBasket } from "@/hooks/useBasket";
import { formatDuration } from "@/lib/itinerary";
import { cn } from "@/lib/utils";
import type { BasketItem, BasketPriority } from "@/types/basket";
import { STAY_MINUTES_OPTIONS } from "@/types/basket";
import { CATEGORY_LABELS } from "@/types/content";
import {
  ALL_TRAVEL_MODES,
  DAY_START_TIME_MAX,
  DAY_START_TIME_MIN,
  type ItineraryGenerateMode,
  type ItineraryGenerateRequest,
} from "@/types/itinerary";
import { REGION_LABELS, type Region } from "@/types/region";
import {
  COMPANION_CONDITION_LABELS,
  type CompanionCondition,
} from "@/types/travel-condition";

import { buildDayStartTimeOptions } from "../_lib/dayStartTime";
import { ErrorState } from "./ErrorState";

interface PreGenerateViewProps {
  // /itinerary 쿼리 파라미터 원본 문자열 (ItineraryClient가 받은 그대로).
  regions: string;
  startDate: string;
  nights: string;
  companions: string;
  // 옵션을 하나도 안 바꿨으면 undefined — 기존과 완전히 같은 요청(자동차
  // 단일안)을 보낸다.
  onGenerate: (options?: ItineraryGenerateRequest) => void;
  error?: { message: string; traceId?: string } | null;
}

const MODE_OPTIONS: {
  value: ItineraryGenerateMode;
  label: string;
  desc: string;
}[] = [
  {
    value: "STRICT",
    label: "담은 콘텐츠만",
    desc: "바구니에 담은 곳만으로 만들어요",
  },
  {
    value: "AUGMENT",
    label: "AI 추천 장소도 추가",
    desc: "같은 지역의 다른 곳을 AI가 더 제안해요",
  },
];

const DEFAULT_MODE: ItineraryGenerateMode = "STRICT";

// 서버 기본값과 동일. select에 별도 "AI 기본" 표시 없이 이 시각 자체를
// 선택지에 넣어 보여준다 — 이 값을 고르면 dayStartTimes에서 뺀다(기존과 동일).
const DEFAULT_DAY_START_TIME = "09:00";

// v3: dayStartTimes 입력 UI가 고를 수 있는 선택지. DAY_START_TIME_MIN~MAX
// 밖은 서버가 400으로 거절하므로, 선택지 자체를 그 범위(30분 간격)로 막는다.
const DAY_START_TIME_OPTIONS = buildDayStartTimeOptions(
  DAY_START_TIME_MIN,
  DAY_START_TIME_MAX,
);

// mode/startContentId/dayStartTimes는 기본값과 다를 때만 싣지만, travelModes는
// 항상 전체를 싣는다 — 그래야 결과 화면에 안 선택 카드가 항상 뜬다.
function buildGenerateOptions(
  mode: ItineraryGenerateMode,
  startContentId: string,
  dayCount: number,
  dayStartTimeOverrides: Record<number, string>,
): ItineraryGenerateRequest {
  const options: ItineraryGenerateRequest = { travelModes: ALL_TRAVEL_MODES };
  if (mode !== DEFAULT_MODE) options.mode = mode;
  if (startContentId) options.startContentId = startContentId;
  if (Object.keys(dayStartTimeOverrides).length > 0) {
    options.dayStartTimes = Array.from(
      { length: dayCount },
      (_, i) => dayStartTimeOverrides[i] ?? null,
    );
  }
  return options;
}

// 스펙 §8: 쿼리가 비었을 때 `NaN월 NaN일`이 나오던 문제를 막는다.
function formatStartDate(value: string): string | null {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return null;
  const weekday = ["일", "월", "화", "수", "목", "금", "토"][date.getDay()];
  return `${date.getMonth() + 1}월 ${date.getDate()}일 (${weekday})`;
}

const PRIORITY_GROUPS: {
  key: BasketPriority;
  label: string;
  desc: string;
}[] = [
  { key: "MUST", label: "꼭 가기", desc: "일정에 반드시 넣어요" },
  { key: "SHOULD", label: "가면 좋음", desc: "여유가 있으면 넣어요" },
  { key: "OPTIONAL", label: "선택", desc: "동선이 맞을 때만 넣어요" },
];

// 우선순위 미지정(null)은 가장 느슨한 OPTIONAL 그룹으로 묶는다.
function groupKey(priority: BasketPriority | null): BasketPriority {
  return priority ?? "OPTIONAL";
}

const SELECT_CLASS = `h-9 rounded-md border border-input bg-background px-2.5 text-base shadow-xs max-md:h-11 md:text-sm pointer-coarse:h-11 ${FOCUS_CLASS}`;

export function PreGenerateView({
  regions,
  startDate,
  nights,
  companions,
  onGenerate,
  error,
}: PreGenerateViewProps) {
  const { items, hydrated, remove, setStayMinutes } = useBasket();

  // 일정 생성 옵션. mode/startContentId는 서버 기본값과 동일하게 시작한다.
  // 이동수단은 사용자가 고르지 않고 항상 전체를 요청한다(ALL_TRAVEL_MODES).
  const [mode, setMode] = useState<ItineraryGenerateMode>(DEFAULT_MODE);
  const [startContentId, setStartContentId] = useState("");
  // v3: 일차 인덱스(0-based) → "HH:mm". 바꾼 일차만 담는다 — 비어 있으면
  // dayStartTimes 자체를 생략해 기존과 동일한(전부 09:00) 요청을 보낸다.
  const [dayStartTimeOverrides, setDayStartTimeOverrides] = useState<
    Record<number, string>
  >({});
  // 고른 시작 장소가 바구니에서 지워지면 select state는 그대로 남는다
  // (버그였다). 매 렌더 바구니와 대조해 사라진 값은 없는 셈 치고
  // "AI가 자동으로 정함"으로 되돌린다 — 별도 effect 없이 파생값으로 처리한다.
  const validStartContentId = items.some(
    (item) => item.content.id === startContentId,
  )
    ? startContentId
    : "";

  const parsedNights = Number(nights) || 0;
  const dayCount = parsedNights + 1;
  // dayCount를 넘는 일차의 override는 화면에서 이미 안 보이지만, nights
  // 조건을 줄인 뒤 없이 요청을 만들 때 배열이 실제 일차 수와 어긋나지
  // 않도록 여기서도 한 번 걸러낸다.
  const validDayStartTimeOverrides = Object.fromEntries(
    Object.entries(dayStartTimeOverrides).filter(
      ([dayIndex]) => Number(dayIndex) < dayCount,
    ),
  );

  function handleGenerateClick() {
    onGenerate(
      buildGenerateOptions(
        mode,
        validStartContentId,
        dayCount,
        validDayStartTimeOverrides,
      ),
    );
  }

  const parsedRegions = regions.split(",").filter(Boolean) as Region[];
  const parsedCompanions = companions
    .split(",")
    .filter(Boolean) as CompanionCondition[];

  const regionLabel = parsedRegions.length
    ? parsedRegions.map((r) => REGION_LABELS[r] ?? r).join(", ")
    : null;
  const dateLabel = formatStartDate(startDate);
  const durationLabel =
    startDate || parsedNights ? formatDuration(parsedNights) : null;
  const companionLabel = parsedCompanions.length
    ? parsedCompanions.map((c) => COMPANION_CONDITION_LABELS[c]).join(", ")
    : "없음";

  const perDay = Math.max(1, Math.round(items.length / dayCount));
  const canGenerate =
    regionLabel !== null && dateLabel !== null && items.length >= 2;

  const query = new URLSearchParams();
  if (regions) query.set("regions", regions);
  if (startDate) query.set("startDate", startDate);
  query.set("nights", nights || "0");
  if (companions) query.set("companions", companions);
  const qs = query.toString();
  const conditionsHref = `/select/conditions?${qs}`;
  const contentsHref = `/contents?${qs}`;

  const groups = PRIORITY_GROUPS.map((group) => ({
    ...group,
    entries: items.filter((i) => groupKey(i.priority) === group.key),
  })).filter((group) => group.entries.length > 0);

  // 화면에 보이는 순서대로 매긴다. 실제 방문 순서는 AI가 다시 정한다.
  const numberById = new Map(
    groups
      .flatMap((group) => group.entries)
      .map((entry, index) => [entry.content.id, index + 1]),
  );

  const conditionRows: { label: string; value: string | null }[] = [
    { label: "지역", value: regionLabel },
    { label: "출발일", value: dateLabel },
    { label: "기간", value: durationLabel },
    { label: "동행 조건", value: companionLabel },
    {
      label: "예상 규모",
      // 바구니를 읽기 전에는 비었다고 말하지 않고 비워 둔다.
      value: !hydrated
        ? ""
        : items.length > 0
          ? `${dayCount}일 동안 ${items.length}곳${dayCount > 1 ? `, 하루 ${perDay}곳쯤` : ""}`
          : "담은 곳이 없어요",
    },
  ];

  return (
    <div className={PAGE_CLASS}>
      <PageHeading
        title={
          items.length > 0
            ? `담은 ${items.length}곳으로 일정 만들기`
            : "일정 만들기"
        }
        description="이동 거리와 운영 시간, 식사 시간을 보고 AI가 순서를 정해요."
      />

      {error && (
        <div className="mt-6">
          <ErrorState
            message={error.message}
            traceId={error.traceId}
            onRetry={handleGenerateClick}
          />
        </div>
      )}

      <div className="mt-8 grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_348px] lg:gap-8">
        <div className="flex min-w-0 flex-col gap-6">
          <section aria-labelledby="basket-title" className={CARD_CLASS}>
            <div className="border-b border-border px-5 py-4 md:px-6 md:py-5">
              <h2
                id="basket-title"
                className="text-base leading-6 font-semibold"
              >
                담은 곳
              </h2>
              <p className="text-sm leading-5 text-muted-foreground">
                머무는 시간을 정하면 거기에 맞춰 짜요
              </p>
            </div>

            {!hydrated ? (
              // 저장소를 읽기 전에 비었다고 말하지 않는다.
              <div className="h-40" />
            ) : items.length === 0 ? (
              <p className="px-5 py-12 text-center text-[15px] text-muted-foreground">
                아직 담은 곳이 없어요
              </p>
            ) : (
              groups.map((group, index) => (
                <div
                  key={group.key}
                  className={cn(
                    "px-5 pt-4 pb-1 md:px-6",
                    index > 0 && "border-t border-border",
                  )}
                >
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <h3 className="text-sm leading-5 font-medium">
                      {group.label}
                    </h3>
                    <p className="text-[13px] leading-5 text-muted-foreground">
                      {group.desc}
                    </p>
                  </div>
                  <ul className="divide-y divide-border">
                    {group.entries.map((entry) => (
                      <BasketRow
                        key={entry.content.id}
                        entry={entry}
                        number={numberById.get(entry.content.id) ?? 0}
                        onRemove={() => remove(entry.content.id)}
                        onSetStayMinutes={(minutes) =>
                          setStayMinutes(entry.content.id, minutes)
                        }
                      />
                    ))}
                  </ul>
                </div>
              ))
            )}

            <div className="border-t border-border bg-muted/50 px-5 py-4 md:px-6">
              <Link href={contentsHref} className={SMALL_BUTTON_CLASS}>
                <HugeiconsIcon icon={Add01Icon} size={14} strokeWidth={2} />
                콘텐츠 더 담기
              </Link>
            </div>
          </section>

          <section
            aria-labelledby="options-title"
            className={cn(CARD_CLASS, "px-5 pt-4 pb-5 md:px-6 md:pt-5 md:pb-6")}
          >
            <h2
              id="options-title"
              className="text-base leading-6 font-semibold"
            >
              만드는 방식
            </h2>

            <fieldset className="mt-3">
              <legend className="text-sm leading-5 font-medium">
                구성 방식
              </legend>
              <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {MODE_OPTIONS.map((option) => {
                  const selected = mode === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setMode(option.value)}
                      className={cn(
                        "flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-left transition-colors",
                        FOCUS_CLASS,
                        selected
                          ? "border-foreground bg-accent"
                          : "border-input hover:bg-accent",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn(
                          "mt-0.5 size-4 flex-none rounded-full border bg-background",
                          selected
                            ? "border-[5px] border-foreground"
                            : "border-input",
                        )}
                      />
                      <span className="min-w-0">
                        <span className="block text-sm leading-5 font-medium">
                          {option.label}
                        </span>
                        <span className="block text-[13px] leading-[18px] text-muted-foreground">
                          {option.desc}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>

            {items.length > 0 && (
              <div className="mt-5 flex flex-col gap-2 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
                <label
                  htmlFor="start-content-id"
                  className="flex-none text-sm leading-5 font-medium"
                >
                  시작 장소
                </label>
                <select
                  id="start-content-id"
                  value={validStartContentId}
                  onChange={(e) => setStartContentId(e.target.value)}
                  className={cn(SELECT_CLASS, "w-full min-w-0 sm:w-72")}
                >
                  <option value="">AI가 자동으로 정함</option>
                  {items.map((item) => (
                    <option key={item.content.id} value={item.content.id}>
                      {item.content.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <fieldset className="mt-5 border-t border-border pt-5">
              {/* 테두리 위에 걸치는 legend의 기본 배치를 끈다. */}
              <legend className="float-left w-full text-sm leading-5 font-medium">
                일차별 시작 시각
              </legend>
              <div className="clear-both grid grid-cols-1 gap-x-6 gap-y-2 pt-2 sm:grid-cols-2">
                {Array.from({ length: dayCount }, (_, dayIndex) => (
                  <div
                    // biome-ignore lint/suspicious/noArrayIndexKey: 일차는 dayIndex 자체가 식별자이자 표시값
                    key={dayIndex}
                    className="flex items-center justify-between gap-3"
                  >
                    <label
                      htmlFor={`day-start-time-${dayIndex}`}
                      className="text-sm leading-5 text-muted-foreground"
                    >
                      {dayIndex + 1}일차
                    </label>
                    <select
                      id={`day-start-time-${dayIndex}`}
                      value={
                        dayStartTimeOverrides[dayIndex] ??
                        DEFAULT_DAY_START_TIME
                      }
                      onChange={(e) => {
                        const { value } = e.target;
                        setDayStartTimeOverrides((prev) => {
                          if (value === DEFAULT_DAY_START_TIME) {
                            const { [dayIndex]: _removed, ...rest } = prev;
                            return rest;
                          }
                          return { ...prev, [dayIndex]: value };
                        });
                      }}
                      className={cn(SELECT_CLASS, "w-28 tabular-nums")}
                    >
                      {DAY_START_TIME_OPTIONS.map((time) => (
                        <option key={time} value={time}>
                          {time}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </fieldset>
          </section>
        </div>

        <section
          aria-labelledby="conditions-title"
          className={cn(
            CARD_CLASS,
            "lg:sticky lg:top-[calc(var(--header-h)+24px)]",
          )}
        >
          <div className="px-5 pt-4 pb-2 md:px-6 md:pt-5">
            <div className="flex items-center justify-between gap-3">
              <h2
                id="conditions-title"
                className="text-base leading-6 font-semibold"
              >
                여행 조건
              </h2>
              <Link
                href={conditionsHref}
                aria-label="여행 조건 바꾸기"
                className={SMALL_BUTTON_CLASS}
              >
                바꾸기
              </Link>
            </div>
            <dl className="mt-2 divide-y divide-border text-sm leading-5">
              {conditionRows.map((row) => (
                <div
                  key={row.label}
                  className="flex justify-between gap-4 py-3"
                >
                  <dt className="flex-none text-muted-foreground">
                    {row.label}
                  </dt>
                  <dd className="text-right font-medium">
                    {row.value ?? (
                      <Link
                        href={conditionsHref}
                        className={cn(
                          "text-primary underline underline-offset-4",
                          FOCUS_CLASS,
                        )}
                      >
                        골라 주세요
                      </Link>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="border-t border-border bg-muted/50 px-5 py-4 md:px-6">
            <Button
              className="w-full"
              disabled={!canGenerate}
              onClick={handleGenerateClick}
            >
              일정 만들기
            </Button>
            <p className="mt-2.5 text-[13px] leading-5 text-muted-foreground">
              {canGenerate
                ? "30초쯤 걸려요. 저장하면 순서를 바꾸거나 다른 곳으로 바꿀 수 있어요."
                : "지역과 출발일을 정하고 2곳 이상 담으면 만들 수 있어요."}
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

function BasketRow({
  entry,
  number,
  onRemove,
  onSetStayMinutes,
}: {
  entry: BasketItem;
  number: number;
  onRemove: () => void;
  onSetStayMinutes: (minutes: number | null) => void;
}) {
  const { content } = entry;
  const meta = [
    content.category ? CATEGORY_LABELS[content.category] : null,
    REGION_LABELS[content.region] ?? content.region,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 py-4 sm:flex-nowrap">
      <span className="flex size-[22px] flex-none items-center justify-center rounded-full bg-muted text-xs font-semibold tabular-nums">
        {number}
      </span>
      <span className="relative h-14 w-[72px] flex-none overflow-hidden rounded-md bg-muted">
        <ContentImage
          src={content.imageUrl}
          alt=""
          category={content.category}
          size="sm"
          sizes="72px"
        />
      </span>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-[15px] leading-5 font-medium">
          {content.name}
        </p>
        <p className="mt-0.5 truncate text-[13px] leading-[18px] text-muted-foreground">
          {meta}
        </p>
      </div>
      {/* 좁은 화면에서는 아랫줄로 내려 이름이 잘리지 않게 한다. */}
      <div className="flex flex-none items-center gap-1 max-sm:w-full max-sm:pl-[34px]">
        <select
          aria-label={`${content.name} 체류 시간`}
          value={entry.desiredStayMinutes ?? ""}
          onChange={(e) =>
            onSetStayMinutes(e.target.value ? Number(e.target.value) : null)
          }
          className={cn(SELECT_CLASS, "max-sm:flex-1")}
        >
          {STAY_MINUTES_OPTIONS.map((option) => (
            <option key={option.label} value={option.value ?? ""}>
              {option.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`${content.name} 삭제`}
          className={cn(
            "flex size-9 flex-none items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground max-md:size-11 pointer-coarse:size-11",
            FOCUS_CLASS,
          )}
        >
          <HugeiconsIcon icon={Cancel01Icon} size={16} strokeWidth={2} />
        </button>
      </div>
    </li>
  );
}
