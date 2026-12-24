import type { ItineraryStop, UnplacedPlace } from '../types/itinerary';

// 서버가 못 넣었다고 한 장소라도 사용자가 "장소 더하기"로 직접 넣었으면 안내에서 뺀다.
export function pickStillUnplaced(
  unplaced: UnplacedPlace[],
  stops: ItineraryStop[],
): UnplacedPlace[] {
  const placedIds = new Set(stops.map((stop) => stop.contentId));
  return unplaced.filter((place) => !placedIds.has(place.contentId));
}
