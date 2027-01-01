import type { ReportInput } from '../types/report';
import { clipText } from '../utils/clipText';
import { apiClient } from './apiClient';
import { getDeviceId } from './deviceId';

const MAX_CONTENT = 4000;
const MAX_QUESTION = 500;
export const MAX_REPORT_DETAIL = 300;
const TIMEOUT_MS = 15000;

// limited: 하루에 받을 수 있는 신고를 넘었다.
export type ReportResult = 'sent' | 'limited' | 'failed';

async function post(report: ReportInput, signal: AbortSignal): Promise<void> {
  const { target, reason, content, question, detail } = report;
  // 기기 번호는 하루 한도를 세는 데만 쓰인다. 읽지 못해도 신고는 보낸다.
  const deviceId = await getDeviceId().catch(() => null);
  if (signal.aborted) return;
  await apiClient.post(
    '/dami/reports',
    {
      target,
      reason,
      content: clipText(content, MAX_CONTENT),
      question: question && clipText(question, MAX_QUESTION),
      detail: clipText(detail.trim(), MAX_REPORT_DETAIL) || null,
    },
    { timeout: TIMEOUT_MS, signal, headers: deviceId ? { 'X-Device-Id': deviceId } : {} },
  );
}

// 담이 답이나 AI 일정을 신고한다. 기기 번호 읽기와 토큰 갱신까지 합쳐 15초 안에 끝나지 않으면 실패로 본다.
export async function sendReport(report: ReportInput): Promise<ReportResult> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(new Error('신고 시간 초과'));
    }, TIMEOUT_MS);
  });
  try {
    await Promise.race([post(report, controller.signal), timeout]);
    return 'sent';
  } catch (error) {
    console.warn('[report] 신고 실패', error);
    return (error as { code?: unknown } | null)?.code === 'AI_REPORT_RATE_LIMITED'
      ? 'limited'
      : 'failed';
  } finally {
    clearTimeout(timer);
  }
}
