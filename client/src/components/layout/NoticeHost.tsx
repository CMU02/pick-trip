"use client";

import { cn } from "@/lib/utils";
import {
  dismissNotice,
  type Notice,
  useNoticeStore,
} from "@/stores/noticeStore";

import styles from "./shell.module.css";

export function NoticeHost() {
  const notice = useNoticeStore((s) => s.notice);

  // 누른 일이 새 알림을 띄울 수 있어 먼저 닫는다.
  function handleAction(action: NonNullable<Notice["action"]>) {
    dismissNotice();
    action.onAction();
  }

  return (
    // 낭독기가 바뀐 내용을 읽으려면 알림이 없을 때도 자리가 있어야 한다.
    <div
      role="status"
      className={cn(
        styles.notice,
        "pointer-events-none fixed inset-x-4 z-40 flex justify-center md:right-6 md:left-auto",
      )}
    >
      {notice && (
        <div
          key={notice.id}
          className="pointer-events-auto flex min-h-12 items-center gap-3 rounded-xl bg-foreground py-2 pr-2 pl-4 text-sm font-medium text-background shadow-lg max-md:max-w-full max-md:flex-none md:max-w-[420px] motion-safe:animate-in motion-safe:duration-300 motion-safe:fade-in motion-safe:max-md:slide-in-from-top-4 motion-safe:md:slide-in-from-bottom-4"
        >
          <p className="min-w-0 pr-2">{notice.text}</p>
          {notice.action && (
            <button
              type="button"
              onClick={() => notice.action && handleAction(notice.action)}
              className="flex h-9 flex-none items-center rounded-md bg-background/15 px-3 font-semibold outline-none transition-colors hover:bg-background/25 focus-visible:ring-2 focus-visible:ring-background max-md:h-11 pointer-coarse:h-11"
            >
              {notice.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
