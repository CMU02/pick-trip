import type { AiConsentKind } from '../services/aiConsent';

export const AI_CONSENT_TITLES: Record<AiConsentKind, string> = {
  chat: '담이와 대화하기 전에',
  itinerary: 'AI로 일정을 만들기 전에',
};

// 동의는 한 번만 받으므로, 어디서 물어도 대화와 일정에서 보내는 것을 모두 알린다.
// 보내는 내용을 바꾸면 services/aiConsent.ts의 버전도 올려 다시 동의를 받는다.
export const AI_CONSENT_INTRO =
  '담이의 답과 일정은 AI가 만들어요. 이때 아래 내용을 미국의 AI 회사 Anthropic에 보내요.';
export const AI_CONSENT_POINTS = [
  '보내는 것: 담이와 나눈 대화, 여행 조건, 바구니에 담은 곳',
  '보내지 않는 것: 계정 이름, 이메일',
  '보관: 보통 30일 안에 지워요',
  'AI 학습에는 쓰지 않아요',
];

export const AI_CONSENT_WARNING = '이름이나 연락처는 대화에 적지 마세요.';
