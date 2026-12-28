import { create } from "zustand";

import { mapRouteOf } from "@/lib/mapRoutes";

interface PlaceTrailState {
  // 지나온 화면. cursor가 지금 화면이다.
  entries: string[];
  cursor: number;
  enter: (pathname: string, isPop: boolean, isForward?: boolean) => void;
}

// 오래 돌아다녀도 끝없이 쌓이지 않게 앞에서부터 버린다.
const MAX = 100;

const isPlace = (pathname: string) => mapRouteOf(pathname) === "place";

// 같은 곳을 여러 번 지났을 수 있어 간 쪽의 가까운 차례부터 찾는다.
function findNearest(
  entries: string[],
  cursor: number,
  pathname: string,
  isForward: boolean,
) {
  const side = isForward ? 1 : -1;
  for (let distance = 1; distance < entries.length; distance += 1) {
    for (const index of [cursor + side * distance, cursor - side * distance]) {
      if (entries[index] === pathname) return index;
    }
  }
  return -1;
}

export const usePlaceTrailStore = create<PlaceTrailState>((set) => ({
  entries: [],
  cursor: 0,

  enter: (pathname, isPop, isForward = false) =>
    set((s) => {
      const { entries, cursor } = s;
      const from = entries[cursor];
      if (from === pathname) return s;
      if (isPop) {
        const found = findNearest(entries, cursor, pathname, isForward);
        // 자취에 없는 곳이면 그 앞이 어디인지 모른다. 주소를 바로 연 것과 같다.
        return found === -1
          ? { entries: [pathname], cursor: 0 }
          : { cursor: found };
      }
      // 다른 화면도 이어 적어야 뒤로 가기로 상세에 돌아왔을 때 처음 화면을 안다.
      const next = [...entries.slice(0, cursor + 1), pathname].slice(-MAX);
      return { entries: next, cursor: next.length - 1 };
    }),
}));

/** 이어서 본 상세들의 바로 앞 화면과 그까지의 칸 수. 주소를 바로 열었으면 null이다. */
export function trailOrigin({
  entries,
  cursor,
}: Pick<PlaceTrailState, "entries" | "cursor">): {
  pathname: string;
  steps: number;
} | null {
  for (let i = cursor - 1; i >= 0; i -= 1) {
    if (!isPlace(entries[i])) {
      return { pathname: entries[i], steps: cursor - i };
    }
  }
  return null;
}
