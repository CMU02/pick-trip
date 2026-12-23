"use client";

import {
  ArrowRight01Icon,
  Bookmark02Icon,
  Search01Icon,
  ShoppingBasket03Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon, type IconSvgElement } from "@hugeicons/react";
import Link from "next/link";
import type { ReactNode } from "react";
import { CARD_CLASS, FOCUS_CLASS } from "@/components/surfaceStyles";
import { useBasket } from "@/hooks/useBasket";
import { cn } from "@/lib/utils";

interface ShortcutProps {
  href: string;
  icon: IconSvgElement;
  title: string;
  description: string;
  badge?: ReactNode;
}

function Shortcut({ href, icon, title, description, badge }: ShortcutProps) {
  return (
    <Link
      href={href}
      className={cn(
        CARD_CLASS,
        FOCUS_CLASS,
        "flex min-h-[74px] items-center gap-3 px-4 py-3.5 transition-colors hover:bg-accent md:gap-4 md:px-5 md:py-4",
      )}
    >
      <span className="flex size-10 flex-none items-center justify-center rounded-md bg-muted">
        <HugeiconsIcon icon={icon} size={18} strokeWidth={2} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm leading-5 font-medium">{title}</span>
        <span className="mt-0.5 block min-h-[18px] text-[13px] leading-[18px] text-muted-foreground">
          {description}
        </span>
      </span>
      {badge ?? (
        <HugeiconsIcon
          icon={ArrowRight01Icon}
          size={16}
          strokeWidth={2}
          className="flex-none text-muted-foreground"
        />
      )}
    </Link>
  );
}

// 바구니 개수는 회원의 것이라 로그인이 확인된 뒤에만 그린다(HomeClient).
function BasketShortcut() {
  const { items, hydrated } = useBasket();
  const count = items.length;
  const basketLine =
    count === 0 ? "아직 담은 곳이 없어요" : `${count}곳을 담았어요`;

  return (
    <Shortcut
      href="/basket"
      icon={ShoppingBasket03Icon}
      title="바구니"
      description={hydrated ? basketLine : ""}
      badge={
        // 설명과 같은 말이라 화면 낭독기에는 한 번만 읽히게 한다.
        <span
          aria-hidden="true"
          className={cn(
            !hydrated && "invisible",
            "flex h-[22px] flex-none items-center rounded-full bg-muted px-2 text-xs font-medium tabular-nums",
          )}
        >
          {count}곳
        </span>
      }
    />
  );
}

export const HOME_SHORTCUTS = [
  <BasketShortcut key="basket" />,
  <Shortcut
    key="explore"
    href="/explore"
    icon={Search01Icon}
    title="탐색에서 직접 고르기"
    description="음식, 축제, 자연을 종류별로"
  />,
  <Shortcut
    key="itineraries"
    href="/itineraries"
    icon={Bookmark02Icon}
    title="저장한 일정 보기"
    description="저장한 일정을 다시 열어요"
  />,
];
