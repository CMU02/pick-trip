"use client";

import { Bus01Icon, Cancel01Icon, Car01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { useRef } from "react";

import { FOCUS_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";
import {
  type ItineraryVariant,
  type ItineraryVariantMetrics,
  TRAVEL_MODE_LABELS,
} from "@/types/itinerary";

interface VariantSelectorProps {
  variants: ItineraryVariant[];
  onSelect: (index: number) => void;
  // 닫기 버튼·배경 클릭·Escape로 선택을 취소하고 조건을 다시 만지러 간다.
  onClose: () => void;
}

type MetricKey = Exclude<keyof ItineraryVariantMetrics, "unavailableReasons">;

// 산출 불가 사유 코드 → 사용자에게 보여줄 한국어 문장.
// pick-trip-server 저장소 .agents/docs/api-endpoints.md 기준.
const UNAVAILABLE_REASON_LABELS: Record<string, string> = {
  UNKNOWN_TRAVEL_DISTANCE: "구간 좌표를 몰라 이동 거리를 잴 수 없었어요",
};

// 45 → "45분", 90 → "1시간 30분", 0 → "0분". formatTravelMinutes(lib/itinerary)와
// 달리 0을 숨기지 않는다 — CAR의 도보 시간처럼 "해당 없음"도 실제 0으로 보여줘야 한다.
function formatMinutesCell(value: number): string {
  if (value === 0) return "0분";
  const hours = Math.floor(value / 60);
  const mins = value % 60;
  if (hours === 0) return `${mins}분`;
  if (mins === 0) return `${hours}시간`;
  return `${hours}시간 ${mins}분`;
}

function formatWonCell(value: number): string {
  return `${value.toLocaleString("ko-KR")}원`;
}

const METRIC_ROWS: {
  key: MetricKey;
  label: string;
  format: (value: number) => string;
}[] = [
  { key: "totalTravelMinutes", label: "이동 시간", format: formatMinutesCell },
  { key: "totalWalkingMinutes", label: "도보 시간", format: formatMinutesCell },
  { key: "totalTransitCost", label: "예상 교통비", format: formatWonCell },
  { key: "placeCount", label: "방문 장소", format: (v) => `${v}곳` },
];

const TRAVEL_MODE_ICONS = {
  CAR: Car01Icon,
  TRANSIT: Bus01Icon,
} satisfies Record<ItineraryVariant["travelMode"], IconSvgElement>;

// 이동수단별 일정안(variants)을 나란히 놓고 하나를 골라 확정하게 한다. 같은 항목이
// 같은 높이에 오도록 두 열로 두고, 좁으면 위아래로 쌓는다. 안이 1개뿐이면(옵션
// 미지정 시 기본) 호출하는 쪽에서 이 컴포넌트를 그리지 않는다.
export function VariantSelector({
  variants,
  onSelect,
  onClose,
}: VariantSelectorProps) {
  const contentRef = useRef<HTMLDivElement>(null);

  // 비교할 안이 1개뿐이면 호출부가 이미 이 컴포넌트를 그리지 않지만, 방어적으로
  // 한 번 더 막는다(예전 VariantTabs가 갖고 있던 가드).
  if (variants.length <= 1) return null;

  return (
    <DialogPrimitive.Root open onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          data-testid="variant-selector-overlay"
          className="fixed inset-0 z-50 bg-black/50"
        />
        <DialogPrimitive.Content
          onOpenAutoFocus={(event) => {
            // 첫 버튼이 닫기라, 그대로 두면 Enter 한 번에 만든 일정이 사라진다.
            event.preventDefault();
            contentRef.current?.focus();
          }}
          ref={contentRef}
          className="fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-32px)] w-[calc(100%-32px)] max-w-[760px] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl bg-background outline-none motion-safe:animate-in motion-safe:duration-200 motion-safe:fade-in"
        >
          <div className="flex items-start justify-between gap-4 py-5 pr-3 pl-5 md:pl-6">
            <div className="min-w-0">
              <DialogPrimitive.Title asChild>
                <h1 className="text-xl leading-7 font-semibold tracking-[-0.02em]">
                  어떤 루트로 일정을 만들까요?
                </h1>
              </DialogPrimitive.Title>
              <DialogPrimitive.Description className="mt-1 text-sm leading-5 text-muted-foreground">
                비교해 보고 마음에 드는 안을 골라 주세요
              </DialogPrimitive.Description>
            </div>
            <DialogPrimitive.Close
              aria-label="닫기"
              className={cn(
                "-mt-2 flex size-11 flex-none items-center justify-center rounded-md transition-colors hover:bg-accent",
                FOCUS_CLASS,
              )}
            >
              <HugeiconsIcon icon={Cancel01Icon} size={18} strokeWidth={2} />
            </DialogPrimitive.Close>
          </div>

          <div className="grid divide-y divide-border border-t border-border sm:grid-cols-2 sm:divide-x sm:divide-y-0">
            {variants.map((variant, index) => {
              const metricsId = `variant-metrics-${index}`;
              return (
                <button
                  key={variant.travelMode}
                  type="button"
                  onClick={() => onSelect(index)}
                  aria-label={variant.label}
                  aria-describedby={metricsId}
                  className={cn(
                    "group flex flex-col px-5 py-5 text-left transition-colors hover:bg-accent focus-visible:-outline-offset-2 md:px-6",
                    FOCUS_CLASS,
                  )}
                >
                  <span className="flex items-center gap-1.5 text-[13px] leading-5 text-muted-foreground">
                    <HugeiconsIcon
                      icon={TRAVEL_MODE_ICONS[variant.travelMode]}
                      size={16}
                      strokeWidth={2}
                    />
                    {/* 왼쪽부터 A안·B안·... — 이동수단 이름과 별개로 카드 위치를
                      가리키는 표기라 인덱스 기준으로 붙인다. */}
                    {String.fromCharCode(65 + index)}안 ·{" "}
                    {TRAVEL_MODE_LABELS[variant.travelMode]}
                  </span>
                  <span className="mt-1 text-lg leading-7 font-semibold">
                    {variant.label}
                  </span>
                  <span
                    id={metricsId}
                    className="mt-2 flex flex-1 flex-col divide-y divide-border"
                  >
                    {METRIC_ROWS.map((row) => {
                      const value = variant.metrics[row.key];
                      const reasonCode =
                        variant.metrics.unavailableReasons[row.key];
                      return (
                        <span
                          key={row.key}
                          className="flex items-center justify-between gap-4 py-3 text-sm leading-5"
                        >
                          <span className="text-muted-foreground">
                            {row.label}
                          </span>
                          {value === null ? (
                            <span
                              className="text-muted-foreground"
                              title={
                                reasonCode &&
                                UNAVAILABLE_REASON_LABELS[reasonCode]
                              }
                            >
                              산출 불가
                            </span>
                          ) : (
                            <span className="text-[15px] font-medium tabular-nums">
                              {row.format(value)}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </span>
                  <span
                    className={cn(
                      SMALL_BUTTON_CLASS,
                      "mt-3 w-full group-hover:border-foreground",
                    )}
                  >
                    이 안으로 보기
                  </span>
                </button>
              );
            })}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
