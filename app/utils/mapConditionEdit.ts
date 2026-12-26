import { surfaceDateAction } from '../components/dami/a2ui/surfaceRules';
import { COMPANIONS, STYLE_OPTIONS } from '../constants/companions';
import { REGIONS } from '../constants/regions';
import { COMPANION_TO_API, STYLE_TO_API } from '../services/basketService';
import { damiAction } from '../services/damiActions';
import type { CompanionType, StylePreference } from '../types/companion';
import type { DamiAction, DamiCondition } from '../types/dami';
import type { TravelMode } from '../types/itinerary';
import type { TripDate } from '../types/trip';
import { formatNights, formatTripDays, pickedDateText } from './damiConditions';
import { withRo } from './josa';
import { fromDateString, toDateString } from './tripDate';

// 조건 칩을 눌러 고칠 때의 선택지와, 고른 뒤 담이에게 다시 골라 달라고 보낼 말을 정한다.

type TripDays = Pick<TripDate, 'startDate' | 'nights'>;

export interface ConditionEditState {
  regionId: string | null;
  companion: CompanionType | null;
  companionNote: string | null;
  travelModes: TravelMode[];
  stylePrefs: StylePreference[];
  hasBasketItems: boolean;
  // 지도가 보이는 범위를 알려 주는지. 아니면 '지금 보는 곳 근처'를 고를 수 없다.
  mapAvailable: boolean;
}

export interface ConditionChange {
  actions: DamiAction[];
  prompt: string;
  // 다시 물을 때 지금 지도 범위를 함께 보낼지. 지역을 고른 뒤의 지도 범위는 아직 앞 지역이다.
  withMapView: boolean;
}

export interface ConditionOption {
  key: string;
  label: string;
  selected: boolean;
  // 이미 고른 값은 null. 누르면 닫기만 한다.
  change: ConditionChange | null;
}

const MAX_NIGHTS = 30;

export const CONDITION_TITLES: Record<DamiCondition, string> = {
  // biome-ignore-start lint/style/useNamingConvention: 서버 enum 이름을 그대로 쓴다
  MAP_AREA: '어디에서 찾을지 바꾸기',
  REGION: '어디에서 찾을지 바꾸기',
  TRIP_DATE: '언제로 바꿀까요?',
  COMPANION: '누구와 가는지 바꾸기',
  TRAVEL_MODES: '무엇을 타고 가는지 바꾸기',
  STYLES: '어떤 여행인지 바꾸기',
  // biome-ignore-end lint/style/useNamingConvention: 서버 enum 이름을 그대로 쓴다
};

const change = (actions: DamiAction[], prompt: string, withMapView = true): ConditionChange => ({
  actions,
  prompt,
  withMapView,
});

function companionOptions(state: ConditionEditState): ConditionOption[] {
  const { companion, companionNote } = state;
  const options = COMPANIONS.map(({ id, label }): ConditionOption => {
    const selected = companion === id;
    const withWhom = id === 'whole_family' ? '가족과 함께' : label;
    return {
      key: id,
      label,
      selected,
      change: selected
        ? null
        : change(
            [damiAction('SET_COMPANION', { companion: COMPANION_TO_API[id] })],
            `${withWhom} 갈 만한 곳으로 다시 골라 줘`,
          ),
    };
  });
  // 고를 말에 없는 동행도 지금 값으로 보여 준다.
  return !companion && companionNote
    ? [{ key: 'note', label: companionNote, selected: true, change: null }, ...options]
    : options;
}

function regionOptions(
  condition: 'MAP_AREA' | 'REGION',
  { regionId, mapAvailable }: ConditionEditState,
): ConditionOption[] {
  const nearSelected = condition === 'MAP_AREA';
  const current = REGIONS.find(({ id }) => id === regionId);
  const options: ConditionOption[] = [];
  if (mapAvailable || nearSelected) {
    options.push({
      key: 'near',
      label: '지금 보는 곳 근처',
      selected: nearSelected,
      change: nearSelected ? null : change([], '지금 보는 곳 근처에서 다시 골라 줘'),
    });
  }
  if (current) {
    options.push({
      key: current.id,
      label: `${current.name} 전체`,
      selected: !nearSelected,
      change: nearSelected ? change([], `${current.name} 전체에서 다시 골라 줘`, false) : null,
    });
  }
  for (const { id, name } of REGIONS) {
    if (id === current?.id) continue;
    options.push({
      key: id,
      label: name,
      selected: false,
      change: change(
        [damiAction('SET_REGION', { region: id.toUpperCase() })],
        `${name}에서 다시 골라 줘`,
        false,
      ),
    });
  }
  return options;
}

const TRAVEL_CHOICES: { key: string; label: string; modes: TravelMode[] }[] = [
  { key: 'car', label: '자동차', modes: ['CAR'] },
  { key: 'transit', label: '대중교통', modes: ['TRANSIT'] },
  { key: 'both', label: '둘 다', modes: ['CAR', 'TRANSIT'] },
];

function travelModeOptions({ travelModes }: ConditionEditState): ConditionOption[] {
  return TRAVEL_CHOICES.map(({ key, label, modes }) => {
    const selected =
      modes.length === travelModes.length && modes.every((mode) => travelModes.includes(mode));
    const by = key === 'both' ? '자동차나 대중교통으로' : withRo(label);
    return {
      key,
      label,
      selected,
      change: selected
        ? null
        : change(
            [damiAction('SET_TRAVEL_MODES', { travelModes: modes })],
            `${by} 가기 좋은 곳으로 다시 골라 줘`,
          ),
    };
  });
}

// 하나를 고르면 바로 바뀌는 조건의 선택지. 달력(날짜)과 여러 개를 고르는 스타일은 따로 다룬다.
export function conditionOptions(
  condition: Exclude<DamiCondition, 'TRIP_DATE' | 'STYLES'>,
  state: ConditionEditState,
): ConditionOption[] {
  switch (condition) {
    case 'COMPANION':
      return companionOptions(state);
    case 'MAP_AREA':
    case 'REGION':
      return regionOptions(condition, state);
    case 'TRAVEL_MODES':
      return travelModeOptions(state);
  }
}

// 고른 날짜가 지금과 같으면 null.
// 날짜를 처음 정하거나 다시 고를 추천이 없으면(hasPlaces) 골라 달라는 말 없이 날짜만 알린다.
export function dateChange(
  startDate: string,
  nights: number,
  tripDate: TripDays | null,
  hasPlaces = true,
): ConditionChange | null {
  if (tripDate && tripDate.nights === nights && toDateString(tripDate.startDate) === startDate) {
    return null;
  }
  const days = formatTripDays(fromDateString(startDate), nights);
  return change(
    [surfaceDateAction(startDate, nights)],
    tripDate && hasPlaces
      ? `${days} ${withRo(formatNights(nights))} 다시 골라 줘`
      : pickedDateText(startDate, nights),
  );
}

// 고른 스타일이 지금과 같으면 null.
export function styleChange(
  picked: StylePreference[],
  current: StylePreference[],
): ConditionChange | null {
  if (picked.length === current.length && picked.every((id) => current.includes(id))) return null;
  if (!picked.length) return conditionRemoval('STYLES', null);
  const styles = STYLE_OPTIONS.filter(({ id }) => picked.includes(id));
  return change(
    [damiAction('SET_STYLES', { styles: styles.map(({ id }) => STYLE_TO_API[id]) })],
    `${styles.map(({ label }) => label).join('·')} 조건으로 다시 골라 줘`,
  );
}

// '이 조건 빼기'. 뺄 수 없으면 null이고 버튼을 숨긴다.
export function conditionRemoval(
  condition: DamiCondition,
  state: Pick<ConditionEditState, 'regionId' | 'hasBasketItems'> | null,
): ConditionChange | null {
  switch (condition) {
    case 'MAP_AREA':
    case 'REGION':
      // 바구니는 한 지역만 담는다. 담은 곳이 있는데 지역만 빼면 어느 지역 바구니인지 알 수 없다.
      if (state?.hasBasketItems) return null;
      return change(
        state?.regionId ? [damiAction('SET_REGION')] : [],
        '지역은 상관없이 다시 골라 줘',
        false,
      );
    case 'TRIP_DATE':
      return change([damiAction('SET_TRIP_DATE')], '날짜는 나중에 정할게. 다시 골라 줘');
    case 'COMPANION':
      return change([damiAction('SET_COMPANION')], '누구와 가는지는 상관없이 다시 골라 줘');
    case 'STYLES':
      return change(
        [damiAction('SET_STYLES', { styles: [] })],
        '여행 취향은 상관없이 다시 골라 줘',
      );
    // 앱은 이동수단을 늘 하나 이상 둔다.
    case 'TRAVEL_MODES':
      return null;
  }
}

export interface DateShortcut {
  label: string;
  change: ConditionChange;
}

// 날짜를 고치는 동안 입력창 위에 둘 칩.
export function dateShortcuts(tripDate: TripDays | null, hasPlaces = true): DateShortcut[] {
  if (!tripDate) return [];
  const start = toDateString(tripDate.startDate);
  const { nights } = tripDate;
  const longer = nights < MAX_NIGHTS ? dateChange(start, nights + 1, tripDate, hasPlaces) : null;
  const dayTrip = dateChange(start, 0, tripDate, hasPlaces);
  const removal = conditionRemoval('TRIP_DATE', null);
  return [
    { label: '하루 더', change: longer },
    { label: '당일치기로', change: dayTrip },
    { label: '날짜는 나중에', change: removal },
  ].filter((shortcut): shortcut is DateShortcut => shortcut.change !== null);
}
