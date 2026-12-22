import { useSyncExternalStore } from "react";

// 서버와 하이드레이션에서는 화면 폭을 몰라 맞지 않는 것으로 본다.
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

// globals.css의 --header-h와 같은 기준이다.
export function useIsMobile(): boolean {
  return useMediaQuery("(max-width: 767px)");
}
