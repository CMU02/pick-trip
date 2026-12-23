"use client";

import { useLinkStatus } from "next/link";

// 링크를 누른 뒤 다음 화면이 준비될 때까지 보여주는 표시. 콘텐츠 상세에는
// 스켈레톤(loading.tsx)이 없어, 누른 반응을 링크에서 보여준다. Link 안에서만
// 나타나고, 빨리 넘어갈 때 깜빡이지 않게 조금 늦게 나타난다.

/** 사진이 있는 링크용. ContentImage에 들어 있어 따로 넣지 않아도 된다. */
export function LinkPendingOverlay() {
  const { pending } = useLinkStatus();
  if (!pending) return null;

  return (
    <span
      aria-hidden="true"
      data-testid="link-pending"
      className="absolute inset-0 flex animate-in items-center justify-center bg-black/25 fade-in fill-mode-both delay-150 motion-reduce:animate-none"
    >
      <span className="size-6 rounded-full border-[3px] border-white/40 border-t-white motion-safe:animate-spin" />
    </span>
  );
}

/** 글자만 있는 링크용. 글자 뒤에 넣는다. */
export function LinkPendingSpinner() {
  const { pending } = useLinkStatus();
  if (!pending) return null;

  return (
    <span
      aria-hidden="true"
      data-testid="link-pending"
      className="ml-1.5 inline-flex animate-in align-middle fade-in fill-mode-both delay-150 motion-reduce:animate-none"
    >
      <span className="size-3 rounded-full border-2 border-current/30 border-t-current motion-safe:animate-spin" />
    </span>
  );
}
