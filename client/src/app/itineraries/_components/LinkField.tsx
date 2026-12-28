"use client";

import { useEffect, useRef, useState } from "react";

import { FOCUS_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";

interface LinkFieldProps {
  url: string;
  // 입력칸의 접근 가능한 이름.
  label: string;
  copyLabel: string;
  className?: string;
}

// 주소와 복사 버튼. 브라우저가 복사를 막으면(권한, 앱 안 브라우저 등) 주소를
// 골라 두고 직접 복사하도록 안내한다.
export function LinkField({
  url,
  label,
  copyLabel,
  className,
}: LinkFieldProps) {
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const inputRef = useRef<HTMLInputElement>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );

  useEffect(() => () => clearTimeout(timeoutRef.current), []);

  async function handleCopy() {
    clearTimeout(timeoutRef.current);
    try {
      await navigator.clipboard.writeText(url);
      setStatus("copied");
      timeoutRef.current = setTimeout(() => setStatus("idle"), 2000);
    } catch {
      setStatus("failed");
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }

  return (
    <div className={className}>
      <div className="flex items-center gap-2">
        <input
          ref={inputRef}
          readOnly
          value={url}
          aria-label={label}
          className={cn(
            "h-8 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-base max-md:h-11 md:text-[13px] pointer-coarse:h-11",
            FOCUS_CLASS,
          )}
        />
        <button
          type="button"
          onClick={handleCopy}
          className={SMALL_BUTTON_CLASS}
        >
          {status === "copied" ? "복사됨" : copyLabel}
        </button>
      </div>
      {status === "failed" && (
        <p role="alert" className="mt-1.5 text-[13px] leading-5">
          복사하지 못했어요. 골라 둔 주소를 직접 복사해 주세요.
        </p>
      )}
    </div>
  );
}
