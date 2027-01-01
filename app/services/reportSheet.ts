import type { ReportInput, ReportReason } from '../types/report';
import { type ReportResult, sendReport } from './reportService';

const SENT = '신고했어요. 확인하고 고칠게요.';
const ERRORS = {
  failed: '보내지 못했어요. 다시 눌러 주세요',
  limited: '오늘은 더 신고할 수 없어요. 내일 다시 시도해 주세요',
} as const;

// 신고할 글과, 접수된 뒤 깃발을 채우는 일
export type ReportSubject = Pick<ReportInput, 'target' | 'content' | 'question'> & {
  onReported: () => void;
};

export interface ReportSheetState {
  open: boolean;
  // 닫힌 뒤에도 창이 사라지는 동안 글이 바뀌지 않게 남겨 둔다.
  subject: ReportSubject | null;
  reason: ReportReason | null;
  detail: string;
  status: 'editing' | 'sending' | 'failed' | 'limited';
  // 화면 위에 잠깐 띄울 안내. 같은 말도 다시 띄우도록 부를 때마다 새 객체다.
  notice: { text: string } | null;
}

// 신고 창 하나의 상태. 어느 화면의 깃발이든 이 창을 열고, 창은 앱 맨 위(ReportHost)에 하나만 있다.
export function createReportSheet(send: (report: ReportInput) => Promise<ReportResult>) {
  let state: ReportSheetState = {
    open: false,
    subject: null,
    reason: null,
    detail: '',
    status: 'editing',
    notice: null,
  };
  const listeners = new Set<() => void>();
  const set = (next: Partial<ReportSheetState>) => {
    state = { ...state, ...next };
    for (const listener of listeners) listener();
  };
  const editable = () => state.open && state.status !== 'sending';

  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    errorText: () =>
      state.status === 'failed' || state.status === 'limited' ? ERRORS[state.status] : null,
    open: (subject: ReportSubject) => {
      if (!state.open) set({ open: true, subject, reason: null, detail: '', status: 'editing' });
    },
    close: () => {
      if (editable()) set({ open: false });
    },
    pickReason: (reason: ReportReason) => {
      if (editable()) set({ reason });
    },
    writeDetail: (detail: string) => {
      if (editable()) set({ detail });
    },
    // 렌더를 기다리지 않은 상태로 가려 연달아 눌러도 한 번만 보낸다.
    submit: async () => {
      const { subject, reason, detail } = state;
      if (!editable() || !subject || !reason) return;
      set({ status: 'sending' });
      const { onReported, ...content } = subject;
      const result = await send({ ...content, reason, detail });
      if (result !== 'sent') {
        set({ status: result });
        return;
      }
      set({ open: false, status: 'editing', notice: { text: SENT } });
      onReported();
    },
    notify: (text: string) => set({ notice: { text } }),
  };
}

export const reportSheet = createReportSheet(sendReport);
