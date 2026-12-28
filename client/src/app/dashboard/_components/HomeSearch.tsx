"use client";

import { Search01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";
import { REGION_LABELS, REGIONS } from "@/types/region";

const LABEL = "장소, 지역 이름으로 검색";

// "하동", "하동군", "영주시"처럼 지역 이름만 적었으면 그 지역으로, 아니면 모든 지역에서 찾는다.
function toExploreHref(text: string): string {
  const query = text.trim();
  if (!query) return "/explore";
  const region = REGIONS.find((option) =>
    ["", "군", "시"].some((unit) => query === REGION_LABELS[option] + unit),
  );
  const params = new URLSearchParams(region ? { region } : { q: query });
  return `/explore?${params}`;
}

export function HomeSearch() {
  const router = useRouter();
  const [text, setText] = useState("");

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    router.push(toExploreHref(text));
  }

  return (
    // biome-ignore lint/a11y/useSemanticElements: <search>를 아직 모르는 브라우저와 낭독기가 있다
    <form
      role="search"
      onSubmit={handleSubmit}
      className="flex h-full items-center rounded-lg border border-input bg-background pr-3 shadow-xs has-[input:focus]:border-ring has-[input:focus]:ring-[3px] has-[input:focus]:ring-ring/30"
    >
      <button
        type="submit"
        aria-label="검색"
        className={cn(
          FOCUS_CLASS,
          "flex h-full w-10 flex-none items-center justify-center rounded-lg text-muted-foreground transition-colors hover:text-foreground max-md:w-11 pointer-coarse:w-11",
        )}
      >
        <HugeiconsIcon icon={Search01Icon} size={16} strokeWidth={2} />
      </button>
      <input
        type="search"
        aria-label={LABEL}
        placeholder={LABEL}
        autoComplete="off"
        enterKeyHint="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        // 16px보다 작으면 iOS가 화면을 확대한다.
        className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm pointer-coarse:text-base"
      />
    </form>
  );
}
