"use client";

import { useEffect } from "react";

import { clearLoginPending } from "@/lib/memberHint";

// 로그인을 취소하거나 실패해 돌아오면 떠날 때 남긴 표시를 지운다. 뒤로 가기로
// 되살아난 화면은 다시 마운트되지 않아 pageshow도 본다.
export function LoginPendingReset() {
  useEffect(() => {
    clearLoginPending();
    window.addEventListener("pageshow", clearLoginPending);
    return () => window.removeEventListener("pageshow", clearLoginPending);
  }, []);

  return null;
}
