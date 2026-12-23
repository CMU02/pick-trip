import {
  formatDistanceKm,
  formatTravelMinutes,
  sumStayMinutes,
} from "@/lib/itinerary";
import type { BasketItem, BasketPriority } from "@/types/basket";
import { PRIORITY_LABELS } from "@/types/basket";
import type { Day } from "@/types/itinerary";
import type { Region } from "@/types/region";
import { REGION_LABELS } from "@/types/region";
import type { CompanionCondition } from "@/types/travel-condition";
import { COMPANION_CONDITION_LABELS } from "@/types/travel-condition";

interface TripSummaryProps {
  regions: Region[];
  startDate: string;
  nights: number;
  companions: CompanionCondition[];
  items: BasketItem[];
  // 일정 생성 결과 화면에서는 담은 콘텐츠가 이미 일차 카드에 전부 나와 있어
  // 중복 표시를 피하려고 개수만 보여준다(기본값 true = 목록까지 표시).
  showItemList?: boolean;
  // 생성 완료 후에는 로컬 바구니가 비워지므로(ItineraryClient), 결과 화면에서는
  // items.length 대신 실제 일정에 담긴 장소 수를 이 값으로 넘겨 표시한다.
  itemCount?: number;
  // 백엔드 스케줄러가 내려준 일자별 이동값 합계. 호출부가 precompute해서 넘긴다
  // (편집기 경로는 라이브 재계산이 필요해 TripSummary가 직접 안 계산한다).
  travelSummary?: {
    totalMinutes: number | null;
    totalKm: number | null;
  } | null;
  // 첫 날 첫 장소의 방문 시각("HH:mm"). 호출부가 days[0].items[0].startTime로 넘긴다.
  departureTime?: string | null;
  // 생성/저장 결과의 일자 배열. 넘기면 일정 규모·하루 평균·총 머무는 시간 행을 더한다.
  days?: Day[];
  // 선택된 일정안의 도보 시간(분) 합. 백엔드가 안(variant) 단위로만 계산해
  // 일자별 분해는 없다 — 여행 전체 총합으로 표시한다. CAR은 항상 0이라(또는
  // 미지정) 자동으로 숨는다.
  walkingMinutes?: number | null;
}

const PRIORITY_ORDER: (BasketPriority | null)[] = [
  "MUST",
  "SHOULD",
  "OPTIONAL",
  null,
];

export function TripSummary({
  regions,
  startDate,
  nights,
  companions,
  items,
  showItemList = true,
  itemCount,
  travelSummary,
  departureTime,
  days,
  walkingMinutes,
}: TripSummaryProps) {
  const displayCount = itemCount ?? items.length;
  const travelDuration = formatTravelMinutes(travelSummary?.totalMinutes);
  const travelDistance = formatDistanceKm(travelSummary?.totalKm);
  const walkingDuration = formatTravelMinutes(walkingMinutes);

  // days가 오면 파생 요약 행을 계산한다.
  const summaryDays = days ?? [];
  const hasDays = summaryDays.length > 0;
  const totalPlaces = summaryDays.reduce((sum, d) => sum + d.items.length, 0);
  const avgPerDay = hasDays
    ? Math.max(1, Math.round(totalPlaces / summaryDays.length))
    : 0;
  const stayTotal = formatTravelMinutes(sumStayMinutes(summaryDays));
  // 조건 없이 /itinerary로 직접 들어오면 startDate가 빈 문자열이라 "NaN월 NaN일"이
  // 되던 자리다. 조건 요약을 보여주는 /contents와 같은 문구로 맞춘다.
  const [, month, day] = startDate.split("-");
  const formattedDate =
    month && day ? `${Number(month)}월 ${Number(day)}일` : "날짜 미선택";
  const duration = nights === 0 ? "당일치기" : `${nights}박 ${nights + 1}일`;
  const regionText = regions.map((r) => REGION_LABELS[r]).join(", ");

  const groupedItems = PRIORITY_ORDER.map((priority) => ({
    priority,
    items: items.filter((item) => item.priority === priority),
  })).filter(({ items: groupItems }) => groupItems.length > 0);

  const rows: { label: string; value: string | null }[] = [
    { label: "지역", value: regionText },
    { label: "날짜", value: formattedDate },
    { label: "기간", value: duration },
    {
      label: "동행 조건",
      value: companions.map((c) => COMPANION_CONDITION_LABELS[c]).join(", "),
    },
    { label: "출발 시각", value: departureTime ?? null },
    {
      label: "일정 규모",
      value: hasDays ? `${summaryDays.length}일 · 총 ${totalPlaces}곳` : null,
    },
    { label: "하루 평균", value: hasDays ? `약 ${avgPerDay}곳` : null },
    { label: "총 머무는 시간", value: stayTotal },
    { label: "총 이동 시간", value: travelDuration },
    { label: "총 이동 거리", value: travelDistance },
    { label: "총 도보 시간", value: walkingDuration },
    { label: "담은 콘텐츠", value: showItemList ? null : `${displayCount}개` },
  ];

  return (
    <section className="mt-8 border-t border-border pt-6">
      <h2 className="text-base leading-6 font-semibold">여행 요약</h2>
      <dl className="mt-1 divide-y divide-border text-sm leading-5">
        {rows.map(
          ({ label, value }) =>
            value && (
              <div key={label} className="flex justify-between gap-4 py-3">
                <dt className="flex-none text-muted-foreground">{label}</dt>
                <dd className="text-right font-medium tabular-nums">{value}</dd>
              </div>
            ),
        )}
        {showItemList && (
          <div className="py-3">
            <dt className="text-muted-foreground">담은 콘텐츠</dt>
            {items.length === 0 ? (
              <dd className="mt-1 text-muted-foreground">
                담은 콘텐츠가 없습니다
              </dd>
            ) : (
              groupedItems.map(({ priority, items: groupItems }) => (
                <dd key={priority ?? "none"} className="mt-2">
                  <p className="text-[13px] font-medium">
                    {priority ? PRIORITY_LABELS[priority] : "미분류"}
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {groupItems.map((item) => (
                      <li key={item.content.id}>{item.content.name}</li>
                    ))}
                  </ul>
                </dd>
              ))
            )}
          </div>
        )}
      </dl>
    </section>
  );
}
