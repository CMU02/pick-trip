import { COMPANION_FROM_API } from '../services/damiActions';
import type { DamiAction } from '../types/dami';
import type { DamiSnapshot } from './damiChanges';
import { toDateString } from './tripDate';

// 앱에는 지난 여행의 값이 남아 있다. 그 가운데 이 대화에서 정한 것만 가려낸다.
// 취향과 이동수단은 여행마다 바뀌는 조건이 아니라 늘 정한 것으로 본다.

export type DecidedKey = 'region' | 'tripDate' | 'companion' | 'departTime';
export type Decided = Record<DecidedKey, boolean>;

export const NOTHING_DECIDED: Decided = {
  region: false,
  tripDate: false,
  companion: false,
  departTime: false,
};

type TripFields = Pick<
  DamiSnapshot,
  'selectedRegions' | 'tripDate' | 'companion' | 'dayStartTimesByDay' | 'basketItems'
>;

// 정하지 않은 값을 모두 비운다. 출발 시각은 일차별 값을 하나로 다룬다.
export function decidedOnly<T extends TripFields>(trip: T, decided: Decided): T {
  return {
    ...trip,
    selectedRegions: decided.region ? trip.selectedRegions : [],
    tripDate: decided.tripDate ? trip.tripDate : null,
    companion: decided.companion ? trip.companion : null,
    dayStartTimesByDay: decided.departTime ? trip.dayStartTimesByDay : {},
  };
}

// 담이가 보는 여행. 정하지 않은 값은 비운다. 바구니가 있으면 지금 여행으로 보고 지역은 남긴다.
export function visibleTrip<T extends TripFields>(trip: T, decided: Decided): T {
  return decidedOnly(trip, { ...decided, region: decided.region || trip.basketItems.length > 0 });
}

// 변경 카드의 "이전". 정하지 않은 지역을 옮겼으면 앞 지역도 그 바구니도 없던 것으로 본다.
// 담은 곳이 있던 지역이 그대로 정해졌으면(decidedAfter) 바뀐 것이 아니므로 이전에도 둔다.
export function cardBefore(
  before: DamiSnapshot,
  after: DamiSnapshot,
  decided: Decided,
  { region: regionDecided }: Decided,
): DamiSnapshot {
  const moved = before.selectedRegions.join() !== after.selectedRegions.join();
  if (moved && !decided.region) return { ...decidedOnly(before, decided), basketItems: [] };
  const kept = regionDecided && before.basketItems.length > 0;
  return decidedOnly(before, { ...decided, region: decided.region || kept });
}

// 적용한 action으로 정한 값을 더하거나 뺀다. 거른 action은 after에 그 값이 없으므로 건너뛴다.
export function decidedAfter(
  decided: Decided,
  actions: DamiAction[],
  after: DamiSnapshot,
): Decided {
  const next = { ...decided };
  const [regionId = null] = after.selectedRegions;
  const { tripDate, dayStartTimesByDay: times } = after;
  // 지역이나 날짜를 바꾸면 출발 시각이 비워진다. 값이 같아 남아 있으면 정한 것도 그대로다.
  if (!Object.keys(times).length) next.departTime = false;
  for (const action of actions) {
    switch (action.type) {
      case 'SET_REGION':
        if ((action.region?.toLowerCase() ?? null) === regionId) next.region = regionId !== null;
        break;
      case 'SET_TRIP_DATE': {
        const landed = tripDate
          ? action.startDate === toDateString(tripDate.startDate) &&
            action.nights === tripDate.nights
          : action.startDate === null;
        if (landed) next.tripDate = tripDate !== null;
        break;
      }
      case 'SET_COMPANION': {
        const companion = action.companion === null ? null : COMPANION_FROM_API[action.companion];
        if (companion === after.companion) next.companion = companion !== null;
        break;
      }
      case 'SET_DEPART_TIME':
        if (action.departTime && times[1] === action.departTime.slice(0, 5)) next.departTime = true;
        break;
      case 'ADD_PLACES':
        if (after.basketItems.some((item) => action.contentIds?.includes(item.contentId))) {
          next.region = regionId !== null;
        }
        break;
    }
  }
  return next;
}
