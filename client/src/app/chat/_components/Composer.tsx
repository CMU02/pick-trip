"use client";

import { type FormEvent, type KeyboardEvent, useState } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import styles from "./chat.module.css";

// 서버가 한 번에 받는 길이.
const MAX_LENGTH = 500;

interface ComposerProps {
  isDisabled: boolean;
  onSend: (text: string) => void;
}

export function Composer({ isDisabled, onSend }: ComposerProps) {
  const [text, setText] = useState("");
  const canSend = !isDisabled && text.trim() !== "";

  function submit() {
    // 답을 기다리는 중에 누르면 쓰던 문장을 지우지 않고 그대로 둔다.
    if (!canSend) return;
    onSend(text.trim());
    setText("");
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submit();
  }

  function handleKeyDown(event: KeyboardEvent) {
    // 한글을 조합하는 중의 Enter는 글자를 확정하는 키라 보내지 않는다.
    if (event.key !== "Enter" || event.shiftKey) return;
    if (event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="m-4 flex flex-none items-end gap-2 rounded-[10px] border border-border bg-white p-1 pl-3.5 shadow-xs transition-shadow focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/30"
    >
      <label htmlFor="dami-composer" className="sr-only">
        담이에게 물어보기
      </label>
      <textarea
        id="dami-composer"
        rows={1}
        value={text}
        maxLength={MAX_LENGTH}
        placeholder="담이에게 물어보세요"
        onChange={(event) => setText(event.target.value)}
        onKeyDown={handleKeyDown}
        className={cn(
          styles.composer,
          // iOS는 16px보다 작은 입력창을 누르면 화면을 확대한다.
          "max-h-32 min-h-11 flex-1 resize-none bg-transparent py-2.5 text-base leading-6 outline-none placeholder:text-muted-foreground md:text-[15px]",
        )}
      />
      <Button
        type="submit"
        size="icon"
        className="rounded-lg"
        aria-label="보내기"
        disabled={!canSend}
      >
        <SendArrow />
      </Button>
    </form>
  );
}

function SendArrow() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-5"
    >
      <path d="M12 19V5m-6 6 6-6 6 6" />
    </svg>
  );
}
