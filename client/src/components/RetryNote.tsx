"use client";

import { useEffect, useRef } from "react";

interface RetryNoteProps {
  text: string;
  onRetry: () => void;
  isBusy?: boolean;
  // 다시 받아 버튼이 사라지면 초점을 옮길 제목의 id. 묶음까지 사라졌으면 화면 제목으로
  // 옮긴다. 두 제목에는 tabIndex={-1}이 있어야 한다.
  headingId: string;
  buttonClassName: string;
}

/** 묶음 하나를 불러오지 못했을 때의 안내. */
export function RetryNote({
  text,
  onRetry,
  isBusy = false,
  headingId,
  buttonClassName,
}: RetryNoteProps) {
  const hasRetried = useRef(false);

  useEffect(
    () => () => {
      // 기다리는 사이 다른 곳으로 옮긴 초점은 빼앗지 않는다.
      if (!hasRetried.current || document.activeElement !== document.body) {
        return;
      }
      const heading =
        document.getElementById(headingId) ?? document.querySelector("h1");
      heading?.focus({ preventScroll: true });
    },
    [headingId],
  );

  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-3 rounded-[14px] border border-border px-4 py-4"
    >
      <p className="mr-auto text-[15px] text-muted-foreground">{text}</p>
      <button
        type="button"
        // disabled로 끄면 누른 버튼에서 초점이 사라진다.
        aria-disabled={isBusy}
        onClick={() => {
          if (isBusy) return;
          hasRetried.current = true;
          onRetry();
        }}
        className={`${buttonClassName} aria-disabled:opacity-50`}
      >
        다시 시도
      </button>
    </div>
  );
}
