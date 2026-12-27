import { describe, expect, it, vi } from 'vitest';
import type { DamiChatMessage, DamiLocalAction } from '../hooks/useDamiChat';
import type { DamiAction, DamiReply } from '../types/dami';
import { mapDockChips } from './mapDockChips';

vi.mock('../services/apiClient', () => ({ apiClient: {} }));

type Input = Parameters<typeof mapDockChips>[0];

const chipsOf = (over: Partial<Input> = {}) =>
  mapDockChips({
    view: 'chat',
    full: false,
    typing: false,
    awaiting: false,
    hasChat: true,
    regionName: '하동',
    hasTripRegion: true,
    peek: null,
    replyBarShown: false,
    editing: null,
    dateDraft: null,
    tripDate: null,
    replies: [],
    hasPlaces: true,
    ctx: { selectedIds: [], regionId: 'hadong', hasBasketItems: false },
    ...over,
  });
const labels = (over?: Partial<Input>) => chipsOf(over).map(({ label }) => label);

const reply = (suggestions: string[], kind?: string, actions: Partial<DamiAction>[] = []) =>
  ({
    role: 'dami',
    change: null,
    reply: {
      places: [],
      actions,
      suggestions,
      surface: kind ? { parts: [{ kind }], places: {} } : null,
    } as unknown as DamiReply,
  }) as DamiChatMessage;
const local = (mood: 'sad' | 'neutral' | 'thinking', ...actions: DamiLocalAction[]) =>
  ({ role: 'dami-local', text: '', mood, actions }) as DamiChatMessage;

const QUESTIONS = ['아이랑 갈 만한 곳', '이 근처 맛집', '이번 달 축제', '비 와도 좋은 곳'];

describe('요약을 볼 때', () => {
  it('추천 질문을 입력창에 채우고, 대화가 있으면 이어 보기를 먼저 둔다', () => {
    const chips = chipsOf({ view: 'summary', hasChat: false });
    expect(chips.map(({ label }) => label)).toEqual(QUESTIONS);
    expect(chips.every((chip) => chip.kind === 'fill' && chip.text === chip.label)).toBe(true);
    expect(labels({ view: 'summary' })).toEqual([
      '담이 대화 이어 보기',
      '이 근처 맛집',
      '이번 달 축제',
    ]);
  });

  it('여행 지역이 없으면 채우는 글에 보고 있는 지역 이름을 넣는다', () => {
    const chips = chipsOf({ view: 'summary', hasChat: false, hasTripRegion: false });
    expect(chips.map(({ label }) => label)).toEqual(QUESTIONS);
    expect(chips.every((chip) => chip.kind === 'fill' && chip.text.includes('하동'))).toBe(true);
  });
});

describe('간단 정보를 볼 때', () => {
  const peek = { name: '불일폭포', fromAnswer: false };

  it('그 장소에 대해 물을 말을 준다', () => {
    expect(labels({ view: 'summary', peek })).toEqual([
      '불일폭포, 아이도 괜찮아?',
      '불일폭포 근처 맛집',
      '다른 곳도 보여 줘',
    ]);
    const [, near] = chipsOf({ peek });
    expect(labels({ peek })).toEqual(['불일폭포도 괜찮아?', '근처 맛집']);
    expect(near).toMatchObject({ kind: 'fill', text: '불일폭포 근처 맛집' });
  });

  it('답을 기다리거나 답이 와 있으면 요약으로 가는 칩을 둔다', () => {
    expect(labels({ peek, awaiting: true, replyBarShown: true })).toEqual(['지도 요약 보기']);
    expect(labels({ peek, replyBarShown: true }).at(-1)).toBe('지도 요약 보기');
  });
});

describe('대화할 때', () => {
  it('쓰는 중이거나 크게 볼 때는 비우고, 기다릴 때는 요약 보기만 둔다', () => {
    expect(labels({ typing: true })).toEqual([]);
    expect(labels({ full: true })).toEqual([]);
    expect(labels({ awaiting: true })).toEqual(['지도 요약 보기']);
  });

  it('담이가 건넨 말은 그대로 보내고, 없으면 추천 질문을 둔다', () => {
    const [first, last] = chipsOf({ replies: [reply(['주차 편한 곳만'])] });
    expect(first).toEqual({ label: '주차 편한 곳만', kind: 'say', text: '주차 편한 곳만' });
    expect(last.kind).toBe('showSummary');
    expect(labels({ replies: [reply([])] })).toEqual([...QUESTIONS, '지도 요약 보기']);
    expect(labels({ replies: [reply(['가'], 'AskDami')] })).toEqual(['지도 요약 보기']);
  });

  it('날짜나 동행을 묻는 중이면 답할 말만 둔다', () => {
    const asking = [reply([], 'DatePicker')];
    expect(labels({ replies: asking })).toEqual(['이번 주말', '다음 주말', '아직 못 정했어']);
    expect(labels({ replies: [reply(['다음 달'], 'DatePicker')] })).toEqual(['다음 달']);
    expect(labels({ replies: [reply([], 'CompanionPicker')] })[0]).toBe('혼자 가');
    expect(chipsOf({ replies: asking, dateDraft: '2027-01-09' })).toMatchObject([
      { label: '당일치기', nights: 0 },
      { label: '1박 2일', nights: 1, startDate: '2027-01-09' },
      { label: '2박 3일', nights: 2 },
    ]);
    // 다른 조건을 고치는 동안에는 달력이 가려져 있다.
    expect(labels({ replies: asking, dateDraft: '2027-01-09', editing: 'COMPANION' })).toEqual([
      '이번 주말',
      '다음 주말',
      '아직 못 정했어',
    ]);
  });

  it('달력 안에 박 수 칩이 있으면 입력창 위에 또 두지 않는다', () => {
    const message = reply(['다음 달'], 'DatePicker');
    if (message.role === 'dami') {
      Object.assign(message.reply, {
        step: 'DATE',
        surface: { parts: [{ kind: 'DatePicker' }], places: {}, trip: { nights: 1 } },
      });
    }
    expect(labels({ replies: [message], dateDraft: '2027-01-09' })).toEqual(['다음 달']);
  });

  it('장소 단계에서는 버튼과 겹치는 말을 빼고, 버튼이 없으면 남긴다', () => {
    const at = (step: string, suggestions: string[], ...regions: string[]) => {
      const message = reply(suggestions);
      if (message.role === 'dami') {
        const places = regions.map((regionId, i) => ({ content: { id: `${i}`, regionId } }));
        Object.assign(message.reply, { step, places });
      }
      return labels({ replies: [message] });
    };
    const chips = ['이걸로 정할게', '다른 곳도 볼래', '주차 편한 곳만'];
    expect(at('PLACES', chips, 'hadong', 'hadong')).toEqual(['주차 편한 곳만', '지도 요약 보기']);
    expect(at('PLACES', ['다른 곳도 볼래', '맛집은?'])).toEqual(['맛집은?', '지도 요약 보기']);
    expect(at('PLACES', ['다른 곳도 볼래'], 'hadong', 'yeongju')[0]).toBe('다른 곳도 볼래');
    const closed = ['날짜를 바꿀래', '그대로 둘래'];
    expect(at('CLOSED', closed, 'hadong')).toEqual([...closed, '지도 요약 보기']);
  });

  it('답을 못 받으면 추천 질문을, 횟수를 다 썼으면 요약 보기만 둔다', () => {
    const failed = local('sad', { kind: 'retry', text: '질문' }, { kind: 'explore' });
    expect(labels({ replies: [failed] })).toEqual([...QUESTIONS, '지도 요약 보기']);
    const spent = local('sad', { kind: 'login' }, { kind: 'explore' });
    expect(labels({ replies: [spent] })).toEqual(['지도 요약 보기']);
  });

  it('지역을 그대로 두면 바꾼 뒤의 제안 대신 지금 지역에서 이어 갈 말을 둔다', () => {
    const moving = reply(['부석사 근처 맛집'], undefined, [
      { type: 'SET_REGION', region: 'YEONGJU' },
    ]);
    expect(labels({ replies: [moving, local('neutral')] })).toEqual([
      '영주는 어떤 곳이야?',
      '하동에서 더 추천해 줘',
      '지도 요약 보기',
    ]);
    expect(labels({ replies: [reply(['가']), local('thinking')] })[0]).toBe('가');
  });
});

describe('날짜를 고칠 때', () => {
  it('지금 날짜에서 바로 바꿀 칩을, 떠나는 날을 골랐으면 묵는 날을 둔다', () => {
    const editing = 'TRIP_DATE';
    const tripDate = {
      startDate: new Date(2027, 0, 9),
      nights: 1,
      durationType: '1night',
    } as unknown as Input['tripDate'];
    expect(labels({ editing, tripDate })).toEqual(['하루 더', '당일치기로', '날짜는 나중에']);
    expect(labels({ editing, tripDate, dateDraft: '2027-01-16' })[1]).toBe('1박 2일');
    expect(labels({ editing })[0]).toBe('이번 주말');
  });
});
