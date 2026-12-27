import { askedNightsOf, replyLayout } from '../components/dami/a2ui/surfaceRules';
import type { CardContext } from '../components/dami/damiCardRules';
import { replySuggestions } from '../components/dami/stepButtons';
import { REGIONS } from '../constants/regions';
import type { DamiChatMessage } from '../hooks/useDamiChat';
import type { DamiCondition } from '../types/dami';
import type { TripDate } from '../types/trip';
import { formatNights } from './damiConditions';
import { withEunNeun } from './josa';
import { type ConditionChange, dateShortcuts } from './mapConditionEdit';

// 지도 홈 입력창 위에 어떤 칩을 둘지 정한다. 누르면 하는 일은 화면이 맡는다.

type MapDockAction =
  // 추천 질문. 입력창에 채워 고칠 수 있게 한다.
  | { kind: 'fill'; text: string }
  // 담이가 건넨 다음 말. 그대로 보낸다.
  | { kind: 'say'; text: string }
  | { kind: 'openChat' }
  | { kind: 'showSummary' }
  // 달력에서 떠나는 날만 고른 동안 며칠 묵을지
  | { kind: 'nights'; startDate: string; nights: number }
  | { kind: 'condition'; change: ConditionChange };

export type MapDockChip = { label: string } & MapDockAction;

interface MapDockChipsInput {
  view: 'summary' | 'chat';
  // 대화 전체 보기. 제안을 대화 안에 그리므로 칩을 두지 않는다.
  full: boolean;
  // 질문을 쓰는 중
  typing: boolean;
  awaiting: boolean;
  hasChat: boolean;
  regionName: string;
  // 여행 지역이 정해졌는지. 아니면 서버가 지역을 모르므로 질문에 지역 이름을 넣는다.
  hasTripRegion: boolean;
  peek: { name: string; fromAnswer: boolean } | null;
  // 간단 정보 위에 담이의 접은 줄이 떠 있는지
  replyBarShown: boolean;
  editing: DamiCondition | null;
  // 달력에서 떠나는 날만 고른 동안의 날짜
  dateDraft: string | null;
  tripDate: TripDate | null;
  // 최근 질문에 담이가 한 말
  replies: DamiChatMessage[];
  hasPlaces: boolean;
  // 답 아래 단계 버튼과 겹치는 말을 가려내는 데 쓴다.
  ctx: CardContext;
}

const fill = (label: string, text = label): MapDockChip => ({ label, kind: 'fill', text });
const say = (label: string): MapDockChip => ({ label, kind: 'say', text: label });

const SUMMARY: MapDockChip = { label: '지도 요약 보기', kind: 'showSummary' };
const RESUME: MapDockChip = { label: '담이 대화 이어 보기', kind: 'openChat' };
// 담이가 다음 말을 함께 주지 않았을 때 둔다.
const DATE_ANSWERS = ['이번 주말', '다음 주말', '아직 못 정했어'].map(say);
const COMPANION_ANSWERS = ['혼자 가', '친구랑 가', '아직 안 정했어'].map(say);

export function mapQuestions(regionName: string, hasTripRegion: boolean): MapDockChip[] {
  if (hasTripRegion) {
    return ['아이랑 갈 만한 곳', '이 근처 맛집', '이번 달 축제', '비 와도 좋은 곳'].map((label) =>
      fill(label),
    );
  }
  return [
    fill('아이랑 갈 만한 곳', `${regionName}에서 아이랑 갈 만한 곳`),
    fill('이 근처 맛집', `이 근처 ${regionName} 맛집`),
    fill('이번 달 축제', `${regionName} 이번 달 축제`),
    fill('비 와도 좋은 곳', `${regionName}에서 비 와도 좋은 곳`),
  ];
}

function peekQuestions(name: string, wantsMore: boolean): MapDockChip[] {
  return wantsMore
    ? [fill(`${name}, 아이도 괜찮아?`), fill(`${name} 근처 맛집`), fill('다른 곳도 보여 줘')]
    : [fill(`${name}도 괜찮아?`), fill('근처 맛집', `${name} 근처 맛집`)];
}

const nightChips = (startDate: string): MapDockChip[] =>
  [0, 1, 2].map((nights) => ({
    label: formatNights(nights),
    kind: 'nights',
    startDate,
    nights,
  }));

const regionNameOf = (id: string | null | undefined) =>
  REGIONS.find((region) => region.id === id?.toLowerCase())?.name;

function replyChips(input: MapDockChipsInput, questions: MapDockChip[]): MapDockChip[] {
  const { replies, dateDraft, regionName } = input;
  const last = replies.at(-1);
  const reply = replies.findLast((message) => message.role === 'dami')?.reply;

  if (last?.role === 'dami-local') {
    // 바꾸지 않기로 했으니 바꾼 뒤를 두고 한 제안은 맞지 않는다.
    if (last.mood === 'neutral') {
      const to = regionNameOf(
        reply?.actions.find((action) => action.type === 'SET_REGION')?.region,
      );
      return [
        ...(to ? [say(`${withEunNeun(to)} 어떤 곳이야?`)] : []),
        say(`${regionName}에서 더 추천해 줘`),
        SUMMARY,
      ];
    }
    if (!reply) {
      const has = (kind: string) => last.actions.some((action) => action.kind === kind);
      // 오늘 물을 수 있는 횟수를 다 썼으면 새 질문을 권하지 않는다.
      const spent = !has('retry') && (has('login') || has('explore'));
      return spent ? [SUMMARY] : [...questions, SUMMARY];
    }
  }

  if (!reply) return [...questions, SUMMARY];
  const suggestions = replySuggestions(reply, input.ctx).map(say);
  if (last?.role === 'dami') {
    // 담이가 묻는 중이면 답할 말만 둔다.
    const asks = (kind: string) => reply.surface?.parts.some((part) => part.kind === kind);
    if (asks('DatePicker')) {
      // 다른 조건을 고치는 동안에는 달력이 가려져 있어, 고르던 날짜에 박 수를 묻지 않는다.
      // 달력 안에 박 수 칩이 있으면 같은 칩을 또 두지 않는다.
      if (dateDraft && !input.editing && askedNightsOf(reply) === null) {
        return nightChips(dateDraft);
      }
      return suggestions.length ? suggestions : DATE_ANSWERS;
    }
    if (asks('CompanionPicker')) return suggestions.length ? suggestions : COMPANION_ANSWERS;
  }
  if (!replyLayout(reply).showSuggestions) return [SUMMARY];
  return [...(suggestions.length ? suggestions : questions), SUMMARY];
}

export function mapDockChips(input: MapDockChipsInput): MapDockChip[] {
  const { view, full, typing, awaiting, hasChat, peek, replyBarShown, editing } = input;
  const questions = mapQuestions(input.regionName, input.hasTripRegion);
  if (peek) {
    if (view === 'chat' && awaiting) return [SUMMARY];
    const asks = peekQuestions(peek.name, view === 'summary' || peek.fromAnswer);
    return replyBarShown ? [...asks, SUMMARY] : asks;
  }
  if (view === 'summary') return hasChat ? [RESUME, ...questions.slice(1, 3)] : questions;
  if (full || typing) return [];
  if (awaiting) return [SUMMARY];
  if (editing === 'TRIP_DATE') {
    const { dateDraft, tripDate, hasPlaces } = input;
    if (dateDraft) return nightChips(dateDraft);
    const shortcuts = dateShortcuts(tripDate, hasPlaces);
    return shortcuts.length
      ? shortcuts.map(({ label, change }) => ({ label, kind: 'condition', change }))
      : DATE_ANSWERS;
  }
  return replyChips(input, questions);
}
