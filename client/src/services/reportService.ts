import { clipText } from "@/lib/clipText";
import { getDeviceId } from "@/lib/deviceId";

import { apiClient } from "./apiClient";

// 서버 DTO 상한.
const MAX_CONTENT = 4000;
const MAX_QUESTION = 500;
export const MAX_REPORT_DETAIL = 300;
const TIMEOUT_MS = 15000;

export type AiReportTarget = "DAMI_REPLY" | "ITINERARY";
export type AiReportReason = "OFFENSIVE" | "DANGEROUS" | "INACCURATE" | "OTHER";

export interface AiReport {
  target: AiReportTarget;
  reason: AiReportReason;
  // 담이의 답이나 일정의 AI 설명.
  content: string;
  // 바로 앞 질문.
  question: string | null;
  detail: string | null;
}

/** AI가 쓴 글을 신고한다. 누가 신고했는지는 남기지 않으므로 로그인 정보를 싣지 않는다. */
export async function sendAiReport({
  target,
  reason,
  content,
  question,
  detail,
}: AiReport): Promise<void> {
  await apiClient.post(
    "/api/v1/dami/reports",
    {
      target,
      reason,
      content: clipText(content, MAX_CONTENT),
      question: clipText(question?.trim() ?? "", MAX_QUESTION) || null,
      detail: clipText(detail?.trim() ?? "", MAX_REPORT_DETAIL) || null,
    },
    { timeout: TIMEOUT_MS, headers: { "X-Device-Id": getDeviceId() } },
  );
}
