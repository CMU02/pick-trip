"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

// 담이 채팅은 화면 높이에 꽉 차는 화면이라 푸터를 두지 않는다.
export function FooterSlot({ children }: { children: ReactNode }) {
  return usePathname() === "/chat" ? null : children;
}
