"use client";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";

interface AskPartProps {
  question: string;
  showHeading: boolean;
  disabled: boolean;
  onAsk(): void;
}

export function AskPart({
  question,
  showHeading,
  disabled,
  onAsk,
}: AskPartProps) {
  return (
    <div className="flex flex-col gap-2">
      {showHeading && (
        <p className="text-[13px] text-muted-foreground">이어서 물어보기</p>
      )}
      <Button
        type="button"
        variant="outline"
        disabled={disabled}
        className="h-auto w-full justify-between whitespace-normal rounded-lg bg-background px-3.5 py-2 text-left disabled:opacity-100 md:min-h-9"
        onClick={onAsk}
      >
        <span className="min-w-0">{question}</span>
        <Icon name="chevron-right" size={16} />
      </Button>
    </div>
  );
}
