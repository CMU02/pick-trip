"use client";

import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";

interface ErrorStateProps {
  message: string;
  traceId?: string;
  onRetry: () => void;
}

export function ErrorState({ message, traceId, onRetry }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border border-destructive/40 px-5 py-4"
    >
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-[15px] leading-6 font-medium text-destructive">
          {message}
        </p>
        {traceId && (
          <p className="text-[13px] leading-5 break-all text-muted-foreground">
            문의 시 참고: {traceId}
          </p>
        )}
      </div>
      <button type="button" onClick={onRetry} className={SMALL_BUTTON_CLASS}>
        다시 시도
      </button>
    </div>
  );
}
