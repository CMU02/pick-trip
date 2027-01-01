import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "@testing-library/react";
import type { ReactNode } from "react";
import { type Mock, vi } from "vitest";

import { AuthProvider } from "@/hooks/useAuth";
import { grantAiConsent } from "@/lib/aiConsent";
import { ApiError } from "@/lib/errors";
import { apiClient } from "@/services/apiClient";
import { useBasketStore } from "@/stores/basketStore";
import { useDamiStore } from "@/stores/damiStore";
import { useDayStartStore } from "@/stores/dayStartStore";
import {
  type DraftRequest,
  useItineraryDraftStore,
} from "@/stores/itineraryDraftStore";
import { useItineraryMapSnapshotStore } from "@/stores/itineraryMapSnapshotStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import { dismissNotice } from "@/stores/noticeStore";
import { useTripEditStore } from "@/stores/tripEditStore";
import type { BasketItem } from "@/types/basket";
import type { SaveItineraryRequest } from "@/types/itinerary";

// 일정 화면 테스트가 함께 쓰는 서버 흉내. 스토어와 로그인 확인은 실물을 쓴다. 쓰는
// 파일에서 "@/services/apiClient"를 vi.fn()들로 바꿔 두어야 한다.

export const GENERATE = "post /api/v1/itineraries/generate";
export const SAVE = "post /api/v1/itineraries";
export const MODIFY = "patch /api/v1/itineraries/itinerary-1";
export const SESSION = "post /auth/session";

export const MEMBER = {
  accessToken: "token-1",
  user: {
    uid: "uid-1",
    email: "user@example.com",
    nickname: "김여행",
    profileImageUrl: null,
    provider: "KAKAO",
    createdAt: "2026-01-01T00:00:00Z",
  },
};
export const GUEST = { accessToken: null, user: null };

export const basketItem = (
  id: string,
  over: Partial<BasketItem> = {},
): BasketItem => ({
  content: {
    id,
    name: `장소 ${id}`,
    region: "HADONG",
    imageUrl: null,
    address: "",
  },
  addedAt: 1,
  priority: null,
  desiredStayMinutes: null,
  ...over,
});

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** 10시부터 한 시간씩 머물고 30분씩 이동하는 하루. order는 서버처럼 1부터다. */
export const rawDay = (dayIndex: number, ids: string[]) => ({
  dayIndex,
  date: `2026-08-0${dayIndex}`,
  totalTravelMinutes: 30,
  totalTravelKm: 12,
  dayNotes: [],
  items: ids.map((contentId, index) => ({
    contentId,
    title: `장소 ${contentId}`,
    order: index + 1,
    reason: "",
    startTime: clock(600 + index * 90),
    endTime: clock(660 + index * 90),
    notes: [] as string[],
  })),
});

export const rawVariant = (
  travelMode: "CAR" | "TRANSIT",
  days: ReturnType<typeof rawDay>[],
  over: Record<string, unknown> = {},
) => ({
  label: travelMode === "CAR" ? "자동차 힐링 루트" : "대중교통 루트",
  travelMode,
  title: "하동 여행",
  days,
  adjustments: [],
  unplaced: [],
  metrics: {
    totalTravelMinutes: travelMode === "CAR" ? 60 : 95,
    totalWalkingMinutes: travelMode === "CAR" ? 0 : 25,
    totalTransitCost: travelMode === "CAR" ? 4200 : 3000,
    placeCount: 4,
    unavailableReasons: {},
  },
  ...over,
});

/** 1박 2일. 첫째 날 a·b, 둘째 날 c·d. */
export function generated(
  variants = [
    rawVariant("CAR", [rawDay(1, ["a", "b"]), rawDay(2, ["c", "d"])]),
  ],
  over: Record<string, unknown> = {},
) {
  return {
    title: "하동 여행",
    region: "HADONG",
    travelDate: "2026-08-01",
    duration: 2,
    days: variants[0].days,
    adjustments: [],
    variants,
    suggestions: [],
    ...over,
  };
}

/** 저장 요청을 그대로 받아 적은 응답. */
const echoSaved = (body: SaveItineraryRequest) => ({
  itineraryId: "itinerary-1",
  title: body.title,
  region: body.region,
  travelDate: body.travelDate,
  duration: body.duration,
  lastModifiedAt: "2026-08-01T00:00:00Z",
  days: body.days.map((day) => ({
    dayId: `saved-day-${day.dayIndex}`,
    dayIndex: day.dayIndex,
    totalTravelMinutes: day.totalTravelMinutes ?? null,
    totalTravelKm: day.totalTravelKm ?? null,
    items: day.items.map((item, index) => ({
      itemId: `saved-${item.contentId}`,
      contentId: item.contentId,
      title: item.title,
      order: index + 1,
      reason: item.reason ?? "",
      pinned: item.pinned,
      startTime: item.startTime ?? null,
      endTime: item.endTime ?? null,
    })),
  })),
});

export const contentDetail = (id: string) => ({
  contentId: id,
  title: `장소 ${id}`,
  address: "경남 하동군",
  summary: "",
  useTime: null,
  restDate: null,
  parking: null,
  stayDuration: null,
  reservationRequired: null,
  dataSource: null,
  images: [],
  category: "NATURE",
  region: "HADONG",
  latitude: 35 + (id.charCodeAt(0) - 96) / 100,
  longitude: 127.7,
});

export const listItem = (id: string, over: Record<string, unknown> = {}) => ({
  contentId: id,
  title: `장소 ${id}`,
  address: "경남 하동군",
  firstImage: "",
  category: "NATURE",
  region: "HADONG",
  latitude: 35.1,
  longitude: 127.7,
  distanceKm: 1,
  durationMinutes: null,
  distanceBasis: "STRAIGHT",
  ...over,
});

export const draftRequest = (
  over: Partial<DraftRequest> = {},
): DraftRequest => ({
  region: "HADONG",
  startDate: "2026-08-01",
  nights: 1,
  companions: ["WITH_KIDS"],
  options: { mode: "STRICT", travelModes: ["CAR"] },
  items: ["a", "b", "c", "d"].map((id) => basketItem(id)),
  ...over,
});

// 저장소에 남은 것을 되살리는 스토어는 비우기만 하면 이미 쓴 것으로 본다. 처음 상태로 돌린다.
function forgetDrafts() {
  useItineraryDraftStore.setState(
    useItineraryDraftStore.getInitialState(),
    true,
  );
  useTripEditStore.setState(useTripEditStore.getInitialState(), true);
  useDayStartStore.setState(useDayStartStore.getInitialState(), true);
}

/** 화면을 새로 고친 것처럼 메모리만 비운다. 저장소는 남는다. 화면은 먼저 거둔다. */
export function forgetPage() {
  forgetDrafts();
  useDamiStore.setState(useDamiStore.getInitialState(), true);
  useBasketStore.setState({ items: [], hydrated: false });
  useMapStageStore.setState(useMapStageStore.getInitialState(), true);
  dismissNotice();
}

/** 스토어와 저장소를 비우고, 시계를 여행 날(2026-08-01)보다 앞에 둔다. AI 이용에는 동의한 것으로 둔다. */
export function resetItineraryStores() {
  vi.setSystemTime(new Date(2026, 6, 20, 12));
  localStorage.clear();
  grantAiConsent();
  forgetDrafts();
  sessionStorage.clear();
  useDamiStore.getState().release();
  useBasketStore.getState().release();
  useItineraryMapSnapshotStore.setState({ snapshots: {}, hydrated: false });
  useMapStageStore.setState(useMapStageStore.getInitialState(), true);
  dismissNotice();
}

type Answer = (body: never) => unknown;

/** 요청을 적어 두고 정한 답을 준다. 답은 answers를 바꿔 정한다. */
export function createItineraryServer() {
  const calls: { key: string; body: unknown }[] = [];
  const answers: Record<string, Answer> = {
    [SESSION]: () => MEMBER,
    "post /auth/logout": () => ({ ok: true }),
    "put /api/v1/baskets/conditions": () => ({
      conditions: { duration: 2 },
      items: [],
    }),
    "get /api/v1/baskets": () => ({ items: [] }),
    "post /api/v1/baskets/items": () => ({}),
    [GENERATE]: () => generated(),
    [SAVE]: echoSaved as Answer,
    [MODIFY]: echoSaved as Answer,
  };

  function answerOf(key: string): Answer {
    if (answers[key]) return answers[key];
    const detail = /^get \/api\/v1\/contents\/([^/?]+)$/.exec(key);
    if (detail) return () => contentDetail(detail[1]);
    if (/^get \/api\/v1\/contents\/[^/]+\/nearby/.test(key)) {
      return answers.nearby ?? (() => ({ items: [] }));
    }
    if (key.startsWith("get /api/v1/contents?")) {
      return answers.region ?? (() => ({ totalCount: 0, items: [] }));
    }
    throw new Error(`정하지 않은 요청: ${key}`);
  }

  for (const method of ["get", "post", "put", "patch", "delete"] as const) {
    const hasBody = method !== "get" && method !== "delete";
    (apiClient[method] as unknown as Mock)
      .mockReset()
      .mockImplementation(async (url: string, body: unknown) => {
        const key = `${method} ${url}`;
        const sentBody =
          hasBody && body ? JSON.parse(JSON.stringify(body)) : undefined;
        calls.push({ key, body: sentBody });
        return { data: await answerOf(key)(sentBody as never) };
      });
  }

  // 길찾기는 이 앱의 Route Handler라 fetch로 부른다.
  const directions = vi.fn(
    async (points: { lat: number; lng: number }[]): Promise<unknown> => ({
      ok: true,
      route: {
        totalDistanceMeters: 5000,
        totalDurationSeconds: 600,
        segments: points
          .slice(1)
          .map(() => ({ distanceMeters: 5000, durationSeconds: 600 })),
        path: points.map(({ lat, lng }) => [lng, lat]),
      },
    }),
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init: { body: string }) => {
      const data = await directions(JSON.parse(init.body).points);
      return { ok: true, json: async () => data };
    }),
  );

  return {
    answers,
    directions,
    sent: (key: string) => calls.filter((call) => call.key === key),
    // 답을 붙들어 두었다가 원하는 때에 보낸다.
    hold: (key: string) => {
      const answer = answerOf(key);
      let release = () => {};
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      answers[key] = async (body) => {
        await gate;
        return answer(body);
      };
      return () => act(async () => release());
    },
  };
}

export type ItineraryServer = ReturnType<typeof createItineraryServer>;

export const failWith =
  (code: string, message = "실패했어요", status = 500): Answer =>
  () => {
    throw new ApiError(status, message, code);
  };

/** 화면이 사라져도 로그인 상태와 캐시는 남는 앱 틀. */
export function createAppFrame() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <AuthProvider>{children}</AuthProvider>
    </QueryClientProvider>
  );
}
