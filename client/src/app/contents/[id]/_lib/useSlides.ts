import { type KeyboardEvent, useEffect, useRef, useState } from "react";

interface SlidesOptions {
  initialIndex?: number;
  onChange?: (index: number) => void;
}

/**
 * 옆으로 넘기는 사진 줄. 손으로 넘기는 것은 브라우저의 스크롤에 맡기고, 버튼과 키보드도
 * 같은 스크롤을 움직인다.
 */
export function useSlides(
  count: number,
  { initialIndex = 0, onChange }: SlidesOptions = {},
) {
  const [index, setIndex] = useState(initialIndex);
  const trackRef = useRef<HTMLDivElement>(null);
  // 버튼으로 넘기는 중이면 갈 곳. 지나가는 동안의 스크롤로 번호가 되돌아가지 않게 한다.
  const targetRef = useRef<number | null>(null);
  // 화면을 다시 그리기 전에 거듭 눌러도 이어서 넘어가게 지금 번호를 바로 적는다.
  const indexRef = useRef(initialIndex);

  // 폭이 바뀌면 같은 스크롤 자리에 다른 사진이 온다. 보던 사진에 다시 맞춘다.
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let width = track.clientWidth;
    const observer = new ResizeObserver(() => {
      if (track.clientWidth === width) return;
      width = track.clientWidth;
      targetRef.current = null;
      track.scrollLeft = indexRef.current * width;
    });
    observer.observe(track);
    return () => observer.disconnect();
  }, []);

  function show(next: number) {
    setIndex(next);
    if (next === indexRef.current) return;
    indexRef.current = next;
    onChange?.(next);
  }

  /** 움직임 없이 바로 그 사진에 맞춘다. */
  function jump(next: number) {
    const track = trackRef.current;
    targetRef.current = null;
    if (track) track.scrollLeft = next * track.clientWidth;
    show(next);
  }

  function move(delta: 1 | -1) {
    const track = trackRef.current;
    if (!track || count < 2) return;
    const next = (indexRef.current + delta + count) % count;
    const isStill = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    targetRef.current = next;
    track.scrollTo?.({
      left: next * track.clientWidth,
      behavior: isStill ? "instant" : "smooth",
    });
    // 사진에 초점이 있었으면 보이는 사진으로 함께 옮긴다.
    if (track.contains(document.activeElement)) {
      const slide = track.children[next];
      if (slide instanceof HTMLElement) slide.focus({ preventScroll: true });
    }
    show(next);
  }

  function handleScroll() {
    const track = trackRef.current;
    if (!track || track.clientWidth === 0) return;
    const { scrollLeft, clientWidth } = track;
    const target = targetRef.current;
    if (target !== null) {
      if (Math.abs(scrollLeft - target * clientWidth) < 2) {
        targetRef.current = null;
      }
      return;
    }
    const at = Math.round(scrollLeft / clientWidth);
    show(Math.max(0, Math.min(at, count - 1)));
  }

  // 넘어가는 중에 손을 대면 그때부터는 손을 따른다.
  function release() {
    targetRef.current = null;
  }

  function handleKeyDown(event: KeyboardEvent) {
    // Alt+왼쪽은 브라우저의 뒤로 가기다.
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    event.preventDefault();
    move(event.key === "ArrowLeft" ? -1 : 1);
  }

  return {
    index,
    trackRef,
    jump,
    move,
    handleKeyDown,
    trackHandlers: {
      onScroll: handleScroll,
      onPointerDown: release,
      onWheel: release,
    },
  };
}
