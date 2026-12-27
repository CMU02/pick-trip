import { useQueries } from '@tanstack/react-query';
import { getDayRoute } from '../services/routeDistanceService';
import type { Content } from '../types/content';
import type { ItineraryStop } from '../types/itinerary';
import type { DayRoute } from '../types/route';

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
  const dayStopsList = dayList.map((day) => stops.filter((stop) => stop.day === day));
  const locatedIdsList = dayStopsList.map((dayStops) =>
    dayStops.map((stop) => stop.contentId).filter((contentId) => contentById[contentId] != null),
  );

  const results = useQueries({
    queries: dayStopsList.map((dayStops, index) => ({
      queryKey: [
        'itinerary-day-route',
        dayList[index],
        // 하루의 모든 장소가 아니라 실제로 경로에 넣는 장소를 키로 쓴다. 전체를 키로 쓰면 일부만
        // 도착했을 때 구한 경로가, 나머지 장소가 도착한 뒤에도 그 하루의 답으로 남는다.
        locatedIdsList[index].join(','),
      ],
      queryFn: () => getDayRoute(dayStops, contentById),
      // 장소 정보는 하나씩 도착하므로, 2곳만 모이면 바로 조회하면 하루치 경로를 장소 수만큼
      // 거듭 부르게 된다. 그래서 그 하루가 다 도착할 때까지 기다린다.
      //
      // 그렇다고 "이 날짜의 모든 콘텐츠가 로드돼야"만 조건으로 두면 또 다른 문제가 생긴다 —
      // 저장된 일정이 서버에서 이미 삭제된 콘텐츠를 참조하면 그 콘텐츠는 영원히 로드되지
      // 않아서(404) every()가 영원히 false가 되고, 나머지가 다 로드돼 있어도 그 날짜는
      // ROAD 조회를 영영 시작도 못 한다. getDayRoute는 이미 좌표를 모르는 콘텐츠를 걸러내고
      // 남은 걸로 경로를 구하므로, 더 받을 것이 없으면 남은 2곳 이상으로 조회한다.
      enabled:
        locatedIdsList[index].length > 1 &&
        (locatedIdsList[index].length === dayStops.length || !isLoadingContents),
      // 기본값(staleTime: 0)이면 화면을 잠깐 나갔다 들어오기만 해도(리마운트) 모든 일차를
      // 처음부터 다시 조회한다. 실제 도로 상황은 몇 분 안에 바뀌지 않으니, 그 안에서는
      // 캐시된 값을 그대로 믿고 재조회를 건너뛴다.
      staleTime: 5 * 60 * 1000,
    })),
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
