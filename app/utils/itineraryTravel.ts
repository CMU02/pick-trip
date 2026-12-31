import type { ItineraryStop } from '../types/itinerary';

// 하루의 앞에서부터 장소와 순서, 시각이 모두 서버가 준 그대로인 곳의 수. 순서를 바꿨다 되돌리면
// 시각이 자동차 시간으로 다시 매겨지므로 순서만 봐서는 안 된다.
export function countUnchanged(dayStops: ItineraryStop[], sourceStops: ItineraryStop[]): number {
  const firstChanged = dayStops.findIndex((stop, i) => {
    const source = sourceStops[i];
    return (
      stop.contentId !== source?.contentId ||
      stop.startTime !== source.startTime ||
      stop.endTime !== source.endTime
    );
  });
  return firstChanged === -1 ? dayStops.length : firstChanged;
}

// 하루 전체가 서버가 준 그대로인지. 이때만 서버의 하루 합계가 맞는다.
export function isDayUnchanged(dayStops: ItineraryStop[], sourceStops: ItineraryStop[]): boolean {
  return (
    dayStops.length === sourceStops.length &&
    countUnchanged(dayStops, sourceStops) === dayStops.length
  );
}
