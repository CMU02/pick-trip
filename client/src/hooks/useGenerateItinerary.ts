"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { useAuth } from "@/hooks/useAuth";
import { syncBasket } from "@/lib/basketSync";
import { type ParsedApiError, parseApiError } from "@/lib/errors";
import { toSaveDays } from "@/lib/itinerary";
import { buildLoginPreviewItinerary } from "@/lib/itineraryVariants";
import { SESSION_QUERY_KEY } from "@/lib/queryKeys";
import {
  generateItinerary,
  modifyItinerary,
  saveItinerary,
} from "@/services/itineraryService";
import { latestBasketItems, useBasketStore } from "@/stores/basketStore";
import {
  type DraftPhase,
  type DraftRequest,
  draftDays,
  useItineraryDraftStore,
} from "@/stores/itineraryDraftStore";
import { useSavedItinerariesStore } from "@/stores/savedItinerariesStore";
import type { ItineraryResponse } from "@/types/itinerary";
import { COMPANION_CONDITION_TO_SERVER } from "@/types/travel-condition";

// 새 토큰도 받지 못해 여기까지 온 코드.
const AUTH_FAILED = ["AUTH_REQUIRED", "AUTH_EXPIRED_TOKEN"];

const draft = () => useItineraryDraftStore.getState();

function assertCurrent(turn: number) {
  if (draft().turn !== turn) throw new Error("그만둔 요청");
}

function loginPreviewOf(request: DraftRequest): DraftPhase {
  const { items, region, startDate, nights, options } = request;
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

// 저장한 일정의 목록은 이 기기에만 있다. 늦게 온 응답이라도 남기지 않으면 다시 찾을
// 수 없다. 그사이 다른 회원이 되었으면 그 회원의 목록에 섞이므로 남기지 않는다.
function recordSaved(saved: ItineraryResponse, member: string | null) {
  const { uid, releasedUid, add } = useSavedItinerariesStore.getState();
  if ((uid ?? releasedUid) !== member) return;
  const { itineraryId, title, region, travelDate, duration } = saved;
  add({
    itineraryId,
    title,
    region,
    travelDate,
    duration,
    savedAt: Date.now(),
  });
}

function removeFromBasket(request: DraftRequest | null) {
  const used = new Set(request?.items.map((item) => item.content.id));
  const items = latestBasketItems();
  const rest = items.filter((item) => !used.has(item.content.id));
  if (rest.length < items.length) useBasketStore.getState().save(rest);
}

/**
 * 일정을 만들고 저장한다. 결과는 스토어에 적으므로 그사이 화면이 사라져도 남는다.
 * 처음 저장의 오류는 스토어의 phase에, 고친 것 저장의 오류는 saveError에 있다.
 */
export function useGenerateItinerary() {
  const { status, runAuthed } = useAuth();
  const queryClient = useQueryClient();
  const turn = useItineraryDraftStore((state) => state.turn);
  const [failure, setFailure] = useState<{
    turn: number;
    error: ParsedApiError;
  } | null>(null);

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
    const session = queryClient.getQueryData<{ user: unknown }>(
      SESSION_QUERY_KEY,
    );
    return AUTH_FAILED.includes(code) && !session?.user;
  }

  async function run(request: DraftRequest) {
    const { region, startDate, nights, companions, options, items } = request;
    const current = draft().start(request);
    if (status === "unauthenticated") {
      draft().finish(current, loginPreviewOf(request));
      return;
    }
    try {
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
      draft().finish(
        current,
        isLoginLost(error)
          ? loginPreviewOf(request)
          : { status: "error", error },
      );
    }
  }

  function generate(request: DraftRequest) {
    if (draft().phase.status !== "loading") void run(request);
  }

  async function save(title: string): Promise<ItineraryResponse | null> {
    const days = toSaveDays(draftDays(draft()));
    if (days.length === 0) return null;
    const begun = draft().beginSave();
    if (!begun) return null;
    const { turn: current, data } = begun;
    const { request } = draft();
    // 세션이 끝난 채로 눌러도 보내면서 같은 회원으로 이어질 수 있다.
    const { uid, releasedUid } = useSavedItinerariesStore.getState();
    const member = uid ?? releasedUid;
    const { region, travelDate, duration } = data;
    let saved: ItineraryResponse;
    try {
      saved = await runInTurn(current, (token) =>
        saveItinerary({ title, region, travelDate, duration, days }, token),
      );
    } catch (err) {
      const error = parseApiError(err);
      draft().finish(current, { status: "preview", data, error });
      return null;
    }
    recordSaved(saved, member);
    if (!draft().finish(current, { status: "saved", data: saved })) return null;
    removeFromBasket(request);
    return saved;
  }

  async function saveChanges(): Promise<ItineraryResponse | null> {
    const { phase } = draft();
    const days = toSaveDays(draftDays(draft()));
    if (phase.status !== "saved" || days.length === 0) return null;
    const current = draft().beginSaveChanges();
    if (current === null) return null;
    setFailure(null);
    const { itineraryId, title, region, travelDate, duration } = phase.data;
    try {
      const saved = await runInTurn(current, (token) =>
        modifyItinerary(
          itineraryId,
          { title, region, travelDate, duration, days },
          token,
        ),
      );
      return draft().replaceSaved(current, saved) ? saved : null;
    } catch (err) {
      draft().failSaveChanges(current);
      setFailure({ turn: current, error: parseApiError(err) });
      return null;
    }
  }

  return {
    generate,
    save,
    saveChanges,
    saveError: failure?.turn === turn ? failure.error : null,
  };
}
