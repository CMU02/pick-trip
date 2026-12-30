import { formatDistanceKm, sumDayTravel } from "@/lib/itinerary";
import type { Day, TravelMode } from "@/types/itinerary";
import type { ItineraryMapDay } from "@/types/map";

interface TripDistanceCardProps {
  // useItineraryMapData 로 해석한 일차별 지도 데이터. route 는 Kakao 길찾기
  // 실도로 결과이고, 없는 날은 null 이라 합산에서 빠진다. CAR에서만 쓴다.
  mapDays: ItineraryMapDay[];
  // 백엔드 스케줄러가 내려준 일자별 이동값. TRANSIT은 Kakao route가 자동차
  // 전용이라 이 값(도보+버스 모델)을 쓴다.
  days: Day[];
  // 선택된 일정안의 이동수단. 이동수단을 모르는 호출부(이동수단이 남지 않은 옛 일정)는
  // 기존과 같은 CAR 기본값을 쓴다.
  travelMode?: TravelMode;
}

interface TripDistance {
  total: string;
  average: string;
  basis: string;
}

// CAR는 Kakao 실도로 거리, TRANSIT은 백엔드 대중교통 모델 거리를 쓴다. 기준값을
// 하나도 구하지 못하면 null.
export function tripDistance({
  mapDays,
  days,
  travelMode = "CAR",
}: TripDistanceCardProps): TripDistance | null {
  let totalKm: number;
  let avgKm: number;
  let basis: string;

  if (travelMode === "CAR") {
    const daysWithRoute = mapDays.filter((d) => d.route);
    if (daysWithRoute.length === 0) return null;
    totalKm = daysWithRoute.reduce(
      (sum, d) => sum + (d.route?.totalDistanceMeters ?? 0) / 1000,
      0,
    );
    avgKm = totalKm / mapDays.length;
    basis = "차량 이동 기준";
  } else {
    const { totalKm: sumKm } = sumDayTravel(days);
    if (!sumKm) return null;
    totalKm = sumKm;
    avgKm = totalKm / days.length;
    basis = "대중교통 이동 기준(도보 포함 근사치)";
  }

  const total = formatDistanceKm(totalKm);
  if (!total) return null;
  return { total, average: formatDistanceKm(avgKm) ?? total, basis };
}

// 여행 요약(TripSummary) 바로 아래에 이어지는 "이동 거리 합계" 줄.
export function TripDistanceCard(props: TripDistanceCardProps) {
  const distance = tripDistance(props);
  if (!distance) return null;

  return (
    <dl className="flex justify-between gap-4 border-t border-border py-3 text-sm leading-5">
      <dt className="flex-none text-muted-foreground">이동 거리 합계</dt>
      <dd className="text-right tabular-nums">
        <p className="font-medium">{distance.total}</p>
        <p className="text-[13px] text-muted-foreground">
          {distance.basis} · 하루 평균 {distance.average}
        </p>
      </dd>
    </dl>
  );
}
