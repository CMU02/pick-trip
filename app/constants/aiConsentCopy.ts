import type { AiConsentKind } from '../services/aiConsent';

interface AiConsentCopy {
  title: string;
  intro: string;
  points: string[];
}

const NOT_SENT = '보내지 않는 것: 계정 이름, 이메일';
const KEPT = '보관: 보통 30일 안에 지워요';
const NO_TRAINING = 'AI 학습에는 쓰지 않아요';

// 보내는 내용을 바꾸면 services/aiConsent.ts의 버전도 올려 다시 동의를 받는다.
export const AI_CONSENT_COPY: Record<AiConsentKind, AiConsentCopy> = {
  chat: {
    title: '담이와 대화하기 전에',
    intro: '담이는 AI예요. 답을 만들려고 아래 내용을 미국의 AI 회사 Anthropic에 보내요.',
    points: ['보내는 것: 대화 내용, 여행 조건, 바구니에 담은 곳', NOT_SENT, KEPT, NO_TRAINING],
  },
  itinerary: {
    title: 'AI로 일정을 만들기 전에',
    intro: 'AI가 일정을 짜려고 아래 내용을 미국의 AI 회사 Anthropic에 보내요.',
    points: ['보내는 것: 여행 조건, 바구니에 담은 곳', NOT_SENT, KEPT, NO_TRAINING],
  },
};

export const AI_CONSENT_WARNING = '이름이나 연락처는 대화에 적지 마세요.';
