import { create } from "zustand";

const NOTICE_MS = 4500;

/** 회원인지 아직 몰라 할 수 없을 때. */
export const SESSION_CHECKING =
  "로그인 상태를 확인하고 있어요. 잠시 후 다시 눌러 주세요.";

export interface Notice {
  id: number;
  text: string;
  action?: { label: string; onAction(): void };
}

export const useNoticeStore = create<{ notice: Notice | null }>(() => ({
  notice: null,
}));

let lastId = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

export function dismissNotice(): void {
  clearTimeout(timer);
  useNoticeStore.setState({ notice: null });
}

/** 앞 알림을 바꾸고, 잠시 뒤 스스로 사라진다. */
export function showNotice(text: string, action?: Notice["action"]): void {
  clearTimeout(timer);
  lastId += 1;
  useNoticeStore.setState({ notice: { id: lastId, text, action } });
  timer = setTimeout(dismissNotice, NOTICE_MS);
}
