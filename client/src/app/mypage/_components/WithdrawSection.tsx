"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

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
import { useAuth } from "@/hooks/useAuth";

/** 회원 탈퇴 버튼과 확인 창. 버튼 모양은 놓는 쪽이 정한다. */
export function WithdrawSection({ className }: { className?: string }) {
  const { withdraw } = useAuth();
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);

  async function handleWithdraw() {
    if (isPending) return;
    setIsPending(true);
    setHasFailed(false);
    const isDone = await withdraw();
    if (isDone) {
      // 로그인 전용 화면에 남으면 재로그인을 유도하게 되므로 홈으로 보낸다.
      router.replace("/");
      return;
    }
    setIsPending(false);
    setHasFailed(true);
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={() => {
          setHasFailed(false);
          setIsOpen(true);
        }}
        className={className}
      >
        회원 탈퇴
      </button>
      {/* 처리하는 동안에는 취소로도 Esc로도 닫히지 않는다. */}
      <AlertDialog
        open={isOpen}
        onOpenChange={(open) => !isPending && setIsOpen(open)}
      >
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            buttonRef.current?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>정말 탈퇴하시겠어요?</AlertDialogTitle>
            <AlertDialogDescription>
              탈퇴해도 30일 안에 같은 소셜 계정으로 다시 로그인하면 계정이
              복구됩니다. 30일이 지나면 저장한 일정·바구니·찜이 모두 삭제됩니다.
            </AlertDialogDescription>
            {hasFailed && (
              <p role="alert" className="text-sm font-medium text-destructive">
                탈퇴 처리에 실패했습니다. 잠시 후 다시 시도해주세요.
              </p>
            )}
          </AlertDialogHeader>
          {/* disabled로 끄면 누른 버튼에서 초점이 사라진다. */}
          <AlertDialogFooter>
            <AlertDialogCancel
              aria-disabled={isPending}
              className="aria-disabled:opacity-50"
            >
              취소
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              aria-disabled={isPending}
              className="aria-disabled:opacity-50"
              onClick={(event) => {
                event.preventDefault();
                void handleWithdraw();
              }}
            >
              {isPending ? "처리 중..." : "탈퇴하기"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
