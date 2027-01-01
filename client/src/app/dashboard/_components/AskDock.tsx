"use client";

import { ArrowUp02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";

import { DamiFace } from "@/components/DamiFace";
import { FOCUS_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";
import { requestAiConsent } from "@/stores/aiConsentStore";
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

const CHIP_CLASS = cn(SMALL_BUTTON_CLASS, "rounded-full");

// 랜딩의 AskForm처럼 첫 문장을 주소에 싣지 않고 스토어로 넘긴다.
export function AskDock() {
  const router = useRouter();
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const hasTalk = useDamiStore((s) => s.hydrated && s.messages.length > 0);

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const draft = text.trim();
    if (!draft) {
      router.push("/chat");
      return;
    }
    requestAiConsent("talk", () => {
      useDamiStore.getState().queueDraft(draft);
      router.push("/chat");
    });
  }

  function handleExample(example: string) {
    setText(example);
    inputRef.current?.focus();
  }

  return (
    <div className="flex flex-col gap-2.5">
      {/* 옆으로 넘기는 칸이 잘라 내는 focus 테두리만큼 안쪽에 여백을 두고, 휴대폰에서는
          화면 끝까지 넘긴다. */}
      <ul
        aria-label="이렇게 물어보세요"
        className="pointer-events-auto -mx-4 -my-1 flex gap-1.5 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:-mx-1 md:w-fit md:max-w-[calc(100%+8px)] md:px-1 [&::-webkit-scrollbar]:hidden"
      >
        {hasTalk && (
          <li className="flex-none">
            <Link
              href="/chat"
              className={cn(CHIP_CLASS, "border-primary text-primary")}
            >
              담이와 하던 대화 잇기
            </Link>
          </li>
        )}
        {EXAMPLES.map((example) => (
          <li key={example} className="flex-none">
            <button
              type="button"
              onClick={() => handleExample(example)}
              className={CHIP_CLASS}
            >
              {example}
            </button>
          </li>
        ))}
      </ul>
      <form
        onSubmit={handleSubmit}
        className="pointer-events-auto flex items-center gap-3 rounded-lg border border-input bg-background py-1.5 pr-1.5 pl-3.5 shadow-md transition-shadow focus-within:border-ring has-[input:focus]:ring-[3px] has-[input:focus]:ring-foreground/20"
      >
        <DamiFace className="size-8 flex-none rounded-full" />
        <label htmlFor="home-ask" className="sr-only">
          담이에게 물어보기
        </label>
        <input
          ref={inputRef}
          id="home-ask"
          value={text}
          maxLength={500}
          autoComplete="off"
          enterKeyHint="send"
          placeholder={`예: ${EXAMPLES[0]} 가요`}
          onChange={(event) => setText(event.target.value)}
          className="h-9 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground max-md:h-11 pointer-coarse:h-11"
        />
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
      </form>
    </div>
  );
}
