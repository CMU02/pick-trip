import { describe, expect, it } from 'vitest';
import type { DamiChatMessage } from '../hooks/useDamiChat';
import { addStop } from '../services/scheduleActions';
import type { ItineraryStop } from '../types/itinerary';
import {
  canReportReply,
  itineraryAiText,
  questionBefore,
  replyAiText,
  reportCopy,
} from './reportContent';

const reply = (text: string, surfaceId?: string) =>
  ({
    role: 'dami',
    change: null,
    reply: { text, surface: surfaceId ? { surfaceId, parts: [] } : null },
  }) as unknown as Extract<DamiChatMessage, { role: 'dami' }>;
const local: DamiChatMessage = { role: 'dami-local', text: '다시', mood: 'sad', actions: [] };

describe('깃발을 둘 말풍선', () => {
  it('담이 답에만 두고 앱이 만든 말풍선에는 두지 않는다', () => {
    expect(canReportReply(reply('안녕하세요'), '안녕하세요')).toBe(true);
    expect(canReportReply(reply('안녕하세요', 'a1'), '안녕하세요')).toBe(true);
    expect(canReportReply(local, '다시')).toBe(false);
    expect(canReportReply({ role: 'user', text: '안녕' }, '안녕')).toBe(false);
    // 앱이 서버에 묻지 않고 띄운 일정 미리보기
    expect(canReportReply(reply('준비됐어요', 'plan-preview-0-3'), '준비됐어요')).toBe(false);
    // 되돌린 뒤 앱이 바꿔 쓴 말
    expect(canReportReply(reply('날짜를 바꿨어요'), '되돌렸어요')).toBe(false);
    expect(canReportReply(reply(' '), ' ')).toBe(false);
  });
});

describe('신고할 담이의 답', () => {
  const place = (name: string, reason: string) => ({ content: { name }, reason }) as never;

  it('함께 보이는 장소의 추천 이유도 한 줄씩 잇는다. 이유가 없는 곳은 뺀다', () => {
    expect(
      replyAiText({
        text: '두 곳을 골랐어요.',
        places: [place('최참판댁', '마당이 넓어요'), place('송림공원', ' ')],
      }),
    ).toBe('두 곳을 골랐어요.\n최참판댁: 마당이 넓어요');
    expect(replyAiText({ text: '안녕하세요', places: [] })).toBe('안녕하세요');
  });
});

describe('바로 앞 질문', () => {
  it('그 답 앞의 가장 가까운 사용자 말이다. 없으면 null', () => {
    const first = reply('첫 답');
    const second = reply('둘째 답');
    const messages: DamiChatMessage[] = [
      first,
      { role: 'user', text: '하나' },
      { role: 'user', text: '둘' },
      local,
      second,
      { role: 'user', text: '셋' },
    ];
    expect(questionBefore(messages, second.reply)).toBe('둘');
    expect(questionBefore(messages, first.reply)).toBeNull();
    expect(questionBefore([], first.reply)).toBeNull();
  });
});

describe('일정의 AI 글', () => {
  const stop = (over: Partial<ItineraryStop>): ItineraryStop => ({
    contentId: 'a',
    day: 1,
    startTime: '09:00',
    endTime: '10:00',
    reason: '',
    addedByAi: false,
    addedForRest: false,
    ...over,
  });

  it('장소별 이유와 메모를 이어 붙이고 빈 글은 뺀다', () => {
    const stops = [
      stop({ reason: '아침에 좋아요', notes: ['주차장이 멀어요'] }),
      stop({ contentId: 'b', reason: ' ' }),
    ];
    expect(itineraryAiText(stops, ['날씨를 봤어요', '순서를 바꿀까요?'])).toBe(
      '아침에 좋아요\n주차장이 멀어요\n날씨를 봤어요\n순서를 바꿀까요?',
    );
  });

  it('어느 장소의 설명인지 알 수 있게 이름을 붙인다', () => {
    const stops = [
      stop({ title: '최참판댁', reason: '마당이 넓어요', notes: ['월요일은 쉬어요'] }),
    ];
    expect(itineraryAiText(stops, [])).toBe('최참판댁: 마당이 넓어요\n최참판댁: 월요일은 쉬어요');
  });

  it('직접 더한 장소의 안내는 AI 글이 아니다', () => {
    expect(itineraryAiText(addStop([], 'c', 1), [])).toBe('');
  });
});

describe('reportCopy', () => {
  it('보내는 것만 알린다', () => {
    expect(reportCopy({ target: 'DAMI_REPLY', question: '질문' }).guide).toBe(
      '담이의 이 답과 바로 앞 질문이 PickTrip 운영팀에 전달돼요. 1년 뒤 지워요.',
    );
    expect(reportCopy({ target: 'DAMI_REPLY', question: null }).guide).toBe(
      '담이의 이 답이 PickTrip 운영팀에 전달돼요. 1년 뒤 지워요.',
    );
    expect(reportCopy({ target: 'ITINERARY', question: null })).toEqual({
      title: '이 일정 설명에 어떤 문제가 있나요?',
      guide: '이 일정의 AI 설명이 PickTrip 운영팀에 전달돼요. 1년 뒤 지워요.',
    });
  });
});
