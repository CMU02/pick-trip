"use client";

import { type CSSProperties, type ReactNode, useEffect, useRef } from "react";

import { cn } from "@/lib/utils";

import styles from "./landing.module.css";

interface RevealProps {
  children: ReactNode;
  // rise: 아래에서 솟아오른다(담이). 기본은 흐릿하게 떠오른다.
  effect?: "fade" | "rise";
  delayMs?: number;
  className?: string;
}

// 화면에 들어오면 한 번 나타나는 상자. 숨기는 일은 CSS가 첫 화면부터 맡고
// (JS가 없거나 동작 줄이기면 숨기지 않는다) 여기서는 data-in만 붙인다.
export function Reveal({
  children,
  effect = "fade",
  delayMs = 0,
  className,
}: RevealProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        // 빠르게 지나쳐 이미 위로 넘어간 것도 나타난 것으로 친다.
        if (!entry.isIntersecting && entry.boundingClientRect.top > 0) return;
        element.setAttribute("data-in", "");
        observer.disconnect();
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    // 솟아오르는 요소는 자기 자리 밖에 있으므로 부모를 지켜본다.
    observer.observe(
      effect === "rise" ? (element.parentElement ?? element) : element,
    );
    return () => observer.disconnect();
  }, [effect]);

  return (
    <div
      ref={ref}
      className={cn(effect === "rise" ? styles.rise : styles.reveal, className)}
      style={{ "--delay": `${delayMs}ms` } as CSSProperties}
    >
      {children}
    </div>
  );
}
