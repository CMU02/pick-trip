// biome-ignore-all lint/style/useNamingConvention: 조건 키가 서버 enum 이름(대문자)을 그대로 따른다

import { STYLE_OPTIONS } from '../constants/companions';
import { REGIONS } from '../constants/regions';
import type { DamiChatMessage } from '../hooks/useDamiChat';
import type { CompanionType, StylePreference } from '../types/companion';
import type { DamiActionType, DamiCondition, DamiReply } from '../types/dami';
import type { TravelMode } from '../types/itinerary';
import type { TripDate } from '../types/trip';
import { withRo } from './josa';
import { addDays, fromDateString } from './tripDate';

// 이번 답을 고를 때 쓴 조건을 말풍선 아래 칩으로 보여 줄 때의 판단만 모았다.

export interface DamiConditionState {
  regionName: string | null;
  tripDate: TripDate | null;
  companion: CompanionType | null;
  companionNote: string | null;
  travelModes: TravelMode[];
  stylePrefs: StylePreference[];
}

export interface DamiConditionChip {
  key: DamiCondition;
  label: string;
  editable: boolean;
}

const CONDITION_ORDER: DamiCondition[] = [
  'MAP_AREA',
  'REGION',
  'TRIP_DATE',
  'COMPANION',
  'TRAVEL_MODES',
  'STYLES',
];

const CONDITION_OF_ACTION: Partial<Record<DamiActionType, DamiCondition>> = {
  SET_REGION: 'REGION',
  SET_TRIP_DATE: 'TRIP_DATE',
  SET_COMPANION: 'COMPANION',
  SET_TRAVEL_MODES: 'TRAVEL_MODES',
  SET_STYLES: 'STYLES',
};

const COMPANION_CHIPS: Record<CompanionType, string> = {
  with_kids: '아이와 함께',
  with_parents: '부모님과 함께',
  whole_family: '가족과 함께',
};

const MODE_NAMES: Record<TravelMode, string> = { CAR: '자동차', TRANSIT: '대중교통' };

export function formatNights(nights: number): string {
  return nights <= 0 ? '당일치기' : `${nights}박 ${nights + 1}일`;
}

const formatMonthDay = (date: Date) => `${date.getMonth() + 1}월 ${date.getDate()}일`;

// "1월 9–10일", 달을 넘기면 "1월 30일–2월 1일", 당일치기는 "1월 9일".
export function formatTripDays(startDate: Date, nights: number): string {
  if (nights <= 0) return formatMonthDay(startDate);
  const end = addDays(startDate, nights);
  return startDate.getMonth() === end.getMonth() && startDate.getFullYear() === end.getFullYear()
    ? `${startDate.getMonth() + 1}월 ${startDate.getDate()}–${end.getDate()}일`
    : `${formatMonthDay(startDate)}–${formatMonthDay(end)}`;
}

// 고른 날짜를 담이에게 보낼 말로. "1월 9일부터 1박 2일", 당일치기는 "1월 9일 당일치기로".
export function pickedDateText(startDate: string, nights: number): string {
  const day = formatMonthDay(fromDateString(startDate));
  return nights <= 0 ? `${day} ${withRo(formatNights(0))}` : `${day}부터 ${formatNights(nights)}`;
}

function conditionLabel(key: DamiCondition, state: DamiConditionState): string | null {
  switch (key) {
    case 'MAP_AREA':
      return state.regionName ? `${state.regionName} 근처` : '지금 보는 곳 근처';
    case 'REGION':
      return state.regionName ? `${state.regionName} 전체` : null;
    case 'TRIP_DATE': {
      if (!state.tripDate) return null;
      const { startDate, nights } = state.tripDate;
      return `${formatTripDays(startDate, nights)} · ${formatNights(nights)}`;
    }
    case 'COMPANION':
      return state.companion ? COMPANION_CHIPS[state.companion] : state.companionNote;
    case 'TRAVEL_MODES':
      return state.travelModes.length
        ? withRo(state.travelModes.map((mode) => MODE_NAMES[mode]).join('·'))
        : null;
    case 'STYLES':
      return (
        STYLE_OPTIONS.filter((style) => state.stylePrefs.includes(style.id))
          .map((style) => style.label)
          .join('·') || null
      );
  }
}

// 서버가 조건을 보내지 않으면(예전 서버) 이번 답이 정한 것만 칩으로 만든다.
export function conditionChips(
  reply: Pick<DamiReply, 'conditions' | 'actions' | 'companionNote'>,
  state: DamiConditionState,
): DamiConditionChip[] {
  const used = new Set<DamiCondition | undefined>(
    reply.conditions ?? [
      ...reply.actions.map((action) => CONDITION_OF_ACTION[action.type]),
      ...(reply.companionNote ? (['COMPANION'] as const) : []),
    ],
  );
  return CONDITION_ORDER.flatMap((key) => {
    const label = used.has(key) ? conditionLabel(key, state) : null;
    return label ? [{ key, label, editable: true }] : [];
  });
}

export function toConditionState(
  app: {
    selectedRegions: string[];
    tripDate: TripDate | null;
    companion: CompanionType | null;
    travelModes: TravelMode[];
    stylePrefs: StylePreference[];
  },
  companionNote: string | null,
): DamiConditionState {
  return {
    regionName: REGIONS.find((region) => region.id === app.selectedRegions[0])?.name ?? null,
    tripDate: app.tripDate,
    companion: app.companion,
    companionNote,
    travelModes: [...app.travelModes],
    stylePrefs: [...app.stylePrefs],
  };
}

// 뒤에 사용자 말이 없는 마지막 담이 답의 자리. 없으면 -1.
export function latestReplyIndex(messages: DamiChatMessage[]): number {
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].role === 'user') return -1;
    if (messages[i].role === 'dami') return i;
  }
  return -1;
}

// 날짜를 알려 준 말에 대한 답인지. '날짜 다시 고르기'를 함께 준다.
// 달력으로 골랐으면 말을 보내기 전에 이미 적용해, 서버는 바뀐 것이 없다고 action을 뺀다.
export function answersTripDate(
  { reply }: Extract<DamiChatMessage, { role: 'dami' }>,
  messages: DamiChatMessage[],
): boolean {
  if (reply.actions.some((action) => action.type === 'SET_TRIP_DATE')) return true;
  if (reply.conditions?.includes('TRIP_DATE')) return true;
  const index = messages.findIndex((m) => m.role === 'dami' && m.reply === reply);
  const previous = messages.slice(0, Math.max(0, index)).findLast((m) => m.role === 'dami');
  return (
    previous?.role === 'dami' &&
    (previous.reply.surface?.parts.some((part) => part.kind === 'DatePicker') ?? false)
  );
}

// 답 하나의 칩. 마지막 답은 지금 상태를, 지난 답은 다음 말을 보낼 때 얼린 값을 따른다.
export function replyConditionChips(
  message: Extract<DamiChatMessage, { role: 'dami' }>,
  messages: DamiChatMessage[],
  live: DamiConditionState,
): DamiConditionChip[] {
  const isLatest = messages[latestReplyIndex(messages)] === message;
  return conditionChips(message.reply, isLatest ? live : (message.frozenConditions ?? live));
}
