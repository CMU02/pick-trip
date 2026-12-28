import type { ReactNode } from "react";

import { DamiFace } from "@/components/DamiFace";
import { Button } from "@/components/ui/button";

interface StateNoteProps {
  role?: "alert";
  title: string;
  text: string;
  children?: ReactNode;
}

function StateNote({ role, title, text, children }: StateNoteProps) {
  return (
    <div
      role={role}
      className="mx-auto flex max-w-[360px] flex-col items-center px-4 py-14 text-center"
    >
      <DamiFace className="w-[72px] rounded-full" />
      <p className="mt-4 text-base leading-6 font-semibold">{title}</p>
      <p className="mt-1.5 mb-5 text-sm text-muted-foreground">{text}</p>
      {children}
    </div>
  );
}

/** 첫 요청이 실패해 보여 줄 곳이 하나도 없다. */
export function ExploreError({ onRetry }: { onRetry: () => void }) {
  return (
    <StateNote
      role="alert"
      title="장소를 불러오지 못했어요"
      text="인터넷 연결을 확인하고 다시 시도해 주세요."
    >
      <Button type="button" variant="outline" onClick={onRetry}>
        다시 시도
      </Button>
    </StateNote>
  );
}

interface ExploreEmptyProps {
  isFiltered: boolean;
  onClear: () => void;
}

export function ExploreEmpty({ isFiltered, onClear }: ExploreEmptyProps) {
  if (!isFiltered) {
    return (
      <StateNote
        title="아직 보여 드릴 곳이 없어요"
        text="다른 지역을 골라 보세요."
      />
    );
  }
  return (
    <StateNote
      title="조건에 맞는 곳이 없어요"
      text="종류를 바꾸거나 다른 지역도 찾아보세요."
    >
      <Button type="button" variant="outline" onClick={onClear}>
        조건 지우기
      </Button>
    </StateNote>
  );
}
