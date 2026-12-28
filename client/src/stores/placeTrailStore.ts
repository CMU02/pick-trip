import { create } from "zustand";

import { mapRouteOf } from "@/lib/mapRoutes";

interface PlaceTrailState {
  // 장소 상세까지 온 길. 0번이 처음 화면이고 cursor가 지금 화면이다.
  entries: string[];
  cursor: number;
  enter: (pathname: string, isPop: boolean) => void;
}

const isPlace = (pathname: string) => mapRouteOf(pathname) === "place";

// 같은 곳을 여러 번 지났을 수 있어 가까운 차례부터 찾는다. 거리가 같으면 뒤로 간 것이다.
function findNearest(entries: string[], cursor: number, pathname: string) {
  for (let distance = 1; distance < entries.length; distance += 1) {
    for (const index of [cursor - distance, cursor + distance]) {
      if (entries[index] === pathname) return index;
    }
  }
  return -1;
}

export const usePlaceTrailStore = create<PlaceTrailState>((set) => ({
  entries: [],
  cursor: 0,

  enter: (pathname, isPop) =>
    set((s) => {
      const { entries, cursor } = s;
      const from = entries[cursor];
      if (from === pathname) return s;
      if (isPop) {
        const found = findNearest(entries, cursor, pathname);
        // 자취에 없는 곳이면 그 앞이 어디인지 모른다. 주소를 바로 연 것과 같다.
        return found === -1
          ? { entries: [pathname], cursor: 0 }
          : { cursor: found };
      }
      if (from !== undefined && isPlace(pathname) && !isPlace(from)) {
        return { entries: [from, pathname], cursor: 1 };
      }
      // 다른 화면도 이어 적어야 뒤로 가기로 상세에 돌아왔을 때 처음 화면을 안다.
      const next = [...entries.slice(0, cursor + 1), pathname];
      return { entries: next, cursor: next.length - 1 };
    }),
}));

/** 상세를 처음 연 화면. 주소를 바로 열었으면 null이다. */
export function trailOrigin({
  entries,
  cursor,
}: Pick<PlaceTrailState, "entries" | "cursor">): string | null {
  return cursor > 0 && !isPlace(entries[0]) ? entries[0] : null;
}
