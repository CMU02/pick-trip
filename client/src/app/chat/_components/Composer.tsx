"use client";

import {
  type FormEvent,
  type KeyboardEvent,
  type Ref,
  useImperativeHandle,
  useRef,
  useState,
} from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { requestAiConsent } from "@/stores/aiConsentStore";

import styles from "./chat.module.css";

// 서버가 한 번에 받는 길이.
const MAX_LENGTH = 500;

export interface ComposerHandle {
  focus: () => void;
  // 보내지 않고 입력창에 채운다.
  fill: (text: string) => void;
}

interface ComposerProps {
  ref?: Ref<ComposerHandle>;
  isDisabled: boolean;
  onSend: (text: string) => void;
}

export function Composer({ ref, isDisabled, onSend }: ComposerProps) {
  const [text, setText] = useState("");
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const canSend = !isDisabled && text.trim() !== "";

  useImperativeHandle(ref, () => ({
    focus: () => fieldRef.current?.focus(),
    fill: (next) => {
      setText(next);
      fieldRef.current?.focus();
    },
  }));

  function submit() {
    // 답을 기다리는 중에 누르면 쓰던 문장을 지우지 않고 그대로 둔다.
    if (!canSend) return;
    // 거절하면 적던 글을 그대로 둔다.
    requestAiConsent("talk", () => {
      onSend(text.trim());
      setText("");
    });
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
      className={cn(
        styles.composer,
        "flex flex-none items-end gap-2 rounded-[10px] border border-border bg-background p-1 pl-3.5 outline-0 outline-ring/30 focus-within:border-ring focus-within:outline-[3px]",
      )}
    >
      <label htmlFor="dami-composer" className="sr-only">
        담이에게 물어보기
      </label>
      <textarea
        ref={fieldRef}
        id="dami-composer"
        rows={1}
        value={text}
        maxLength={MAX_LENGTH}
        placeholder="담이에게 물어보세요"
        onChange={(event) => setText(event.target.value)}
        onKeyDown={handleKeyDown}
        className={cn(
          styles.field,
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
