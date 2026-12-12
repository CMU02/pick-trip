// biome-ignore-all lint/style/useNamingConvention: 역매핑 키가 서버 enum 이름(대문자)을 그대로 따른다
import type { CompanionType, StylePreference } from '../types/companion';
import type { DamiAction, DamiStep } from '../types/dami';
import { fromDateString } from '../utils/tripDate';
import { COMPANION_TO_API, STYLE_TO_API } from './basketService';

const invert = <T extends string>(map: Record<T, string>) =>
  Object.fromEntries(Object.entries(map).map(([app, api]) => [api, app])) as Record<string, T>;
const COMPANION_FROM_API = invert<CompanionType>(COMPANION_TO_API);
const STYLE_FROM_API = invert<StylePreference>(STYLE_TO_API);

export interface DamiPlan {
  needsRegionConfirm: boolean;
  steps: DamiStep[];
}

// 서버가 정렬한 순서를 그대로 유지한다. 서버가 거른 뒤에도 앱은 멱등하게 한 번 더 거른다.
export function planDamiActions(
  actions: DamiAction[],
  current: { regionId: string | null; hasBasketItems: boolean },
): DamiPlan {
  const steps: DamiStep[] = [];
  let needsRegionConfirm = false;
  for (const action of actions) {
    switch (action.type) {
      case 'SET_REGION': {
        const regionId = action.region?.toLowerCase();
        if (!regionId || regionId === current.regionId) {
          break;
        }
        steps.push({ kind: 'region', regionId });
        needsRegionConfirm = current.hasBasketItems;
        break;
      }
      case 'SET_TRIP_DATE':
        if (action.startDate && action.nights !== null) {
          steps.push({
            kind: 'tripDate',
            startDate: fromDateString(action.startDate),
            nights: action.nights,
          });
        }
        break;
      case 'SET_COMPANION':
        steps.push({
          kind: 'companion',
          companion: (action.companion && COMPANION_FROM_API[action.companion]) || null,
        });
        break;
      case 'SET_STYLES':
        steps.push({
          kind: 'styles',
          styles: (action.styles ?? []).flatMap((s) => STYLE_FROM_API[s] ?? []),
        });
        break;
      case 'SET_TRAVEL_MODES':
        steps.push({ kind: 'travelModes', modes: action.travelModes ?? [] });
        break;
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
    }
  }
  return { needsRegionConfirm, steps };
}
