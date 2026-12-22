import { create } from "zustand";

import type { SavedItinerarySummary } from "@/types/itinerary";

// 회원별로 나누기 전의 키. 남은 목록은 주인을 몰라 처음 로그인한 회원이 이어받는다.
const LEGACY_KEY = "pick-trip-saved-itineraries";
const MEMBER_KEY_PREFIX = `${LEGACY_KEY}:`;

const memberKey = (uid: string) => `${MEMBER_KEY_PREFIX}${uid}`;

interface SavedItinerariesState {
  items: SavedItinerarySummary[];
  // 로그인한 회원의 목록을 불러왔는지. false면 "비어 있음"이 아니라 "아직 모름"이다.
  hydrated: boolean;
  uid: string | null;
  // 로그아웃 직후 끝난 저장 요청이 다음 회원에게 넘어가지 않게 직전 회원을 기억한다.
  releasedUid: string | null;
  add: (summary: SavedItinerarySummary) => void;
  remove: (itineraryId: string) => void;
  claim: (uid: string) => void;
  // 화면에서만 비운다. 저장소의 목록은 다시 로그인하면 돌아온다.
  release: () => void;
}

// savedAt 내림차순(최신 우선)으로 정렬하고 같은 일정은 최신 것 하나만 남긴다.
function normalize(items: SavedItinerarySummary[]) {
  const seen = new Set<string>();
  return [...items]
    .sort((a, b) => b.savedAt - a.savedAt)
    .filter((item) => {
      if (seen.has(item.itineraryId)) return false;
      seen.add(item.itineraryId);
      return true;
    });
}

function isSummary(value: unknown): value is SavedItinerarySummary {
  return (
    typeof value === "object" &&
    value !== null &&
    "itineraryId" in value &&
    typeof value.itineraryId === "string"
  );
}

// 저장소를 쓸 수 없거나 값이 손상됐으면 빈 목록으로 본다.
function readList(key: string): SavedItinerarySummary[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(parsed) ? normalize(parsed.filter(isSummary)) : [];
  } catch {
    return [];
  }
}

function writeList(key: string, items: SavedItinerarySummary[]) {
  try {
    // raw 배열 JSON 형태 그대로 저장한다(persist 래퍼를 쓰지 않는다).
    localStorage.setItem(key, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

function loadMember(uid: string) {
  const own = readList(memberKey(uid));
  const legacy = readList(LEGACY_KEY);
  if (legacy.length === 0) return own;

  const merged = normalize([...own, ...legacy]);
  // 새 키에 옮겨 쓰지 못했는데 옛 키를 지우면 목록이 사라진다.
  if (writeList(memberKey(uid), merged)) {
    try {
      localStorage.removeItem(LEGACY_KEY);
    } catch {
      // 남아 있으면 다음에 다시 합쳐지고 중복은 걸러진다.
    }
  }
  return merged;
}

// 이 브라우저에 저장된 모든 회원의 일정 id. 지도 스냅샷은 회원 구분 없이 함께
// 저장되므로, 정리할 때 지금 회원 것만 남기면 다른 회원 것이 지워진다.
export function readAllSavedItineraryIds(): string[] {
  const ids: string[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key !== LEGACY_KEY && !key?.startsWith(MEMBER_KEY_PREFIX)) continue;
      ids.push(...readList(key).map((item) => item.itineraryId));
    }
  } catch {
    // 저장소를 읽을 수 없으면 지울 스냅샷도 없다.
  }
  return ids;
}

export const useSavedItinerariesStore = create<SavedItinerariesState>(
  (set, get) => {
    // 저장소에 쓰지 못한 변경은 메모리에만 있다.
    let isStorageLatest = true;

    function update(
      change: (items: SavedItinerarySummary[]) => SavedItinerarySummary[],
    ) {
      const { uid, releasedUid, items } = get();
      if (uid) {
        // 다른 탭에서 저장한 일정을 이 탭의 옛 목록으로 덮어쓰지 않게 다시 읽는다.
        const key = memberKey(uid);
        const latest = isStorageLatest ? readList(key) : items;
        const next = normalize(change(latest));
        isStorageLatest = writeList(key, next);
        set({ items: next });
        return;
      }
      // 회원이 정해지기 전이나 로그아웃 뒤에는 저장소에만 반영하고 보여주지 않는다.
      const key = releasedUid ? memberKey(releasedUid) : LEGACY_KEY;
      writeList(key, normalize(change(readList(key))));
    }

    return {
      items: [],
      hydrated: false,
      uid: null,
      releasedUid: null,

      add: (summary) => {
        update((items) => [
          summary,
          ...items.filter((i) => i.itineraryId !== summary.itineraryId),
        ]);
      },

      remove: (itineraryId) => {
        update((items) => items.filter((i) => i.itineraryId !== itineraryId));
      },

      claim: (uid) => {
        // 세션 갱신 때 다시 읽으면 저장에 실패한 변경이 화면에서 사라진다.
        if (get().uid === uid) return;
        isStorageLatest = true;
        set({
          uid,
          releasedUid: null,
          items: loadMember(uid),
          hydrated: true,
        });
      },

      release: () => {
        const { uid, releasedUid } = get();
        set({
          uid: null,
          releasedUid: uid ?? releasedUid,
          items: [],
          hydrated: false,
        });
      },
    };
  },
);
