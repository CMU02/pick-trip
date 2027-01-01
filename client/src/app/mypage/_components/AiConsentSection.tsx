"use client";

import { useRef, useState, useSyncExternalStore } from "react";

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

/** AI 이용 동의를 거두는 버튼과 확인 창. 동의한 기기에서만 보인다. 버튼 모양은 놓는 쪽이 정한다. */
export function AiConsentSection({ className }: { className?: string }) {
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
            // 거두면 누른 버튼이 사라진다.
            (buttonRef.current ?? document.querySelector("h1"))?.focus();
          }}
        >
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
