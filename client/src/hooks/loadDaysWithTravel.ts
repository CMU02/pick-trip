import type { QueryClient } from "@tanstack/react-query";

import { contentDetailQuery } from "@/hooks/contentDetailQuery";
import { directionsQuery } from "@/hooks/useItineraryRoute";
import { toLatLng } from "@/lib/geo";
import { needsRoute, withTravel } from "@/lib/itineraryTravel";
import { toRoutePoints } from "@/lib/routePoints";
import type { Day, TravelMode } from "@/types/itinerary";
import type { ItineraryMapDay } from "@/types/map";

// 저장할 때 길찾기를 기다리는 가장 긴 시간. 앱과 같다. 넘기면 이동 시간 없이 저장한다.
export const ROUTE_WAIT_MS = 4000;

/** 화면이 찾던 길이 있으면 이어받는다. 실패는 모르는 길로 본다. */
async function loadMapDay(
  client: QueryClient,
  { dayIndex, items }: Day,
): Promise<ItineraryMapDay> {
  const details = await Promise.all(
    items.map(({ contentId }) =>
      client.ensureQueryData(contentDetailQuery(contentId)).catch(() => null),
    ),
  );
  const coords = new Map(
    details.map((detail, i) => [
      items[i].contentId,
      detail && toLatLng(detail.latitude, detail.longitude),
    ]),
  );
  const points = toRoutePoints(items, (id) => coords.get(id));
  if (points.length < 2) return { dayIndex, points, route: null };
  const query = directionsQuery(dayIndex, points);
  // 화면에서 찾지 못한 길은 잠깐의 오류였을 수 있어 저장하기 전에 한 번 더 찾는다.
  const isFailed = client.getQueryData(query.queryKey) === null;
  const route = await client
    .fetchQuery(isFailed ? { ...query, staleTime: 0 } : query)
    .catch(() => null);
  return { dayIndex, points, route };
}

/**
 * 저장할 일정에 이동 시간을 넣는다. 순서를 고치자마자 저장하면 새 순서의 길이 아직 없어,
 * 고친 날의 길을 잠시 기다린다. 늦거나 찾지 못해도 저장을 막지 않고, 던지지 않는다.
 */
export async function loadDaysWithTravel(
  client: QueryClient,
  days: Day[],
  travelMode?: TravelMode,
): Promise<Day[]> {
  return Promise.all(
    days.map(async (day) => {
      if (!needsRoute(day, travelMode)) return day;
      const mapDay = await Promise.race([
        loadMapDay(client, day),
        new Promise<undefined>((resolve) => setTimeout(resolve, ROUTE_WAIT_MS)),
      ]);
      return withTravel(day, mapDay, travelMode);
    }),
  );
}
