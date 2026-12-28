import { describe, expect, it } from 'vitest';
import type { ItinerarySuggestion } from '../types/itinerary';
import { toSuggestionMessage } from './suggestionMessage';

const suggestion = (message: string, swapWithContentId: string | null = 'b') =>
  ({
    type: 'CONGESTION_REORDER',
    message,
    dayIndex: 1,
    contentId: 'a',
    swapWithContentId,
  }) satisfies ItinerarySuggestion;
const nameIn = (names: Record<string, string>) => (id: string) => names[id];
const names = nameIn({ a: '부석사', b: '무섬마을' });
const FIXED = '12시쯤 부석사는 너무 붐빕니다. 무섬마을을 먼저 방문하도록 순서를 바꿀까요?';

describe('toSuggestionMessage', () => {
  it('서버 문구에 이름이 있으면 조사만 맞춘다', () => {
    const message =
      '12시쯤 부석사 [유네스코 세계유산]은(는) 너무 붐빕니다. 무량수전 카페(영주)을(를) 먼저 방문하도록 순서를 바꿀까요?';
    expect(toSuggestionMessage(suggestion(message), names)).toBe(
      '12시쯤 부석사 [유네스코 세계유산]은 너무 붐빕니다. 무량수전 카페(영주)를 먼저 방문하도록 순서를 바꿀까요?',
    );
  });

  it('다른 문구는 그대로 쓴다', () => {
    const message = '오후에 비가 와서 실내 장소와 순서를 바꿀까요?';
    expect(toSuggestionMessage(suggestion(message), names)).toBe(message);
  });

  it.each([
    '12시쯤 은(는) 너무 붐빕니다. 을(를) 먼저 방문하도록 순서를 바꿀까요?',
    '12시쯤 부석사은(는) 너무 붐빕니다. 을(를) 먼저 방문하도록 순서를 바꿀까요?',
    '12시쯤 은(는) 너무 붐빕니다. 무섬마을을(를) 먼저 방문하도록 순서를 바꿀까요?',
    '12시쯤 null은(는) 너무 붐빕니다. null을(를) 먼저 방문하도록 순서를 바꿀까요?',
  ])('이름이 빠졌으면 앱이 아는 이름으로 만든다: %s', (message) => {
    expect(toSuggestionMessage(suggestion(message), names)).toBe(FIXED);
  });

  it('이름을 하나라도 모르면 숨기도록 null을 준다', () => {
    const blank = '12시쯤 은(는) 너무 붐빕니다. 을(를) 먼저 방문하도록 순서를 바꿀까요?';
    expect(toSuggestionMessage(suggestion(blank), nameIn({ a: '부석사' }))).toBeNull();
    expect(toSuggestionMessage(suggestion(blank), nameIn({ a: '부석사', b: '' }))).toBeNull();
    expect(toSuggestionMessage(suggestion(blank, null), names)).toBeNull();
  });
});
