import { describe, expect, it, vi } from 'vitest';

vi.mock('../services/apiClient', () => ({ apiClient: {} }));

import {
  type ConditionEditState,
  conditionOptions,
  conditionRemoval,
  dateChange,
  dateShortcuts,
  styleChange,
} from './mapConditionEdit';

const state = (over: Partial<ConditionEditState> = {}): ConditionEditState => ({
  regionId: 'hadong',
  companion: null,
  companionNote: null,
  travelModes: ['CAR'],
  stylePrefs: [],
  hasBasketItems: false,
  mapAvailable: true,
  ...over,
});
const jan9 = new Date(2027, 0, 9);

describe('동행 선택지', () => {
  it('지금 값은 고른 것으로 보이고 눌러도 바꾸지 않는다', () => {
    const options = conditionOptions('COMPANION', state({ companion: 'whole_family' }));
    expect(options.map(({ label, selected }) => [label, selected])).toEqual([
      ['아이와 함께', false],
      ['부모님과 함께', false],
      ['가족 전체', true],
    ]);
    expect(options[2].change).toBeNull();
    expect(options[1].change).toMatchObject({
      actions: [{ type: 'SET_COMPANION', companion: 'WITH_PARENTS' }],
      prompt: '부모님과 함께 갈 만한 곳으로 다시 골라 줘',
      withMapView: true,
    });
  });

  it('고를 말에 없는 동행은 맨 앞에 고른 값으로 둔다', () => {
    const [first, ...rest] = conditionOptions('COMPANION', state({ companionNote: '친구들과' }));
    expect(first).toMatchObject({ label: '친구들과', selected: true, change: null });
    expect(rest).toHaveLength(3);
  });
});

describe('지역 선택지', () => {
  const labels = (options: ReturnType<typeof conditionOptions>) =>
    options.map(({ label, selected }) => (selected ? `[${label}]` : label));

  it('지금 보는 곳, 지역 전체, 다른 지역 순서다', () => {
    expect(labels(conditionOptions('MAP_AREA', state()))).toEqual([
      '[지금 보는 곳 근처]',
      '하동 전체',
      '영주',
      '예천',
    ]);
    expect(labels(conditionOptions('REGION', state()))).toEqual([
      '지금 보는 곳 근처',
      '[하동 전체]',
      '영주',
      '예천',
    ]);
  });

  it('지도가 없으면 근처를 고를 수 없고, 지역이 없으면 전체도 없다', () => {
    expect(labels(conditionOptions('REGION', state({ mapAvailable: false })))).toEqual([
      '[하동 전체]',
      '영주',
      '예천',
    ]);
    expect(labels(conditionOptions('MAP_AREA', state({ regionId: null })))).toEqual([
      '[지금 보는 곳 근처]',
      '하동',
      '영주',
      '예천',
    ]);
  });

  it('다른 지역을 고르면 지역을 바꾸고 앞 지역의 지도 범위는 보내지 않는다', () => {
    const [near, whole, yeongju] = conditionOptions('REGION', state());
    expect(near.change).toMatchObject({ actions: [], withMapView: true });
    expect(whole.change).toBeNull();
    expect(yeongju.change).toMatchObject({
      actions: [{ type: 'SET_REGION', region: 'YEONGJU' }],
      prompt: '영주에서 다시 골라 줘',
      withMapView: false,
    });
  });
});

it('이동수단은 하나 또는 둘 다 고른다', () => {
  const options = conditionOptions('TRAVEL_MODES', state({ travelModes: ['TRANSIT', 'CAR'] }));
  expect(options.map(({ selected }) => selected)).toEqual([false, false, true]);
  expect(options[1].change).toMatchObject({
    actions: [{ type: 'SET_TRAVEL_MODES', travelModes: ['TRANSIT'] }],
    prompt: '대중교통으로 가기 좋은 곳으로 다시 골라 줘',
  });
});

describe('날짜', () => {
  it('같은 날짜면 바꾸지 않는다', () => {
    const tripDate = { startDate: jan9, nights: 1 };
    expect(dateChange('2027-01-09', 1, tripDate)).toBeNull();
    expect(dateChange('2027-01-09', 2, tripDate)).toMatchObject({
      actions: [{ type: 'SET_TRIP_DATE', startDate: '2027-01-09', nights: 2 }],
      prompt: '1월 9–11일 2박 3일로 다시 골라 줘',
    });
  });

  it('처음 정하거나 다시 고를 추천이 없으면 고른 날짜만 말한다', () => {
    const tripDate = { startDate: jan9, nights: 1 };
    expect(dateChange('2027-01-09', 1, null)?.prompt).toBe('1월 9일부터 1박 2일');
    expect(dateChange('2027-01-09', 0, null)?.prompt).toBe('1월 9일 당일치기로');
    expect(dateChange('2027-01-16', 1, tripDate, false)?.prompt).toBe('1월 16일부터 1박 2일');
  });

  it('바로 고를 수 있는 칩은 바뀌는 것만 준다', () => {
    const labels = (nights: number) =>
      dateShortcuts({ startDate: jan9, nights }).map(({ label }) => label);
    expect(labels(1)).toEqual(['하루 더', '당일치기로', '날짜는 나중에']);
    expect(labels(0)).toEqual(['하루 더', '날짜는 나중에']);
    expect(labels(30)).toEqual(['당일치기로', '날짜는 나중에']);
    expect(dateShortcuts(null)).toEqual([]);
  });
});

it('스타일은 고른 것이 달라졌을 때만 바꾸고, 다 끄면 조건을 뺀다', () => {
  expect(styleChange(['food_focused'], ['food_focused'])).toBeNull();
  expect(styleChange(['food_focused', 'less_walking'], [])).toMatchObject({
    actions: [{ type: 'SET_STYLES', styles: ['LESS_WALKING', 'FOOD_FOCUSED'] }],
    prompt: '걷기 적게·음식 위주 조건으로 다시 골라 줘',
  });
  expect(styleChange([], ['food_focused'])).toEqual(conditionRemoval('STYLES', null));
});

describe('이 조건 빼기', () => {
  it('이동수단과, 바구니에 담은 곳이 있을 때의 지역은 뺄 수 없다', () => {
    expect(conditionRemoval('TRAVEL_MODES', state())).toBeNull();
    expect(conditionRemoval('REGION', state({ hasBasketItems: true }))).toBeNull();
    expect(conditionRemoval('REGION', state())?.actions).toMatchObject([
      { type: 'SET_REGION', region: null },
    ]);
    expect(conditionRemoval('MAP_AREA', state({ regionId: null }))?.actions).toEqual([]);
    expect(conditionRemoval('COMPANION', state())?.actions).toMatchObject([
      { type: 'SET_COMPANION', companion: null },
    ]);
  });
});
