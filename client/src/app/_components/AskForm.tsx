"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { requestAiConsent } from "@/stores/aiConsentStore";
import { useDamiStore } from "@/stores/damiStore";

// 첫 문장을 주소에 싣지 않고 스토어로 넘긴다. 주소에 실으면 링크만으로 남의
// 하루 대화 횟수를 쓰게 만들 수 있다.
export function AskForm() {
  const router = useRouter();
  const [text, setText] = useState("");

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

  return (
    <form
      onSubmit={handleSubmit}
      className="flex w-full max-w-[520px] items-center gap-2 rounded-full border border-foreground bg-white p-1.5 pl-5 transition-shadow focus-within:ring-[3px] focus-within:ring-foreground/20"
    >
      <label htmlFor="landing-ask" className="sr-only">
        담이에게 물어보기
      </label>
      <input
        id="landing-ask"
        value={text}
        maxLength={500}
        autoComplete="off"
        enterKeyHint="send"
        placeholder="하동 당일치기, 아이와 함께"
        onChange={(event) => setText(event.target.value)}
        className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-[17px]"
      />
      <button
        type="submit"
        className="h-11 flex-none rounded-full bg-primary px-5 font-semibold text-white transition-colors hover:bg-[#ae2f26]"
      >
        물어보기
      </button>
    </form>
  );
}
