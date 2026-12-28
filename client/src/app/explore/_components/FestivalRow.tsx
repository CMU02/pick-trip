"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useId, useRef, useState } from "react";

import { LinkPendingSpinner } from "@/components/LinkPending";
import { FOCUS_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { Icon } from "@/components/ui/icon";
import { useFestivals } from "@/hooks/useFestivals";
import { cn } from "@/lib/utils";
import { townOf } from "@/lib/weekPicks";
import { REGION_LABELS, type Region } from "@/types/region";

const CARD_CLASS =
  "flex h-16 w-[236px] flex-none snap-start scroll-ml-4 md:scroll-ml-5 rounded-xl";

/** 고른 지역의 축제. 옆으로 넘겨 본다. 없으면 아무것도 그리지 않는다. */
export function FestivalRow({ region }: { region: Region }) {
  const { festivals, isLoading } = useFestivals(region);
  const headingId = useId();
  const listRef = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ hasPrevious: false, hasNext: false });
  const count = festivals.length;

  function measure() {
    const list = listRef.current;
    if (!list) return;
    const { scrollLeft, scrollWidth, clientWidth } = list;
    const hasPrevious = scrollLeft > 1;
    const hasNext = scrollLeft + clientWidth < scrollWidth - 1;
    setEnds((now) =>
      now.hasPrevious === hasPrevious && now.hasNext === hasNext
        ? now
        : { hasPrevious, hasNext },
    );
  }

  const handleResize = useEffectEvent(measure);
  useEffect(() => {
    if (count === 0 || !listRef.current) return;
    const observer = new ResizeObserver(() => handleResize());
    observer.observe(listRef.current);
    return () => observer.disconnect();
  }, [count]);

  if (count === 0 && !isLoading) return null;

  // 끝에 닿아도 버튼을 끄지 않는다. 끄면 누르던 버튼에서 초점이 사라진다.
  function handleMove(direction: 1 | -1) {
    const list = listRef.current;
    if (!list || !(direction === 1 ? ends.hasNext : ends.hasPrevious)) return;
    list.scrollBy({ left: direction * list.clientWidth * 0.8 });
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2.5">
      {/* 화살표는 폭을 잰 뒤에 나온다. 그때 아래가 밀리지 않게 처음부터 그 높이로 둔다. */}
      <div className="flex min-h-8 items-center justify-between gap-3 md:pointer-coarse:min-h-11">
        <h2 id={headingId} className="text-base leading-6 font-semibold">
          {REGION_LABELS[region]} 축제
        </h2>
        {(ends.hasPrevious || ends.hasNext) && (
          <div className="flex gap-1.5 max-md:hidden">
            <ArrowButton
              label="앞의 축제"
              icon="chevron-left"
              isEnd={!ends.hasPrevious}
              onClick={() => handleMove(-1)}
            />
            <ArrowButton
              label="다음 축제"
              icon="chevron-right"
              isEnd={!ends.hasNext}
              onClick={() => handleMove(1)}
            />
          </div>
        )}
      </div>
      {count === 0 ? (
        <div
          aria-hidden="true"
          className="-mx-4 flex gap-2.5 overflow-hidden px-4 py-0.5 md:-mx-5 md:px-5"
        >
          {["first", "second", "third"].map((key) => (
            <div
              key={key}
              className={cn(
                CARD_CLASS,
                "animate-pulse bg-muted motion-reduce:animate-none",
              )}
            />
          ))}
        </div>
      ) : (
        // 화면 끝까지 넘겨 볼 수 있게 본문 여백만큼 넓힌다.
        <ul
          ref={listRef}
          onScroll={measure}
          className="-mx-4 flex snap-x gap-2.5 overflow-x-auto px-4 py-0.5 [scrollbar-width:none] motion-safe:scroll-smooth md:-mx-5 md:px-5 [&::-webkit-scrollbar]:hidden"
        >
          {festivals.map(({ id, name, address }) => (
            <li key={id} className="flex-none">
              <Link
                href={`/contents/${encodeURIComponent(id)}`}
                className={cn(
                  FOCUS_CLASS,
                  CARD_CLASS,
                  "items-center gap-3 border border-border bg-card px-2.5 transition-colors hover:border-ring focus-visible:-outline-offset-2",
                )}
              >
                <span className="grid size-11 flex-none place-items-center rounded-[10px] bg-primary/8 text-primary">
                  <Icon name="calendar" size={18} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm leading-5 font-semibold">
                    {name}
                  </span>
                  <span className="block truncate text-[13px] leading-[18px] text-muted-foreground">
                    축제 · {townOf(address) || REGION_LABELS[region]}
                  </span>
                </span>
                <LinkPendingSpinner />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

interface ArrowButtonProps {
  label: string;
  icon: "chevron-left" | "chevron-right";
  isEnd: boolean;
  onClick: () => void;
}

function ArrowButton({ label, icon, isEnd, onClick }: ArrowButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={isEnd}
      onClick={onClick}
      className={cn(SMALL_BUTTON_CLASS, "w-8 px-0 aria-disabled:opacity-40")}
    >
      <Icon name={icon} size={18} />
    </button>
  );
}
