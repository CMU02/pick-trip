import type { ReactNode } from "react";

interface ActionBarProps {
  // 버튼을 누를 수 없는 이유나 실패 안내. 버튼이 화면 아래에 붙어 있어 안내도
  // 함께 있어야 보인다.
  notice?: ReactNode;
  children: ReactNode;
}

// 시간표가 길어도 주된 버튼이 보이도록 화면 아래(하단 탭 위)에 붙는다. 바깥 여백은 결과
// 화면 왼쪽 열(ItineraryResultLayout)의 안쪽 여백만큼 넓힌 것이다.
export function ActionBar({ notice, children }: ActionBarProps) {
  return (
    <div
      data-slot="action-bar"
      className="sticky bottom-(--tabbar-h) z-10 -mx-4 mt-auto flex flex-col gap-2 border-t border-border bg-background px-4 pt-3 pb-[max(12px,var(--bottom-inset))] md:-mx-8 md:px-8 lg:-mx-6 lg:px-6 xl:-mx-10 xl:px-10"
    >
      {notice}
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
