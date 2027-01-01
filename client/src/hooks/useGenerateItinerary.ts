"use client";

import { useQueryClient } from "@tanstack/react-query";

import { loadDaysWithTravel } from "@/hooks/loadDaysWithTravel";
import { useAuth } from "@/hooks/useAuth";
import { stayDefaultsQuery, unknownStayIds } from "@/hooks/useStayDefaults";
import { assertAiConsent } from "@/lib/aiConsent";
import { syncBasket } from "@/lib/basketSync";
import { type ParsedApiError, parseApiError } from "@/lib/errors";
import { toSaveDays } from "@/lib/itinerary";
import {
  activeVariantOf,
  buildLoginPreviewItinerary,
} from "@/lib/itineraryVariants";
import {
  itineraryDetailKey,
  itineraryListKey,
  SESSION_QUERY_KEY,
} from "@/lib/queryKeys";
import { generateItinerary, saveItinerary } from "@/services/itineraryService";
import { latestBasketItems, useBasketStore } from "@/stores/basketStore";
import {
  type DraftPhase,
  type DraftRequest,
  draftDays,
  useItineraryDraftStore,
} from "@/stores/itineraryDraftStore";
import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";
import type { ItineraryResponse } from "@/types/itinerary";
import { COMPANION_CONDITION_TO_SERVER } from "@/types/travel-condition";

// 새 토큰도 받지 못해 여기까지 온 코드.
const AUTH_FAILED = ["AUTH_REQUIRED", "AUTH_EXPIRED_TOKEN"];

// 예시는 서버가 없어도 보여야 하므로 기본 머무는 시간을 이만큼만 기다린다.
const STAY_WAIT_MS = 3000;

const draft = () => useItineraryDraftStore.getState();

function assertCurrent(turn: number) {
  if (draft().turn !== turn) throw new Error("그만둔 요청");
}

function loginPreviewOf(
  request: DraftRequest,
  items: BasketItem[],
): DraftPhase {
  const { region, startDate, nights, options } = request;
  return {
    status: "loginPreview",
    data: buildLoginPreviewItinerary(
      items,
      region,
      startDate,
      nights,
      options.dayStartTimes,
    ),
  };
}

function removeFromBasket(request: DraftRequest | null) {
  const used = new Set(request?.items.map((item) => item.content.id));
  const items = latestBasketItems();
  const rest = items.filter((item) => !used.has(item.content.id));
  if (rest.length < items.length) useBasketStore.getState().save(rest);
}

/**
 * 일정을 만들고 저장한다. 결과와 오류는 스토어에 적으므로 그사이 화면이 사라져도
 * 남는다.
 */
export function useGenerateItinerary() {
  const { status, runAuthed } = useAuth();
  const queryClient = useQueryClient();

  const sessionUser = () =>
    queryClient.getQueryData<{ user: { uid: string } | null }>(
      SESSION_QUERY_KEY,
    )?.user ?? null;

  // 토큰을 새로 받는 동안 다른 회원이 되었을 수 있다. 앞 회원의 것을 그 토큰으로
  // 다시 보내지 않게 보낼 때마다 차례를 본다.
  const runInTurn = <T>(
    current: number,
    send: (token?: string) => Promise<T>,
  ): Promise<T> =>
    runAuthed(async (token) => {
      assertCurrent(current);
      return send(token);
    });

  // 연결이 끊겨 새 토큰을 받지 못한 것이면 회원 정보가 남아 있다. 그때는 로그인이
  // 풀린 것이 아니므로 예시로 바꾸지 않고 다시 해 보게 한다.
  function isLoginLost({ code = "" }: ParsedApiError) {
    return AUTH_FAILED.includes(code) && !sessionUser();
  }

  // 예시의 머무는 시간이 바구니에서 본 것과 같게 한다. 바구니가 받아 둔 값이 있으면 다시
  // 묻지 않고, 받지 못하면 바구니처럼 1시간으로 둔다. 시각이 없는 예시에는 쓰이지 않는다.
  async function withStayDefaults({
    items,
    options,
  }: DraftRequest): Promise<BasketItem[]> {
    const ids = unknownStayIds(items);
    if (!options.dayStartTimes || ids.length === 0) return items;
    const contents = await Promise.race([
      queryClient.fetchQuery(stayDefaultsQuery(ids)).catch(() => []),
      new Promise<Content[]>((resolve) =>
        setTimeout(resolve, STAY_WAIT_MS, []),
      ),
    ]);
    const defaults = new Map(
      contents.map(({ id, defaultStayMinutes }) => [id, defaultStayMinutes]),
    );
    return items.map((item) =>
      defaults.has(item.content.id)
        ? {
            ...item,
            content: {
              ...item.content,
              defaultStayMinutes: defaults.get(item.content.id),
            },
          }
        : item,
    );
  }

  async function finishAsPreview(current: number, request: DraftRequest) {
    const items = await withStayDefaults(request);
    draft().finish(current, loginPreviewOf(request, items));
  }

  async function run(request: DraftRequest) {
    const { region, startDate, nights, companions, options, items } = request;
    const current = draft().start(request);
    if (status === "unauthenticated") {
      await finishAsPreview(current, request);
      return;
    }
    try {
      // 바구니를 맞추는 것도 만들려고 보내는 것이다. 그 앞에서 막는다.
      assertAiConsent();
      const data = await runInTurn(current, async (token) => {
        await syncBasket(
          {
            region,
            travelDate: startDate,
            duration: nights,
            companions: companions.map((c) => COMPANION_CONDITION_TO_SERVER[c]),
          },
          items,
          token,
        );
        assertCurrent(current);
        return generateItinerary(options, token);
      });
      draft().finish(current, { status: "preview", data });
    } catch (err) {
      const error = parseApiError(err);
      if (isLoginLost(error)) await finishAsPreview(current, request);
      else draft().finish(current, { status: "error", error });
    }
  }

  function generate(request: DraftRequest) {
    if (draft().phase.status !== "loading") void run(request);
  }

  async function save(title: string): Promise<ItineraryResponse | null> {
    const edited = draftDays(draft());
    if (toSaveDays(edited).length === 0) return null;
    const begun = draft().beginSave();
    if (!begun) return null;
    const { turn: current, data } = begun;
    const { request, variantIndex } = draft();
    const { travelMode } = activeVariantOf(data, variantIndex);
    const { region, travelDate, duration } = data;
    let saved: ItineraryResponse;
    let uid: string | undefined;
    try {
      const days = toSaveDays(
        await loadDaysWithTravel(queryClient, edited, travelMode),
      );
      saved = await runInTurn(current, (token) => {
        // 세션이 끝난 채로 눌러도 보내면서 회원으로 이어질 수 있어, 보낼 때마다 본다.
        uid = sessionUser()?.uid;
        return saveItinerary(
          { title, region, travelDate, duration, travelMode, days },
          token,
        );
      });
    } catch (err) {
      const error = parseApiError(err);
      draft().finish(current, { status: "preview", data, error });
      return null;
    }
    if (uid && sessionUser()?.uid === uid) {
      queryClient.setQueryData(
        itineraryDetailKey(uid, saved.itineraryId),
        saved,
      );
      void queryClient.invalidateQueries({ queryKey: itineraryListKey(uid) });
    }
    if (!draft().finish(current, { status: "saved", data: saved })) return null;
    removeFromBasket(request);
    return saved;
  }

  return { generate, save };
}
