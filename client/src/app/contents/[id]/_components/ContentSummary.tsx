"use client";

import { useEffect, useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";

/** 소개 글. 접어도 전체 글은 HTML에 남는다. */
export function ContentSummary({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  // 버튼은 실제로 잘렸을 때만 둔다. 서버 HTML에는 없어서, 스크립트가 없으면
  // 동작하지 않는 버튼이 보이지 않는다.
  const [clipped, setClipped] = useState(false);
  const ref = useRef<HTMLParagraphElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    const el = ref.current;
    // 펼친 동안에는 잴 수 없다. 접기 버튼이 남도록 마지막 값을 둔다.
    if (!el || expanded) return;
    const measure = () => {
      // 휴대폰에서 지도를 보는 동안에는 감춰져 높이가 0이다. 그때 버튼을 빼면 돌아왔을 때
      // 버튼만큼 밀려 보던 자리가 어긋난다.
      if (el.clientHeight === 0) return;
      setClipped(el.scrollHeight > el.clientHeight + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [expanded]);

  function toggle() {
    flushSync(() => setExpanded((value) => !value));
    // 긴 글을 접으면 누른 버튼이 화면 위로 사라진다.
    if (expanded) buttonRef.current?.scrollIntoView?.({ block: "nearest" });
  }

  return (
    <div>
      <p
        ref={ref}
        id={id}
        className={cn(
          "max-w-[44em] text-[15px] leading-6 whitespace-pre-line [text-wrap:pretty]",
          // 스크립트가 없으면 펼칠 수 없으니 접지도 않는다.
          !expanded && "[@media(scripting:enabled)]:line-clamp-3",
        )}
      >
        {text}
      </p>
      {clipped && (
        <button
          ref={buttonRef}
          type="button"
          aria-expanded={expanded}
          aria-controls={id}
          onClick={toggle}
          className={cn(
            FOCUS_CLASS,
            "mt-1 inline-flex min-h-8 items-center rounded-sm text-sm text-muted-foreground underline underline-offset-3 transition-colors hover:text-foreground max-md:min-h-11 max-md:min-w-11 pointer-coarse:min-h-11 pointer-coarse:min-w-11",
          )}
        >
          {expanded ? "접기" : "더 보기"}
        </button>
      )}
    </div>
  );
}
