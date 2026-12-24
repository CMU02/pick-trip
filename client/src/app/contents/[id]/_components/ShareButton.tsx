"use client";

import { Share08Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";

const NOTICE_MS = 3000;

/** 기기의 공유 창을 열고, 없으면 주소를 복사해 알린다. */
export function ShareButton({ title }: { title: string }) {
  const [notice, setNotice] = useState("");

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  async function handleShare() {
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
      setNotice("주소를 복사했어요");
    } catch {
      setNotice("주소를 복사하지 못했어요");
    }
  }

  return (
    <div className="relative">
      <Button
        variant="outline"
        size="icon"
        aria-label="공유하기"
        onClick={handleShare}
      >
        <HugeiconsIcon icon={Share08Icon} size={18} strokeWidth={2} />
      </Button>
      {/* 알림 영역은 늘 있어야 바뀐 글을 화면 읽기 도구가 읽는다. */}
      <p
        aria-live="polite"
        className="absolute top-full left-1/2 z-20 mt-2 -translate-x-1/2 whitespace-nowrap"
      >
        {notice && (
          <span className="block rounded-md bg-foreground px-2.5 py-1 text-[13px] leading-5 text-background">
            {notice}
          </span>
        )}
      </p>
    </div>
  );
}
