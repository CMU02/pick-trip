import Link from "next/link";

import { DamiFace } from "@/components/DamiFace";
import { Button } from "@/components/ui/button";
import type { ParsedApiError } from "@/lib/errors";

import { generateErrorText } from "../_lib/itinerarySummary";

interface GenerateFailedProps {
  error: ParsedApiError;
  onRetry: () => void;
}

export function GenerateFailed({ error, onRetry }: GenerateFailedProps) {
  return (
    <div className="mx-auto flex max-w-md flex-col items-center px-4 py-16 text-center md:py-24">
      <DamiFace mood="surprised" className="size-20 rounded-full" />
      <div role="alert">
        <h1 className="mt-6 text-[26px] leading-8 font-semibold tracking-[-0.025em]">
          일정을 만들지 못했어요
        </h1>
        <p className="mt-2 text-[15px] leading-6 text-muted-foreground">
          {generateErrorText(error)}
        </p>
      </div>
      {error.traceId && (
        <p className="mt-1 text-[13px] leading-5 break-all text-muted-foreground">
          문의 시 참고: {error.traceId}
        </p>
      )}
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Button asChild variant="outline">
          <Link href="/basket">바구니로 돌아가기</Link>
        </Button>
        <Button type="button" onClick={onRetry}>
          다시 시도
        </Button>
      </div>
    </div>
  );
}
