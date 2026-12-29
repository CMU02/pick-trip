"use client";

import { markLoginPending } from "@/lib/memberHint";
import { cn } from "@/lib/utils";

import { SOCIAL_BUTTON_CLASS } from "./socialButton";

interface KakaoLoginButtonProps {
  href: string;
}

// 카카오는 크기가 고정된 PNG만 제공해, 디자인 가이드의 배경색(#FEE500)·말풍선 심볼·문구를
// 지키며 직접 그린다.
export function KakaoLoginButton({ href }: KakaoLoginButtonProps) {
  return (
    <a
      href={href}
      onClick={markLoginPending}
      className={cn(
        SOCIAL_BUTTON_CLASS,
        "border-[#FEE500] bg-[#FEE500] text-[#191919]",
      )}
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 20 20"
        fill="none"
        className="shrink-0"
        aria-hidden="true"
      >
        <title>Kakao</title>
        <path
          fill="#000000"
          d="M10 2C5.03 2 1 5.13 1 9c0 2.42 1.61 4.56 4.04 5.79-.18.65-.64 2.36-.73 2.73-.12.46.17.45.35.33.15-.1 2.3-1.56 3.23-2.19.36.05.72.08 1.11.08 4.97 0 9-3.13 9-7S14.97 2 10 2Z"
        />
      </svg>
      카카오 로그인
    </a>
  );
}
