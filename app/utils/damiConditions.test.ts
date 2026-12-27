import { describe, expect, it } from 'vitest';
import type { DamiChatMessage } from '../hooks/useDamiChat';
import type { DamiAction, DamiReply } from '../types/dami';
import {
  answersTripDate,
  conditionChips,
  type DamiConditionState,
  formatTripDays,
  replyConditionChips,
  toConditionState,
} from './damiConditions';

const state = (over: Partial<DamiConditionState> = {}): DamiConditionState => ({
  regionName: '하동',
  tripDate: { startDate: new Date(2027, 0, 9), durationType: '1night', nights: 1 },
  companion: 'whole_family',
  companionNote: null,
  travelModes: ['CAR'],
  stylePrefs: ['less_walking', 'food_focused'],
  ...over,
});

const reply = (over: Partial<DamiReply> = {}): DamiReply => ({
  text: '좋아요',
  mood: 'happy',
  places: [],
  actions: [],
  suggestions: [],
  missing: [],
  readyToPlan: false,
  conditions: null,
  step: null,
  companionNote: null,
  surface: null,
  ...over,
});

const action = (type: DamiAction['type']) => ({ type }) as DamiAction;
const labels = (r: DamiReply, s: DamiConditionState) => conditionChips(r, s).map((c) => c.label);

describe('conditionChips', () => {
  it('labels every condition in a fixed order', () => {
    const chips = conditionChips(
      reply({
        conditions: ['STYLES', 'TRAVEL_MODES', 'COMPANION', 'TRIP_DATE', 'REGION'],
      }),
      state(),
    );
    expect(chips).toEqual([
      { key: 'REGION', label: '하동 전체', editable: true },
      { key: 'TRIP_DATE', label: '1월 9–10일 · 1박 2일', editable: true },
      { key: 'COMPANION', label: '가족과 함께', editable: true },
      { key: 'TRAVEL_MODES', label: '자동차로', editable: true },
      { key: 'STYLES', label: '걷기 적게·음식 위주', editable: true },
    ]);
  });

  it('map area works without a region, the whole region does not', () => {
    const none = state({ regionName: null });
    expect(labels(reply({ conditions: ['MAP_AREA'] }), state())).toEqual(['하동 근처']);
    expect(labels(reply({ conditions: ['MAP_AREA'] }), none)).toEqual(['지금 보는 곳 근처']);
    expect(labels(reply({ conditions: ['REGION'] }), none)).toEqual([]);
  });

  it('a companion outside the choices is shown in their words', () => {
    const r = reply({ conditions: ['COMPANION'] });
    expect(labels(r, state({ companion: null, companionNote: '친구들과' }))).toEqual(['친구들과']);
    expect(labels(r, state({ companion: 'with_kids', companionNote: '친구들과' }))).toEqual([
      '아이와 함께',
    ]);
  });

  it('no value, no chip', () => {
    expect(
      labels(
        reply({ conditions: ['TRIP_DATE', 'COMPANION', 'TRAVEL_MODES', 'STYLES'] }),
        state({ tripDate: null, companion: null, travelModes: [], stylePrefs: [] }),
      ),
    ).toEqual([]);
  });

  it('two travel modes', () => {
    expect(
      labels(reply({ conditions: ['TRAVEL_MODES'] }), state({ travelModes: ['CAR', 'TRANSIT'] })),
    ).toEqual(['자동차·대중교통으로']);
  });

  it('an old server falls back to what this reply set', () => {
    const r = reply({ actions: [action('SET_COMPANION'), action('ADD_PLACES')] });
    expect(labels(r, state())).toEqual(['가족과 함께']);
    expect(labels(reply({ ...r, conditions: [] }), state())).toEqual([]);
    expect(
      labels(
        reply({ companionNote: '친구들과' }),
        state({ companion: null, companionNote: '친구들과' }),
      ),
    ).toEqual(['친구들과']);
  });
});

describe('formatTripDays', () => {
  it('covers a day trip, one month, two months and two years', () => {
    expect(formatTripDays(new Date(2027, 0, 9), 0)).toBe('1월 9일');
    expect(formatTripDays(new Date(2027, 0, 9), 2)).toBe('1월 9–11일');
    expect(formatTripDays(new Date(2027, 0, 30), 2)).toBe('1월 30일–2월 1일');
    expect(formatTripDays(new Date(2027, 11, 31), 1)).toBe('12월 31일–1월 1일');
  });
});

describe('replyConditionChips', () => {
  const dami = (
    frozenConditions?: DamiConditionState,
  ): Extract<DamiChatMessage, { role: 'dami' }> => ({
    role: 'dami',
    reply: reply({ conditions: ['COMPANION'] }),
    change: null,
    frozenConditions,
  });
  const live = state({ companion: 'with_parents' });

  it('the last reply follows the current trip, earlier ones stay frozen', () => {
    const old = dami(state({ companion: 'with_kids' }));
    const last = dami();
    const messages: DamiChatMessage[] = [old, { role: 'user', text: '또' }, last];
    expect(replyConditionChips(last, messages, live)[0].label).toBe('부모님과 함께');
    expect(replyConditionChips(old, messages, live)[0].label).toBe('아이와 함께');
  });
});

describe('answersTripDate', () => {
  const dami = (over: Partial<DamiReply> = {}): Extract<DamiChatMessage, { role: 'dami' }> => ({
    role: 'dami',
    reply: reply(over),
    change: null,
  });
  const user: DamiChatMessage = { role: 'user', text: '1월 9일부터 1박 2일' };
  const asked = dami({
    surface: {
      surfaceId: 's',
      parts: [{ kind: 'DatePicker', id: 'd' }],
      places: {},
      compareFacts: {},
      trip: { startDate: null, nights: null, companion: null, travelModes: [] },
    },
  });

  it('a date picked on the calendar counts though the server sends no action', () => {
    const last = dami({ conditions: [] });
    expect(answersTripDate(last, [asked, user, last])).toBe(true);
  });

  it('a date said in words, or used for the answer', () => {
    const said = dami({ actions: [action('SET_TRIP_DATE')] });
    const used = dami({ conditions: ['TRIP_DATE'] });
    expect(answersTripDate(said, [said])).toBe(true);
    expect(answersTripDate(used, [used])).toBe(true);
  });

  it('an answer that has nothing to do with the date', () => {
    const other = dami();
    const last = dami({ conditions: ['COMPANION'] });
    expect(answersTripDate(last, [asked, user, other, user, last])).toBe(false);
  });
});

describe('toConditionState', () => {
  it('uses the first region only', () => {
    const app = {
      selectedRegions: ['yeongju', 'hadong'],
      tripDate: null,
      companion: null,
      travelModes: [],
      stylePrefs: [],
    };
    expect(toConditionState(app, '친구들과')).toMatchObject({
      regionName: '영주',
      companionNote: '친구들과',
    });
    expect(toConditionState({ ...app, selectedRegions: [] }, null).regionName).toBeNull();
  });
});
