import { CATEGORIES } from '../constants/categories';
import type { Content } from '../types/content';
import type { IoniconName } from '../types/icon';
import { getAddressArea } from './addressArea';
import { formatTripDays } from './damiConditions';
import type { AnswerPlace, MapAnswer } from './mapAnswer';
import { fromDateString, toDateString } from './tripDate';
import { toUseTimeLines } from './useTimeLines';

// 지도에서 핀을 눌렀을 때 나오는 간단 정보에 무엇을 어떻게 적을지 정한다.

export type PeekFactKind = 'period' | 'hours' | 'closed' | 'parking';

export interface PeekFact {
  kind: PeekFactKind;
  icon: IoniconName;
  // 한 줄로 줄인 값. 뺀 내용이 있으면 …로 끝난다.
  text: string;
  // 화면 읽기에는 빼지 않은 값을 준다.
  accessibilityLabel: string;
}

type FactSource = Pick<
  Content,
  'useTime' | 'restDate' | 'parking' | 'eventStartDate' | 'eventEndDate'
>;

// 카드 한 줄에 들어가는 글자 수 어림값
const FACT_MAX_LENGTH = 24;
const DAY_MS = 24 * 60 * 60 * 1000;
// 알려 주는 것이 없는 조각. "운영시간"처럼 이름만 있는 줄도 뺀다.
const UNKNOWN = /^(?:-|\.|정보\s*없음|(?:이용|운영|영업)\s*시간\s*[:：]?|휴무일\s*[:：]?)?$/;

// TourAPI 원문을 뜻이 끊기지 않는 조각으로 나눈다. "[금요일]" 같은 구분은 바로 뒤 값에 붙인다.
function toPieces(raw: string | null): string[] {
  if (!raw) return [];
  const plain = raw
    .replace(/<br\s*\/?>|<\/p>/gi, '\n')
    .replace(/<\/?[a-z][^<>]*>/gi, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&');
  const pieces: string[] = [];
  let header = '';
  for (const { kind, text } of toUseTimeLines(plain)) {
    const value = text
      .replace(/\s+/g, ' ')
      .replace(/(\d{1,2}:\d{2}) ?[~～∼–-] ?(?=\d{1,2}:\d{2})/g, '$1–');
    if (kind === 'header') {
      if (header) pieces.push(header);
      header = value;
      continue;
    }
    const [first, ...rest] = value.split(' / ');
    pieces.push(header ? `${header} ${first}` : first, ...rest);
    header = '';
  }
  if (header) pieces.push(header);
  return pieces.filter((piece) => !UNKNOWN.test(piece));
}

// 조각 중간을 자르면 "10:00–1"처럼 다른 값으로 읽힌다. 들어가는 조각까지만 두고 더 있다고 알린다.
// 첫 조각부터 길면 그대로 두고 화면의 말줄임에 맡긴다.
function clipPieces(pieces: string[]): string {
  let text = pieces[0];
  let used = 1;
  while (used < pieces.length) {
    const next = `${text} · ${pieces[used]}`;
    if (next.length > FACT_MAX_LENGTH) break;
    text = next;
    used += 1;
  }
  return used < pieces.length ? `${text} …` : text;
}

function hoursFact(raw: string | null): PeekFact | null {
  const pieces = toPieces(raw);
  if (!pieces.length) return null;
  pieces[0] = pieces[0].replace(/^(?:이용|운영|영업)\s*시간\s*[:：]?\s*(?=\S)/, '');
  return {
    kind: 'hours',
    icon: 'time-outline',
    text: clipPieces(pieces),
    accessibilityLabel: `운영시간 ${pieces.join(', ')}`,
  };
}

const NEVER_CLOSED = /^(?:연중\s*무휴|무휴|(?:휴무일?\s*)?없음)$/;
const WEEKDAYS_ONLY =
  /^(?:매주 ?)?[월화수목금토일](?:요일)?(?: ?[,·/] ?[월화수목금토일](?:요일)?)*$/;
const SAYS_CLOSED = /휴무|휴관|휴업|휴장|휴점|휴원|무휴|쉼|쉬는|쉽니다|개방|운영|영업/;

function closedFact(raw: string | null): PeekFact | null {
  const pieces = toPieces(raw);
  if (!pieces.length) return null;
  pieces[0] = pieces[0].replace(/^휴무일?\s*[:：]\s*(?=\S)/, '');
  let text = clipPieces(pieces);
  if (NEVER_CLOSED.test(text)) text = '연중무휴';
  else if (WEEKDAYS_ONLY.test(text)) text = `${text} 휴무`;
  // "매월 첫째 주 월요일"만 적으면 여는 날로 읽힌다.
  else if (!SAYS_CLOSED.test(text)) text = `휴무: ${text}`;
  return {
    kind: 'closed',
    icon: 'calendar-outline',
    text,
    accessibilityLabel: `휴무일 ${pieces.join(', ')}`,
  };
}

function parkingFact(raw: string | null): PeekFact | null {
  const pieces = toPieces(raw);
  if (!pieces.length) return null;
  const named = (text: string) => {
    if (/^(?:가능|있음)$/.test(text)) return '주차 가능';
    if (/^(?:불가|불가능)$/.test(text)) return '주차 불가';
    if (text === '없음') return '주차장 없음';
    if (text.includes('주차')) return text;
    return /^(?:가능|불가)/.test(text) ? `주차 ${text}` : `주차: ${text}`;
  };
  return {
    kind: 'parking',
    icon: 'car-outline',
    text: named(clipPieces(pieces)),
    accessibilityLabel: named(pieces.join(', ')),
  };
}

// 저장된 축제 정보는 지난해 것일 수 있다. 올해가 아니면 연도를, 이미 끝났으면 끝났다고 함께 적는다.
export function formatEventPeriod(
  start: string | null,
  end: string | null,
  today: string,
): string | null {
  const known = (value: string | null) =>
    value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  const from = known(start);
  const to = known(end);
  const base = from ?? to;
  if (!base) return null;
  const year = base.slice(0, 4) === today.slice(0, 4) ? '' : `${base.slice(0, 4)}년 `;
  const day = formatTripDays(fromDateString(base), 0);
  if (!from) return `${year}${day}까지${base < today ? ' · 종료' : ''}`;
  if (!to || to < from) return `${year}${day}부터`;
  const days = Math.round((fromDateString(to).getTime() - fromDateString(from).getTime()) / DAY_MS);
  const period = formatTripDays(fromDateString(from), days);
  return `${year}${period}${to < today ? ' · 종료' : ''}`;
}

function periodFact(content: FactSource, today: string): PeekFact | null {
  const text = formatEventPeriod(content.eventStartDate, content.eventEndDate, today);
  return text
    ? { kind: 'period', icon: 'calendar-outline', text, accessibilityLabel: `여는 기간 ${text}` }
    : null;
}

export function peekFacts(content: FactSource, today = toDateString(new Date())): PeekFact[] {
  return [
    periodFact(content, today),
    hoursFact(content.useTime),
    closedFact(content.restDate),
    parkingFact(content.parking),
  ].filter((fact): fact is PeekFact => fact !== null);
}

// "문화 · 악양면"
export function peekMeta(content: Pick<Content, 'category' | 'address'>): string {
  return [
    CATEGORIES.find((category) => category.id === content.category)?.label,
    getAddressArea(content.address),
  ]
    .filter(Boolean)
    .join(' · ');
}

export interface PeekSteps {
  // 1부터 센다.
  position: number;
  total: number;
  prevId: string | null;
  nextId: string | null;
}

export interface PeekPlace {
  content: Content;
  // 지도 핀 번호와 추천한 이유. 추천에서 연 것이 아니면 null.
  number: number | null;
  reason: string | null;
  // 추천한 곳을 앞뒤로 넘길 때. 한 곳이거나 추천이 아니면 null.
  steps: PeekSteps | null;
}

// 누른 핀의 장소. 새 답이 오거나 지역이 바뀌어 아는 장소가 아니면 null.
export function findPeekPlace(
  { contentId, fromAnswer }: { contentId: string; fromAnswer: boolean },
  answer: MapAnswer | null,
  contents: Content[],
): PeekPlace | null {
  const cards = answer?.cards ?? [];
  const same = (place: AnswerPlace) => place.content.id === contentId;
  const index = cards.findIndex(same);
  const recommended = cards[index] ?? answer?.compared.find(same);
  if (fromAnswer && recommended) {
    return {
      content: recommended.content,
      number: recommended.number,
      reason: recommended.reason || null,
      steps:
        index >= 0 && cards.length > 1
          ? {
              position: index + 1,
              total: cards.length,
              prevId: cards[index - 1]?.content.id ?? null,
              nextId: cards[index + 1]?.content.id ?? null,
            }
          : null,
    };
  }
  const content = contents.find(({ id }) => id === contentId) ?? recommended?.content;
  return content ? { content, number: null, reason: null, steps: null } : null;
}

// 지역이 바뀐 순간, 보던 장소가 새 지역의 것이 아닌지. 지역이 그대로면 담이가 추천한 다른 지역 장소도 계속 본다.
export const peekLeftBehind = (place: PeekPlace | null, fromRegionId: string, toRegionId: string) =>
  fromRegionId !== toRegionId && place !== null && place.content.regionId !== toRegionId;

export type PeekReturnTo = 'summary' | 'folded' | 'full' | 'answer' | 'compare' | 'date';

// 간단 정보 윗줄의 돌아가기 문구. null이면 돌아갈 곳을 적지 않고 닫기(X)만 둔다.
export function peekBackLabel({
  returnTo,
  place,
  recommendedCount,
  replyBarShown,
}: {
  returnTo: PeekReturnTo;
  place: Pick<PeekPlace, 'steps' | 'number'>;
  // 지금 답이 추천한 곳 수(카드 수)
  recommendedCount: number;
  // 위에 담이의 접은 줄이 떠 있는지. 그 줄이 돌아가는 길이라 여기서는 X만 둔다.
  replyBarShown: boolean;
}): string | null {
  if (replyBarShown) return null;
  switch (returnTo) {
    case 'summary':
    case 'folded':
      return null;
    case 'full':
      return '전체 대화로 돌아가기';
    case 'compare':
      return '비교로 돌아가기';
    case 'date':
      return '날짜 고르기로 돌아가기';
    case 'answer':
      if (place.steps) return `추천 ${place.steps.total}곳`;
      if (place.number !== null || recommendedCount === 0) return null;
      return `추천 ${recommendedCount}곳으로 돌아가기`;
  }
}
