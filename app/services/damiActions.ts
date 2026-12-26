// biome-ignore-all lint/style/useNamingConvention: 역매핑 키가 서버 enum 이름(대문자)을 그대로 따른다

import { REGIONS } from '../constants/regions';
import type { CompanionType, StylePreference } from '../types/companion';
import type { DamiAction, DamiStep } from '../types/dami';
import type { Priority } from '../types/priority';
import type { TripDate } from '../types/trip';
import { STAY_MAX_MINUTES, STAY_MIN_MINUTES } from '../utils/stayDuration';
import { fromDateString, parseTimeToMinutes, toDateString } from '../utils/tripDate';
import { COMPANION_TO_API, PRIORITY_TO_API, STYLE_TO_API } from './basketService';

const invert = <T extends string>(map: Record<T, string>) =>
  Object.fromEntries(Object.entries(map).map(([app, api]) => [api, app])) as Record<string, T>;
export const COMPANION_FROM_API = invert<CompanionType>(COMPANION_TO_API);
const STYLE_FROM_API = invert<StylePreference>(STYLE_TO_API);
const PRIORITY_FROM_API = invert<Priority>(PRIORITY_TO_API);

// 일정 생성 API의 첫날 출발 시각 범위(05:00~18:00)와 같다.
function toDepartTime(value: string | null): string | null {
  if (!value || !/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value)) return null;
  const minutes = parseTimeToMinutes(value);
  return minutes !== null && minutes >= 300 && minutes <= 1080 ? value.slice(0, 5) : null;
}

// 앱이 만드는 action(부품·조건 칩). 담이 답과 같은 적용 경로를 타게 한다.
export function damiAction(
  type: DamiAction['type'],
  fields: Partial<Omit<DamiAction, 'type'>> = {},
): DamiAction {
  return {
    type,
    region: null,
    startDate: null,
    nights: null,
    companion: null,
    styles: null,
    travelModes: null,
    contentIds: null,
    priority: null,
    stayMinutes: null,
    departTime: null,
    ...fields,
  };
}

export interface DamiPlan {
  needsRegionConfirm: boolean;
  steps: DamiStep[];
  // steps와 같은 순서의, 그 step을 만든 action. 거른 action은 없다.
  sources: DamiAction[];
}

// 서버가 정렬한 순서를 그대로 유지한다. 서버가 거른 뒤에도 앱은 멱등하게 한 번 더 거른다.
export function planDamiActions(
  actions: DamiAction[],
  current: { regionId: string | null; hasBasketItems: boolean; tripDate: TripDate | null },
): DamiPlan {
  const steps: DamiStep[] = [];
  const sources: DamiAction[] = [];
  let needsRegionConfirm = false;
  for (const action of actions) {
    const planned = steps.length;
    switch (action.type) {
      case 'SET_REGION': {
        const regionId = action.region?.toLowerCase();
        if (!regionId || !REGIONS.some((r) => r.id === regionId) || regionId === current.regionId) {
          break;
        }
        steps.push({ kind: 'region', regionId });
        needsRegionConfirm = current.hasBasketItems;
        break;
      }
      case 'SET_TRIP_DATE':
        // 지금과 같은 날짜·박 수면 건너뛴다. 날짜 변경은 일차별 시작 시각을 비우기 때문이다.
        if (
          action.startDate &&
          action.nights !== null &&
          !(
            current.tripDate &&
            current.tripDate.nights === action.nights &&
            toDateString(current.tripDate.startDate) === action.startDate
          )
        ) {
          steps.push({
            kind: 'tripDate',
            startDate: fromDateString(action.startDate),
            nights: action.nights,
          });
        }
        break;
      case 'SET_COMPANION': {
        // 서버의 명시적 null은 해제, 모르는 값은 건너뛴다.
        const companion = action.companion === null ? null : COMPANION_FROM_API[action.companion];
        if (companion !== undefined) {
          steps.push({ kind: 'companion', companion });
        }
        break;
      }
      case 'SET_STYLES':
        steps.push({
          kind: 'styles',
          styles: (action.styles ?? []).flatMap((s) => STYLE_FROM_API[s] ?? []),
        });
        break;
      case 'SET_TRAVEL_MODES': {
        const modes = (action.travelModes ?? []).filter((m) => m === 'CAR' || m === 'TRANSIT');
        if (modes.length) {
          steps.push({ kind: 'travelModes', modes });
        }
        break;
      }
      case 'ADD_PLACES':
        if (action.contentIds?.length) {
          steps.push({ kind: 'addPlaces', contentIds: action.contentIds });
        }
        break;
      case 'REMOVE_PLACE':
        if (action.contentIds?.length) {
          steps.push({ kind: 'removePlaces', contentIds: action.contentIds });
        }
        break;
      case 'SET_DEPART_TIME': {
        const time = toDepartTime(action.departTime);
        if (time) steps.push({ kind: 'departTime', time });
        break;
      }
      case 'SET_PRIORITY': {
        const priority = action.priority ? PRIORITY_FROM_API[action.priority] : undefined;
        if (priority && action.contentIds?.length) {
          steps.push({ kind: 'priority', contentIds: action.contentIds, priority });
        }
        break;
      }
      case 'SET_STAY_MINUTES': {
        const minutes = action.stayMinutes;
        if (
          action.contentIds?.length &&
          minutes !== null &&
          Number.isInteger(minutes) &&
          minutes >= STAY_MIN_MINUTES &&
          minutes <= STAY_MAX_MINUTES
        ) {
          steps.push({ kind: 'stayMinutes', contentIds: action.contentIds, minutes });
        }
        break;
      }
    }
    if (steps.length > planned) sources.push(action);
  }
  return { needsRegionConfirm, steps, sources };
}
