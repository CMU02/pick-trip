"use client";

import { useState } from "react";

import { useAuth } from "@/hooks/useAuth";

// 회원이던 브라우저인데 세션을 거듭 확인하지 못했을 때의 안내.
export function SessionNotice() {
  const { isUnverified, refresh } = useAuth();
  const [isBusy, setIsBusy] = useState(false);

  async function handleRetry() {
    if (isBusy) return;
    setIsBusy(true);
    try {
      await refresh();
    } finally {
      setIsBusy(false);
    }
  }

  return (
    // 상단 바(30)보다 아래, 휴대폰의 지도(20)보다 위.
    // 낭독기가 바뀐 내용을 읽으려면 알릴 것이 없을 때도 자리가 있어야 한다.
    <div
      role="status"
      className="pointer-events-none fixed inset-x-4 top-[calc(var(--header-h)+var(--session-gap))] z-25 flex justify-center"
    >
      {isUnverified && (
        <div
          data-slot="session-notice"
          className="pointer-events-auto flex min-h-12 items-center gap-3 rounded-xl bg-foreground py-2 pr-2 pl-4 text-sm font-medium break-keep text-background shadow-lg motion-safe:animate-in motion-safe:duration-300 motion-safe:fade-in motion-safe:slide-in-from-top-4"
        >
          <p className="min-w-0 pr-2">
            로그인 상태를 확인하지 못했어요. 다시 확인하고 있어요
          </p>
          <button
            type="button"
            // disabled로 끄면 누른 버튼에서 초점이 사라진다.
            aria-disabled={isBusy}
            onClick={() => void handleRetry()}
            className="flex h-9 flex-none items-center rounded-md bg-background/15 px-3 font-semibold outline-none transition-colors hover:bg-background/25 focus-visible:ring-2 focus-visible:ring-background aria-disabled:opacity-50 max-md:h-11 pointer-coarse:h-11"
          >
            다시 시도
          </button>
        </div>
      )}
    </div>
  );
}
