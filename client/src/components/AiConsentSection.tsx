"use client";

import { type RefObject, useRef, useState, useSyncExternalStore } from "react";

import { CloseOnBack } from "@/components/PromptDialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  hasAiConsent,
  revokeAiConsent,
  subscribeAiConsent,
} from "@/lib/aiConsent";
import { showNotice } from "@/stores/noticeStore";

interface AiConsentSectionProps {
  className?: string;
  // 거두면 버튼이 사라진다. 그때 초점을 받을 곳. 없으면 화면의 제목이다.
  fallbackRef?: RefObject<HTMLElement | null>;
}

/** AI 이용 동의를 거두는 버튼과 확인 창. 동의한 기기에서만 보인다. 버튼 모양은 놓는 쪽이 정한다. */
export function AiConsentSection({
  className,
  fallbackRef,
}: AiConsentSectionProps) {
  const isAgreed = useSyncExternalStore(
    subscribeAiConsent,
    hasAiConsent,
    () => false,
  );
  const [isOpen, setIsOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  function handleRevoke() {
    revokeAiConsent();
    showNotice("동의를 거뒀어요. 다음에 AI를 쓸 때 다시 물어볼게요.");
  }

  return (
    <>
      {isAgreed && (
        <button
          ref={buttonRef}
          type="button"
          onClick={() => setIsOpen(true)}
          className={className}
        >
          AI 이용 동의
        </button>
      )}
      <AlertDialog open={isOpen} onOpenChange={setIsOpen}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const target =
              buttonRef.current ??
              fallbackRef?.current ??
              document.querySelector("h1");
            target?.focus();
          }}
        >
          <CloseOnBack onBack={() => setIsOpen(false)} />
          <AlertDialogHeader>
            <AlertDialogTitle>AI 이용 동의를 거둘까요?</AlertDialogTitle>
            <AlertDialogDescription>
              담이와 대화하거나 AI로 일정을 만들 때 Anthropic에 내용을 보내도
              된다고 하셨어요. 거두면 다음에 쓸 때 다시 물어봐요. 지난 대화와
              저장한 일정은 그대로 있어요.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction onClick={handleRevoke}>거두기</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
