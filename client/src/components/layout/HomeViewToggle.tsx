import Link from "next/link";

import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { MEMBER_HOME } from "@/lib/memberHint";
import { cn } from "@/lib/utils";

// 자리표시가 같은 크기의 빈 상자를 두어, 로그인이 확인될 때 제목이 밀리지 않게 한다.
export const HOME_VIEW_TOGGLE_SIZE =
  "h-[50px] w-[174px] flex-none md:h-9 pointer-coarse:h-[50px]";

const VIEWS = [
  { view: "dashboard", href: MEMBER_HOME, label: "대시보드" },
  { view: "map", href: "/chat", label: "지도" },
] as const;

interface HomeViewToggleProps {
  current: (typeof VIEWS)[number]["view"];
  className?: string;
}

export function HomeViewToggle({ current, className }: HomeViewToggleProps) {
  return (
    <nav
      aria-label="홈 보기"
      className={cn(
        HOME_VIEW_TOGGLE_SIZE,
        "grid grid-cols-2 rounded-lg bg-muted p-[3px]",
        className,
      )}
    >
      {VIEWS.map(({ view, href, label }) => (
        <Link
          key={view}
          href={href}
          aria-current={view === current ? "page" : undefined}
          className={cn(
            FOCUS_CLASS,
            "flex items-center justify-center rounded-md text-sm font-medium whitespace-nowrap text-sidebar-foreground transition-colors hover:text-foreground motion-reduce:transition-none aria-[current=page]:bg-background aria-[current=page]:text-foreground aria-[current=page]:shadow-sm",
          )}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
