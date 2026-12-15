import { haversineKm } from './geoDistance';

// 바구니 "예상 시간표"를 만든다. 서버는 이 시간을 계산해 주지 않아서, 앱이 가진 값만 쓴다:
// 첫째 날 출발 시각 + 장소별 머무는 시간을 담은 순서대로 더한다. 이동 시간은 알 수 없으므로
// 더하지 않고(지어낸 값을 넣지 않는다), 구간마다 좌표로 잰 직선거리만 따로 준다.

export interface BasketTimelineInput {
  id: string;
  // 머무는 시간(분). 장소 정보를 못 불러온 곳은 null — 시간 계산에서 빠진다.
  stayMinutes: number | null;
  // 좌표를 모르는 곳(못 불러온 곳)은 null. 이웃 구간 거리도 비운다.
  coordinate: { latitude: number; longitude: number } | null;
}

export interface BasketTimelineStop {
  id: string;
  // 이 장소에 머물기 시작하는 시각(자정 기준 분). 머무는 시간을 모르면 null.
  startMinutes: number | null;
  // 바로 앞 장소에서 오는 직선거리(km). 첫 장소이거나 둘 중 하나라도 좌표를 모르면 null.
  straightKmFromPrevious: number | null;
}

export interface BasketTimeline {
  stops: BasketTimelineStop[];
  // 마지막 장소까지 머물고 끝나는 시각(자정 기준 분, 이동 시간 제외).
  endMinutes: number;
  totalStayMinutes: number;
}

export function buildBasketTimeline(
  startMinutes: number,
  items: BasketTimelineInput[],
): BasketTimeline {
  let cursor = startMinutes;
  const stops = items.map((item, index): BasketTimelineStop => {
    const previous = index > 0 ? items[index - 1].coordinate : null;
    const straightKmFromPrevious =
      previous && item.coordinate
        ? haversineKm(
            previous.latitude,
            previous.longitude,
            item.coordinate.latitude,
            item.coordinate.longitude,
          )
        : null;
    if (item.stayMinutes == null) {
      return { id: item.id, startMinutes: null, straightKmFromPrevious };
    }
    const stop = { id: item.id, startMinutes: cursor, straightKmFromPrevious };
    cursor += item.stayMinutes;
    return stop;
  });
  return { stops, endMinutes: cursor, totalStayMinutes: cursor - startMinutes };
}

const MINUTES_PER_DAY = 24 * 60;

// 하루 안의 시각만 "HH:MM"으로 보여 준다. 머무는 시간만 더해도 자정을 넘기면 시계 시각으로
// 감싸 보여 주면 오히려 헷갈려서 null을 돌려준다(화면은 시각 칸을 비운다).
export function formatClockWithinDay(minutes: number): string | null {
  if (minutes < 0 || minutes >= MINUTES_PER_DAY) return null;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
