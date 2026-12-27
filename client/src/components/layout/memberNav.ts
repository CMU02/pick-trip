import {
  Album02Icon,
  Bookmark02Icon,
  Home09Icon,
  Message01Icon,
  Search01Icon,
  ShoppingBasket03Icon,
  UserIcon,
} from "@hugeicons/core-free-icons";
import type { IconSvgElement } from "@hugeicons/react";

import { MEMBER_HOME } from "@/lib/memberHint";

export interface MemberNavItem {
  href: string;
  label: string;
  icon: IconSvgElement;
  // 그 주소이거나 그 아래 주소일 때 현재 위치다.
  matchPaths: string[];
  // 정확히 그 주소일 때만 현재 위치다.
  exactPaths?: string[];
}

export const BASKET_HREF = "/basket";

// 사이드바와 하단 탭이 함께 쓴다.
export const MAIN_NAV: MemberNavItem[] = [
  {
    href: MEMBER_HOME,
    label: "홈",
    icon: Home09Icon,
    matchPaths: [MEMBER_HOME],
    // 홈의 `지도` 보기가 이 주소다. 아래의 지난 대화는 홈이 아니다.
    exactPaths: ["/chat"],
  },
  {
    href: "/explore",
    label: "탐색",
    icon: Search01Icon,
    matchPaths: ["/explore", "/contents", "/regions"],
  },
  {
    href: "/chat/history",
    label: "대화",
    icon: Message01Icon,
    matchPaths: ["/chat/history"],
  },
  {
    href: BASKET_HREF,
    label: "바구니",
    icon: ShoppingBasket03Icon,
    matchPaths: [BASKET_HREF],
  },
];

export const KEPT_NAV: MemberNavItem[] = [
  {
    href: "/collection",
    label: "모아보기",
    icon: Album02Icon,
    matchPaths: ["/collection", "/favorites"],
  },
  {
    href: "/itineraries",
    label: "저장한 일정",
    icon: Bookmark02Icon,
    matchPaths: ["/itineraries"],
  },
];

export const MY_PAGE_NAV: MemberNavItem = {
  href: "/mypage",
  label: "내 정보",
  icon: UserIcon,
  matchPaths: ["/mypage"],
};

export function isCurrentNav(
  { matchPaths, exactPaths = [] }: MemberNavItem,
  pathname: string,
): boolean {
  return (
    exactPaths.includes(pathname) ||
    matchPaths.some(
      (path) => pathname === path || pathname.startsWith(`${path}/`),
    )
  );
}
