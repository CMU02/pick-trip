import { create } from "zustand";

const NOTICE_MS = 4500;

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
