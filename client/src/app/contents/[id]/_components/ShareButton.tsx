"use client";

import { Share08Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

import { Button } from "@/components/ui/button";
import { showNotice } from "@/stores/noticeStore";

interface ShareButtonProps {
  title: string;
  className?: string;
}

async function sharePage(title: string) {
  // 예전에 색인된 ?from= 주소나 추적 파라미터로 들어와도 원래 주소만 보낸다.
  const url = `${window.location.origin}${window.location.pathname}`;

  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title, url });
      return;
    } catch (err) {
      // 공유 창을 닫은 것은 실패가 아니다. 그 밖의 실패는 복사로 넘어간다.
      if ((err as { name?: string } | null)?.name === "AbortError") return;
    }
  }

  try {
    await navigator.clipboard.writeText(url);
    showNotice("링크를 복사했어요");
  } catch {
    showNotice("링크를 복사하지 못했어요");
  }
}

/** 기기의 공유 창을 열고, 없으면 주소를 복사해 알린다. */
export function ShareButton({ title, className }: ShareButtonProps) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label="공유하기"
      className={className}
      onClick={() => void sharePage(title)}
    >
      <HugeiconsIcon icon={Share08Icon} size={18} strokeWidth={2} />
    </Button>
  );
}
