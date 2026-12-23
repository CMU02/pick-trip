"use client";

import { useEffect, useId, useRef, useState } from "react";

import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";

/** 소개 글. 접어도 전체 글은 HTML에 남는다. */
export function ContentSummary({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  // 버튼은 실제로 잘렸을 때만 둔다. 서버 HTML에는 없어서, 스크립트가 없으면
  // 동작하지 않는 버튼이 보이지 않는다.
  const [clipped, setClipped] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);
  const id = useId();

  useEffect(() => {
    const el = ref.current;
    // 펼친 동안에는 잴 수 없다. 접기 버튼이 남도록 마지막 값을 둔다.
    if (!el || expanded) return;
    const measure = () => setClipped(el.scrollHeight > el.clientHeight + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [expanded]);

  return (
    <div>
      <p
        ref={ref}
        id={id}
        className={cn(
          "max-w-[44em] text-base leading-7 whitespace-pre-line [text-wrap:pretty]",
          // 스크립트가 없으면 펼칠 수 없으니 접지도 않는다.
          !expanded && "[@media(scripting:enabled)]:line-clamp-4",
        )}
      >
        {text}
      </p>
      {clipped && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={() => setExpanded((value) => !value)}
          className={cn(SMALL_BUTTON_CLASS, "mt-3")}
        >
          {expanded ? "접기" : "더 보기"}
        </button>
      )}
    </div>
  );
}
