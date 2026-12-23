"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { PageHeading } from "@/components/PageHeading";
import { RegionSelect } from "@/components/RegionSelect";
import { CARD_CLASS, FOCUS_CLASS } from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { dateToKey } from "@/lib/date";
import { toRegionOptions } from "@/lib/regions";
import { cn } from "@/lib/utils";
import {
  ALL_REGIONS_QUERY,
  REGION_LABELS,
  REGIONS,
  type Region,
} from "@/types/region";
import {
  COMPANION_CONDITION_LABELS,
  type CompanionCondition,
  DURATION_PRESETS,
  type TravelDuration,
} from "@/types/travel-condition";

import { CompanionSelector } from "./CompanionSelector";
import { DurationSelector } from "./DurationSelector";
import { TravelDateCalendar } from "./TravelDateCalendar";

interface TravelDateFormProps {
  regions: string;
}

// 주소의 지역 목록에서 아는 지역만 남긴다.
function parseRegions(regions: string): Region[] {
  const codes = new Set(regions.split(","));
  return [...codes].flatMap((code) => REGIONS.find((r) => r === code) ?? []);
}

function formatDateLabel(dateStr: string) {
  return new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(new Date(dateStr));
}

function formatDuration(nights: number) {
  return nights === 0 ? "당일치기" : `${nights}박 ${nights + 1}일`;
}

export function TravelDateForm({ regions }: TravelDateFormProps) {
  const router = useRouter();

  // 여행 조건 페이지는 바구니를 건드리지 않는다. 여행 바구니·찜한 콘텐츠·추천
  // 페이지에서 담아온 콘텐츠가 이 페이지를 거쳐 /contents까지 그대로 유지되도록
  // 한다. 일정 생성을 완료하면 ItineraryClient가 바구니를 비운다.

  const [startDate, setStartDate] = useState(() => dateToKey(new Date()));
  const [duration, setDuration] = useState<TravelDuration | null>(null);
  const [customNights, setCustomNights] = useState(1);
  const [companions, setCompanions] = useState<CompanionCondition[]>([]);

  // 지역이 없거나 전부 넘어온 것은 "전체"라 여기서 한 곳으로 좁힐 수 있다.
  // 그 밖에는 바구니에 담은 곳에서 추려 온 것이라 여기서 바꾸지 않는다.
  const passedRegions = parseRegions(regions);
  const canSelectRegion =
    passedRegions.length === 0 || passedRegions.length === REGIONS.length;
  const [selectedRegion, setSelectedRegion] = useState<Region | null>(null);
  // 전체를 빈 값으로 넘기면 /contents가 조건 미선택으로 보고 날짜를 버린다.
  const nextRegions = canSelectRegion
    ? (selectedRegion ?? ALL_REGIONS_QUERY)
    : passedRegions.join(",");

  function resolveNights(): number {
    if (!duration) return -1;
    if (duration !== "CUSTOM") {
      return DURATION_PRESETS.find((p) => p.value === duration)?.nights ?? -1;
    }
    return customNights;
  }

  const nights = resolveNights();
  const durationLabel = duration ? formatDuration(nights) : null;

  // 달력에서 출발일에 이어 도착일을 클릭했을 때 호출된다. 계산된 박 수와
  // 일치하는 기간 버튼(당일치기/1박2일/2박3일)을 자동으로 선택하고,
  // 일치하는 프리셋이 없으면 직접 입력으로 전환해 그 박 수를 채운다.
  function handleSelectRange(start: string, rangeNights: number) {
    setStartDate(start);
    const matched = DURATION_PRESETS.find(
      (p) => p.value !== "CUSTOM" && p.nights === rangeNights,
    );
    if (matched) {
      setDuration(matched.value);
      return;
    }
    setDuration("CUSTOM");
    setCustomNights(Math.min(9, Math.max(1, rangeNights)));
  }

  const isValid =
    startDate !== "" &&
    duration !== null &&
    (duration !== "CUSTOM" || customNights >= 1);

  function handleNext() {
    if (!isValid) return;
    const params = new URLSearchParams({
      regions: nextRegions,
      startDate,
      nights: String(nights),
    });
    if (companions.length > 0) {
      params.set("companions", companions.join(","));
    }
    router.push(`/contents?${params.toString()}`);
  }

  const regionLabel = canSelectRegion
    ? selectedRegion
      ? REGION_LABELS[selectedRegion]
      : "전체"
    : passedRegions.map((r) => REGION_LABELS[r]).join(", ");

  const calendarSubtitle = startDate
    ? `${formatDateLabel(startDate)} 출발${durationLabel ? ` · ${durationLabel}` : ""}`
    : "날짜를 선택하세요";

  const summaryRows = [
    { label: "지역", value: regionLabel },
    { label: "날짜", value: startDate ? formatDateLabel(startDate) : "미선택" },
    { label: "기간", value: durationLabel ?? "미선택" },
    {
      label: "동행 조건",
      value: companions.length
        ? companions.map((c) => COMPANION_CONDITION_LABELS[c]).join(", ")
        : "없음",
    },
  ];

  return (
    <div className="flex flex-col gap-8">
      <PageHeading
        title="언제 떠나나요?"
        description="날짜와 기간, 함께 가는 사람을 알려 주면 일정에 반영해요."
      >
        {canSelectRegion && (
          <RegionSelect
            options={toRegionOptions(REGIONS)}
            value={selectedRegion}
            onChange={(id) =>
              setSelectedRegion(REGIONS.find((r) => r === id) ?? null)
            }
          />
        )}
      </PageHeading>

      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_348px]">
        <div className={cn(CARD_CLASS, "divide-y divide-border")}>
          <div className="p-4 sm:p-6">
            <TravelDateCalendar
              value={startDate}
              nights={Math.max(nights, 0)}
              onSelect={setStartDate}
              onSelectRange={handleSelectRange}
              subtitle={calendarSubtitle}
            />
          </div>
          <div className="p-4 sm:p-6">
            <DurationSelector
              value={duration}
              customNights={customNights}
              onSelect={setDuration}
              onCustomNightsChange={setCustomNights}
            />
          </div>
          <div className="p-4 sm:p-6">
            <h2 className="text-base leading-6 font-semibold">동행 조건</h2>
            <p className="text-sm leading-5 text-muted-foreground">
              선택하지 않아도 돼요
            </p>
            <div className="mt-3">
              <CompanionSelector value={companions} onChange={setCompanions} />
            </div>
          </div>
        </div>

        <aside
          aria-labelledby="conditions-summary-title"
          className={cn(
            CARD_CLASS,
            "lg:sticky lg:top-[calc(var(--header-h)+20px)]",
          )}
        >
          <div className="px-5 pt-5 pb-2">
            <h2
              id="conditions-summary-title"
              className="text-base leading-6 font-semibold"
            >
              선택 요약
            </h2>
            <dl className="mt-2 divide-y divide-border">
              {summaryRows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-start justify-between gap-4 py-3 text-sm"
                >
                  <dt className="flex-none text-muted-foreground">
                    {row.label}
                  </dt>
                  <dd className="text-right font-medium break-keep">
                    {row.value}
                    {row.label === "지역" && !canSelectRegion && (
                      <Link
                        href="/basket"
                        className={cn(
                          FOCUS_CLASS,
                          "flex min-h-11 items-center justify-end text-[13px] font-normal text-muted-foreground underline underline-offset-4 hover:text-foreground md:min-h-6",
                        )}
                      >
                        바구니에서 바꾸기
                      </Link>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <div className="flex flex-col gap-2.5 border-t border-border bg-muted/50 p-5">
            <Button
              size="lg"
              className="h-11 w-full"
              disabled={!isValid}
              onClick={handleNext}
            >
              다음
            </Button>
            <p className="text-[13px] leading-5 text-muted-foreground">
              {isValid
                ? "다음 화면에서 갈 곳을 담아요."
                : "기간을 고르면 다음으로 갈 수 있어요."}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
