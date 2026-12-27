import { LinkSquare02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import type { TravelMode } from "@/types/itinerary";
import type { ItineraryMapDay, RoutePoint } from "@/types/map";
import { DayRouteLegs } from "./DayRouteLegs";

interface DayRouteInfoProps {
  mapDay?: ItineraryMapDay;
  travelMode: TravelMode;
  // 실도로 길찾기가 잡힌 날이 하나라도 있는지. 이동값 산출 기준을 안내한다.
  hasAnyRoute: boolean;
  // 순서를 바꿀 수 있는 화면인지. 읽기 전용이면 다시 계산된다는 말을 뺀다.
  canReorder?: boolean;
}

// 그날의 모든 곳을 차례로 지나는 길. 한 곳뿐이면 그곳으로 가는 길이다.
function kakaoRouteHref(points: RoutePoint[]): string {
  const stops = points.map(
    ({ title, lat, lng }) => `${encodeURIComponent(title)},${lat},${lng}`,
  );
  return stops.length > 1
    ? `https://map.kakao.com/link/by/CAR/${stops.join("/")}`
    : `https://map.kakao.com/link/to/${stops[0]}`;
}

// 시간표 아래의 이동 안내: 카카오맵 링크와 이동값 기준. 구간 목록은 사이에 좌표를
// 모르는 장소가 있어 시간표에 넣지 못한 이동만 보여준다.
export function DayRouteInfo({
  mapDay,
  travelMode,
  hasAnyRoute,
  canReorder = false,
}: DayRouteInfoProps) {
  const points = mapDay?.points ?? [];
  if (points.length === 0 && !hasAnyRoute) return null;

  return (
    <div className="mt-6 flex flex-col items-start gap-3">
      <DayRouteLegs
        points={points}
        route={mapDay?.route ?? null}
        travelMode={travelMode}
      />
      {points.length > 0 && (
        <a
          href={kakaoRouteHref(points)}
          target="_blank"
          rel="noopener noreferrer"
          className={SMALL_BUTTON_CLASS}
        >
          <HugeiconsIcon icon={LinkSquare02Icon} size={14} strokeWidth={2} />
          카카오맵에서 경로 열기
        </a>
      )}
      {hasAnyRoute && (
        <p className="text-[13px] leading-5 text-muted-foreground">
          {travelMode === "CAR"
            ? `이동 시간·거리는 카카오 모빌리티 자동차 길찾기 실제 도로 기준이에요.${canReorder ? " 순서를 바꾸면 다시 계산돼요." : ""}`
            : "이동 시간·거리는 도보·대중교통 소요시간 근사치예요(실제 노선·배차는 반영하지 않아요). 지도의 경로선은 참고용 도로 기준이에요."}
        </p>
      )}
    </div>
  );
}
