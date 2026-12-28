import { type QueryClient, useQueries } from '@tanstack/react-query';
import { getDayRoute } from '../services/routeDistanceService';
import { withTravelTimes } from '../services/scheduleActions';
import type { Content } from '../types/content';
import type { ItineraryStop } from '../types/itinerary';
import type { DayRoute } from '../types/route';

// 저장할 때 경로 조회를 기다리는 가장 긴 시간. 넘기면 이동 시간 없이 저장한다.
export const ROUTE_WAIT_MS = 4000;

// 하루 경로 조회. 화면(useItineraryRoutes)과 저장(loadStopsWithTravel)이 같은 키와 조건을 써야
// 저장할 때 화면이 시작한 조회를 이어받고, 보이는 이동 시간과 저장하는 시각이 맞는다.
export function dayRouteQuery(
  day: number,
  stops: ItineraryStop[],
  contentById: Record<string, Content | undefined>,
  isLoadingContents: boolean,
) {
  const dayStops = stops.filter((stop) => stop.day === day);
  const locatedIds = dayStops
    .map((stop) => stop.contentId)
    .filter((contentId) => contentById[contentId] != null);
  return {
    // 하루의 모든 장소가 아니라 실제로 경로에 넣는 장소를 키로 쓴다. 전체를 키로 쓰면 일부만
    // 도착했을 때 구한 경로가, 나머지 장소가 도착한 뒤에도 그 하루의 답으로 남는다.
    queryKey: ['itinerary-day-route', day, locatedIds.join(',')],
    queryFn: () => getDayRoute(dayStops, contentById),
    // 장소 정보는 하나씩 도착하므로, 2곳만 모이면 바로 조회하면 하루치 경로를 장소 수만큼
    // 거듭 부르게 된다. 그래서 그 하루가 다 도착할 때까지 기다린다.
    //
    // 그렇다고 "이 날짜의 모든 콘텐츠가 로드돼야"만 조건으로 두면 또 다른 문제가 생긴다 —
    // 저장된 일정이 서버에서 이미 삭제된 콘텐츠를 참조하면 그 콘텐츠는 영원히 로드되지
    // 않아서(404) every()가 영원히 false가 되고, 나머지가 다 로드돼 있어도 그 날짜는
    // ROAD 조회를 영영 시작도 못 한다. getDayRoute는 이미 좌표를 모르는 콘텐츠를 걸러내고
    // 남은 걸로 경로를 구하므로, 더 받을 것이 없으면 남은 2곳 이상으로 조회한다.
    enabled: locatedIds.length > 1 && (locatedIds.length === dayStops.length || !isLoadingContents),
    // 기본값(staleTime: 0)이면 화면을 잠깐 나갔다 들어오기만 해도(리마운트) 모든 일차를
    // 처음부터 다시 조회한다. 실제 도로 상황은 몇 분 안에 바뀌지 않으니, 그 안에서는
    // 캐시된 값을 그대로 믿고 재조회를 건너뛴다.
    staleTime: 5 * 60 * 1000,
  };
}

/**
 * 저장할 일정에 이동 시간을 넣는다. 순서를 고치자마자 저장하면 새 순서의 경로가 아직 없어서
 * 이동 시간이 0분으로 저장되므로, 고친 날의 조회가 끝나기를 잠시 기다린다. 늦거나 실패한
 * 날은 이동 시간 없이 저장한다 — 저장을 막지 않으며 에러를 던지지 않는다.
 */
export async function loadStopsWithTravel(
  client: QueryClient,
  stops: ItineraryStop[],
  contentById: Record<string, Content | undefined>,
  isLoadingContents: boolean,
): Promise<ItineraryStop[]> {
  const editedDays = new Set(stops.filter((s) => s.excludesTravel).map((s) => s.day));
  const routeByDay: Record<number, DayRoute | null> = {};
  await Promise.all(
    [...editedDays].map(async (day) => {
      const { enabled, ...query } = dayRouteQuery(day, stops, contentById, isLoadingContents);
      if (!enabled) {
        routeByDay[day] = client.getQueryData<DayRoute | null>(query.queryKey) ?? null;
        return;
      }
      let timer: ReturnType<typeof setTimeout> | undefined;
      const timeout = new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), ROUTE_WAIT_MS);
      });
      // 실패 원인은 getDayRoute가 이미 로그로 남긴다.
      const route = client.ensureQueryData(query).catch(() => null);
      routeByDay[day] = await Promise.race([route, timeout]);
      clearTimeout(timer);
    }),
  );
  return withTravelTimes(stops, routeByDay);
}

/**
 * 일차별 구간 거리를 조회한다. 하루치를 한 번의 조회 단위로 묶는 이유는, 실도로 거리를
 * 연동하면(routeDistanceService 상단 TODO 참고) 카카오 길찾기 API가 "경유지 포함 하루
 * 경로 전체를 호출 1번"으로 처리하는 방식이라 이 경계와 맞춰둬야 나중에 갈아끼우기
 * 쉽기 때문이다.
 */
export function useItineraryRoutes(
  stops: ItineraryStop[],
  contentById: Record<string, Content | undefined>,
  totalDays: number,
  // 장소 정보를 아직 받는 중인지. 다 받았거나 실패로 끝났으면 false.
  isLoadingContents: boolean,
) {
  const dayList = Array.from({ length: totalDays }, (_, i) => i + 1);

  const results = useQueries({
    queries: dayList.map((day) => dayRouteQuery(day, stops, contentById, isLoadingContents)),
  });

  const routeByDay: Record<number, DayRoute | null> = {};
  dayList.forEach((day, index) => {
    routeByDay[day] = results[index]?.data ?? null;
  });

  return {
    routeByDay,
    isLoading: results.some((result) => result.isLoading),
  };
}
