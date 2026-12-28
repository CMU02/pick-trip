"use client";

import { useEffect, useState } from "react";

import { dateToKey } from "@/lib/date";

/** 오늘 날짜("YYYY-MM-DD"). 켜 둔 채 자정을 넘겼으면 화면으로 돌아올 때 맞춘다. */
export function useToday(): string {
  const [today, setToday] = useState(() => dateToKey(new Date()));

  useEffect(() => {
    const sync = () => {
      if (document.visibilityState !== "hidden")
        setToday(dateToKey(new Date()));
    };
    document.addEventListener("visibilitychange", sync);
    // 다른 창 옆에 켜 두면 숨은 적이 없어 위 신호가 오지 않는다.
    window.addEventListener("focus", sync);
    return () => {
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("focus", sync);
    };
  }, []);

  return today;
}
