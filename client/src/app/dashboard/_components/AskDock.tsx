"use client";

import { ArrowUp02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { DamiFace } from "@/components/DamiFace";
import { FOCUS_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";
import { useDamiStore } from "@/stores/damiStore";
import { REGION_LABELS, REGIONS } from "@/types/region";

const EXAMPLE_TAILS = [
  " 당일치기, 아이와 함께",
  " 1박 2일, 부모님과",
  ", 실내 위주",
];

// 지역이 셋보다 적거나 많아도 맞도록 지역을 돌려 쓴다.
const EXAMPLES = EXAMPLE_TAILS.map(
  (tail, i) => `${REGION_LABELS[REGIONS[i % REGIONS.length]]}${tail}`,
);

// 랜딩의 AskForm처럼 첫 문장을 주소에 싣지 않고 스토어로 넘긴다.
export function AskDock() {
  const router = useRouter();
  const [text, setText] = useState("");

  function ask(question: string) {
    if (question.trim()) useDamiStore.getState().queueDraft(question.trim());
    router.push("/chat");
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    ask(text);
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="pointer-events-auto rounded-lg border border-input bg-background shadow-md transition-shadow focus-within:border-ring has-[input:focus]:ring-[3px] has-[input:focus]:ring-foreground/20"
    >
      <div className="flex items-center gap-3 px-4 pt-3 pb-0.5">
        <DamiFace className="size-8 flex-none rounded-full" />
        <label htmlFor="home-ask" className="sr-only">
          담이에게 물어보기
        </label>
        <input
          id="home-ask"
          value={text}
          maxLength={500}
          autoComplete="off"
          enterKeyHint="send"
          placeholder={`예: ${EXAMPLES[0]} 가요`}
          onChange={(event) => setText(event.target.value)}
          className="h-9 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
      </div>
      <div className="flex items-center gap-2 py-2 pr-2.5 pl-3 md:pb-2.5">
        {/* 옆으로 넘기는 칸이 잘라 내는 focus 테두리만큼 안쪽에 여백을 둔다. */}
        <div className="flex min-w-0 flex-1 gap-1.5 overflow-x-auto p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {EXAMPLES.map((example) => (
            <button
              key={example}
              type="button"
              onClick={() => ask(example)}
              className={SMALL_BUTTON_CLASS}
            >
              {example}
            </button>
          ))}
        </div>
        <button
          type="submit"
          aria-label="보내기"
          className={cn(
            FOCUS_CLASS,
            "flex size-9 flex-none items-center justify-center rounded-md bg-primary text-primary-foreground transition-colors hover:bg-[#ae2f26] max-md:size-11 pointer-coarse:size-11",
          )}
        >
          <HugeiconsIcon icon={ArrowUp02Icon} size={16} strokeWidth={2.4} />
        </button>
      </div>
    </form>
  );
}
