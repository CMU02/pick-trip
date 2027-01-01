export type ReportTarget = 'DAMI_REPLY' | 'ITINERARY';
export type ReportReason = 'OFFENSIVE' | 'DANGEROUS' | 'INACCURATE' | 'OTHER';

export interface ReportInput {
  target: ReportTarget;
  reason: ReportReason;
  // 담이의 답 또는 일정의 AI 설명
  content: string;
  // 바로 앞 질문. 없으면 null.
  question: string | null;
  detail: string;
}
