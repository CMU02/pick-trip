"use client";

import { Flag02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type FormEvent, useId, useRef, useState } from "react";

import { PromptDialog } from "@/components/PromptDialog";
import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { ApiError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import {
  type AiReportReason,
  type AiReportTarget,
  MAX_REPORT_DETAIL,
  sendAiReport,
} from "@/services/reportService";
import { showNotice } from "@/stores/noticeStore";

const REASONS: { value: AiReportReason; label: string }[] = [
  { value: "OFFENSIVE", label: "불쾌하거나 부적절해요" },
  { value: "DANGEROUS", label: "위험한 행동을 권해요" },
  { value: "INACCURATE", label: "사실과 달라요" },
  { value: "OTHER", label: "다른 문제예요" },
];

const TEXT: Record<
  AiReportTarget,
  { name: string; reportedName: string; title: string; what: string }
> = {
  DAMI_REPLY: {
    name: "이 답 신고하기",
    reportedName: "신고한 답",
    title: "이 답에 어떤 문제가 있나요?",
    what: "담이의 이 답이",
  },
  ITINERARY: {
    name: "이 일정 설명 신고하기",
    reportedName: "신고한 일정 설명",
    title: "이 일정 설명에 어떤 문제가 있나요?",
    what: "이 일정의 AI 설명이",
  },
};

const REPORTED = "신고했어요. 확인하고 고칠게요.";
const ALREADY_REPORTED = "이미 신고한 답이에요.";
const FAILED = "보내지 못했어요. 다시 눌러 주세요";
const LIMITED = "오늘은 더 신고할 수 없어요. 내일 다시 시도해 주세요";

interface AiReportButtonProps {
  target: AiReportTarget;
  content: string;
  // 바로 앞 질문. 없으면 null이다.
  question: string | null;
  isReported: boolean;
  onReported: () => void;
  className?: string;
}

/** AI가 쓴 글 옆의 깃발과 신고 창. 적던 것은 창을 닫아도 남는다. */
export function AiReportButton({
  target,
  content,
  question,
  isReported,
  onReported,
  className,
}: AiReportButtonProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState<AiReportReason | null>(null);
  const [detail, setDetail] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const flagRef = useRef<HTMLButtonElement>(null);
  // 화면이 다시 그려지기 전에 또 누른 것을 가른다.
  const isSendingRef = useRef(false);
  const isDoneRef = useRef(false);
  const reasonName = useId();
  const detailId = useId();

  const { name, reportedName, title, what } = TEXT[target];

  function handleOpen() {
    if (isReported) {
      showNotice(ALREADY_REPORTED);
      return;
    }
    setError(null);
    setIsOpen(true);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!reason || isSendingRef.current) return;
    isSendingRef.current = true;
    setIsSending(true);
    setError(null);
    let failure: string | null = null;
    try {
      await sendAiReport({ target, reason, content, question, detail });
    } catch (err) {
      const isLimited = err instanceof ApiError && err.status === 429;
      failure = isLimited ? LIMITED : FAILED;
    }
    isSendingRef.current = false;
    setIsSending(false);
    if (failure) {
      setError(failure);
      return;
    }
    isDoneRef.current = true;
    onReported();
    setIsOpen(false);
  }

  return (
    <>
      <button
        ref={flagRef}
        type="button"
        aria-haspopup={isReported ? undefined : "dialog"}
        aria-label={isReported ? reportedName : name}
        onClick={handleOpen}
        className={cn(
          FOCUS_CLASS,
          "flex size-11 flex-none items-center justify-center rounded-md transition-colors hover:bg-accent",
          isReported
            ? "text-primary [&_path]:fill-current"
            : "text-muted-foreground hover:text-foreground",
          className,
        )}
      >
        <HugeiconsIcon icon={Flag02Icon} size={18} strokeWidth={2} />
      </button>
      <PromptDialog
        isOpen={isOpen}
        onClose={() => {
          if (!isSendingRef.current) setIsOpen(false);
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          flagRef.current?.focus({ preventScroll: true });
          // 창이 떠 있는 동안 알리면 낭독기가 가려진 알림을 읽지 않는다.
          if (isDoneRef.current) showNotice(REPORTED);
          isDoneRef.current = false;
        }}
      >
        <div className="grid gap-1.5">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {target === "DAMI_REPLY" && question
              ? "담이의 이 답과 바로 앞 질문이"
              : what}{" "}
            PickTrip 운영팀에 전달돼요. 1년 뒤 지워요.
          </DialogDescription>
        </div>
        <form onSubmit={handleSubmit} aria-busy={isSending}>
          <fieldset>
            <legend className="sr-only">신고하는 까닭</legend>
            {REASONS.map(({ value, label }) => (
              <label
                key={value}
                className="flex min-h-12 cursor-pointer items-center gap-3 border-b border-border text-[15px] leading-6"
              >
                <input
                  type="radio"
                  name={reasonName}
                  value={value}
                  checked={reason === value}
                  onChange={() => !isSendingRef.current && setReason(value)}
                  className={cn(FOCUS_CLASS, "size-5 flex-none accent-primary")}
                />
                {label}
              </label>
            ))}
          </fieldset>
          <label
            htmlFor={detailId}
            className="mt-4 block text-[13px] leading-5 text-muted-foreground"
          >
            자세한 내용(선택)
          </label>
          <textarea
            id={detailId}
            rows={3}
            value={detail}
            maxLength={MAX_REPORT_DETAIL}
            readOnly={isSending}
            onChange={(event) => setDetail(event.target.value)}
            // iOS는 16px보다 작은 입력창을 누르면 화면을 확대한다.
            className="mt-1 block w-full resize-none rounded-lg border border-input bg-background px-3 py-2.5 text-base leading-6 shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-sm"
          />
          {error && (
            <p
              role="alert"
              className="mt-3 text-sm font-medium text-destructive"
            >
              {error}
            </p>
          )}
          {/* 보내는 중에 disabled로 끄면 누른 버튼에서 초점이 사라진다. */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              aria-disabled={isSending}
              className="aria-disabled:opacity-50"
              onClick={() => !isSendingRef.current && setIsOpen(false)}
            >
              취소
            </Button>
            <Button
              type="submit"
              disabled={!reason}
              aria-disabled={isSending}
              className="aria-disabled:opacity-50"
            >
              {isSending ? "보내는 중..." : "신고하기"}
            </Button>
          </div>
        </form>
      </PromptDialog>
    </>
  );
}
