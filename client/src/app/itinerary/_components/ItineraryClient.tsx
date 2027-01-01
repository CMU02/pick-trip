"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { useAuth } from "@/hooks/useAuth";
import { useBasket } from "@/hooks/useBasket";
import { useContentCoordinates } from "@/hooks/useContentCoordinates";
import { useGenerateItinerary } from "@/hooks/useGenerateItinerary";
import { useItineraryConsent } from "@/hooks/useItineraryConsent";
import { contentCoord } from "@/lib/geo";
import { hasPendingGenerate, takePendingGenerate } from "@/lib/pendingGenerate";
import { useAiConsentStore } from "@/stores/aiConsentStore";
import { useDamiStore } from "@/stores/damiStore";
import {
  type DraftPhase,
  type DraftRequest,
  keptDraftStatus,
  useItineraryDraftStore,
} from "@/stores/itineraryDraftStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import { showNotice } from "@/stores/noticeStore";
import type { BasketItem } from "@/types/basket";
import type { ItineraryResponse } from "@/types/itinerary";

import {
  buildRequest,
  isPastDate,
  type TripParams,
} from "../_lib/buildRequest";
import { buildWaitingScene } from "../_lib/itineraryScene";
import { LOGIN_LOST } from "../_lib/itinerarySummary";
import { DraftView } from "./DraftView";
import { GenerateFailed } from "./GenerateFailed";
import { GeneratingState } from "./GeneratingState";
import { ItinerarySkeleton } from "./ItinerarySkeleton";

const PAST_DATE = "이미 지난 날이에요. 바구니에서 날짜를 다시 골라 주세요.";
const SAVING = "일정을 저장하는 중이에요. 저장이 끝나면 만들 수 있어요.";

const LOGIN_TO_RESUME = "다시 로그인하면 만들던 일정을 이어서 볼 수 있어요.";
const LOGIN_TO_OPEN_SAVED =
  "이미 저장한 일정이에요. 다시 로그인하면 내 일정에서 볼 수 있어요.";

const subscribeNothing = () => () => {};

/** 보지 않아도 알 수 있게 읽어 줄 말. 만드는 중과 실패는 그 화면이 알린다. */
function announcementOf({ status }: DraftPhase): string {
  if (status === "preview" || status === "saving") return "일정을 만들었어요";
  return status === "loginPreview" ? "예시 일정이에요" : "";
}

/**
 * 만들어 달라고 남긴 것이 있으면 만들고, 없으면 만들어 둔 일정을 보인다. 저장을 마쳤으면
 * 저장한 일정의 화면으로, 둘 다 없으면 바구니로 보낸다. 새로 고쳤으면 되살아난 것을 본다.
 */
export function ItineraryClient(trip: TripParams) {
  const router = useRouter();
  const { status } = useAuth();
  const { hydrated: isBasketReady } = useBasket();
  const isDamiReady = useDamiStore((s) => s.hydrated);
  const phase = useItineraryDraftStore((s) => s.phase);
  const request = useItineraryDraftStore((s) => s.request);
  const turn = useItineraryDraftStore((s) => s.turn);
  const { generate } = useGenerateItinerary();
  const askConsent = useItineraryConsent();

  const isMember = status === "authenticated";
  const isReady =
    status !== "loading" && isBasketReady && (!isMember || isDamiReady);

  const hasPending = useSyncExternalStore(
    subscribeNothing,
    hasPendingGenerate,
    () => false,
  );
  const [hasEntered, setHasEntered] = useState(false);
  // 곧 새로 만들 것이면 앞 일정을 잠깐 비치지 않는다.
  const isEntering = hasPending && !hasEntered;

  const viewRef = useRef<HTMLDivElement>(null);
  const hasFocusRef = useRef(false);
  const wasSavingRef = useRef(false);

  /** 지금 만들면 일정을 잃기만 하는 때면 까닭을 알리고 false를 준다. */
  function canStart(next: DraftRequest): boolean {
    const { phase: now } = useItineraryDraftStore.getState();
    let reason: string | null = null;
    if (now.status === "saving") reason = SAVING;
    // 만들어 둔 일정이 예시로 바뀐다.
    else if (now.status === "preview" && status === "unauthenticated") {
      reason = LOGIN_LOST;
    } else if (isPastDate(next.startDate)) reason = PAST_DATE;
    if (reason) showNotice(reason);
    return reason === null;
  }

  function start(next: DraftRequest) {
    const { phase: now } = useItineraryDraftStore.getState();
    if (!isReady || now.status === "loading" || !canStart(next)) return;
    askConsent(() => {
      // 묻는 동안 날이 바뀌었을 수 있다.
      if (!canStart(next)) return;
      generate(next);
      // 바구니를 내려 보다 만들었으면 제목이 화면 밖에 있다.
      window.scrollTo(0, 0);
      // 앞 일정을 두고 나눈 말이 새 일정에 이어지지 않게 한다. 지난 대화에는 남는다.
      if (isMember) useDamiStore.getState().newTalk({ isForced: true });
    }, leaveIfEmpty);
  }

  /** 들어오자마자 만들려다 거절하면 이 화면에 보일 것이 없다. 이미 떠났으면 그대로 둔다. */
  function leaveIfEmpty() {
    const { phase: now } = useItineraryDraftStore.getState();
    if (now.status === "idle" && window.location.pathname === "/itinerary") {
      router.replace("/basket");
    }
  }

  // 만들던 것은 여기서 비우지 않는다. 비어 있다고 보고 바구니로 보내는 것과 겹치므로 옮겨
  // 간 화면이 비운다.
  function openSaved({ itineraryId }: ItineraryResponse) {
    router.replace(`/itineraries/${itineraryId}`);
  }

  /** 보일 일정이 없다. 로그인이 풀려 숨긴 것이 있으면 어떻게 볼 수 있는지 알린다. */
  function leaveToBasket() {
    const kept = keptDraftStatus();
    if (kept) {
      showNotice(kept === "saved" ? LOGIN_TO_OPEN_SAVED : LOGIN_TO_RESUME);
    }
    router.replace("/basket");
  }

  const enter = useEffectEvent(() => {
    const { phase: now } = useItineraryDraftStore.getState();
    if (!hasPendingGenerate()) {
      // 만들어도 되는지 묻고 있다. 비어 있다고 바구니로 보내지 않는다.
      if (useAiConsentStore.getState().request) return;
      // 새로 고쳤다. 누구인지 알아야 남은 일정을 되살린다.
      if (now.status === "idle" && status === "loading" && keptDraftStatus()) {
        return;
      }
      setHasEntered(true);
      if (now.status === "idle") leaveToBasket();
      if (now.status === "saved") openSaved(now.data);
      return;
    }
    if (!isReady) return;
    // 만들지 못하고 보내더라도 먼저 지운다. 남으면 다음에 들어올 때 갑자기 만든다.
    const options = takePendingGenerate();
    setHasEntered(true);
    // 로그인하지 않고 뒤로 돌아왔다. 고치던 예시를 그대로 둔다.
    if (!isMember && now.status === "loginPreview") return;
    const next = options && buildRequest(trip, options);
    if (next) {
      start(next);
      return;
    }
    if (isPastDate(trip.startDate)) {
      showNotice(PAST_DATE);
      router.replace("/basket");
      return;
    }
    // 만들 조건이 없이 들어왔어도 보던 일정이 있으면 그것을 보인다.
    if (now.status === "saved") openSaved(now.data);
    if (now.status === "idle") leaveToBasket();
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: 준비되었거나 일정이 바뀌었을 때 다시 본다. 만들다 끊긴 표시를 지우면 idle에서 idle로 바뀐다
  useEffect(() => enter(), [isReady, phase]);

  // 화면이 바뀔 때마다 지우면 지도가 깜빡이므로 떠날 때만 지운다.
  useEffect(
    () => () => useMapStageStore.getState().clearScene("itinerary"),
    [],
  );

  // 누른 버튼이 화면과 함께 사라졌을 때만 초점을 받는다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 화면이 바뀔 때마다 본다
  useEffect(() => {
    if (hasFocusRef.current && document.activeElement === document.body) {
      viewRef.current?.focus({ preventScroll: true });
    }
  }, [phase.status]);

  useEffect(() => {
    if (phase.status === "saved" && wasSavingRef.current) {
      showNotice("일정을 저장했어요");
      // 시간표를 내려 보다 저장했으면 옮겨 갈 화면의 제목이 화면 밖에 있다.
      window.scrollTo(0, 0);
    }
    wasSavingRef.current = phase.status === "saving";
  }, [phase.status]);

  const isWaiting =
    isEntering ||
    phase.status === "idle" ||
    phase.status === "saved" ||
    !request;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: 누르는 곳이 아니라 초점이 안에 있는지만 본다
    <div
      ref={viewRef}
      tabIndex={-1}
      onFocus={() => {
        hasFocusRef.current = true;
      }}
      onBlur={({ relatedTarget }) => {
        // 누른 버튼이 꺼져 초점이 풀렸으면 옮겨 간 곳이 없다.
        if (relatedTarget) hasFocusRef.current = false;
      }}
      className="flex flex-1 flex-col outline-none"
    >
      {isWaiting ? (
        <ItinerarySkeleton />
      ) : (
        <>
          <p role="status" className="sr-only">
            {announcementOf(phase)}
          </p>
          <PhaseView
            phase={phase}
            request={request}
            turn={turn}
            canStart={canStart}
            onStart={start}
          />
        </>
      )}
    </div>
  );
}

interface PhaseViewProps {
  phase: Exclude<DraftPhase, { status: "idle" | "saved" }>;
  request: DraftRequest;
  turn: number;
  canStart: (request: DraftRequest) => boolean;
  onStart: (request: DraftRequest) => void;
}

function PhaseView({
  phase,
  request,
  turn,
  canStart,
  onStart,
}: PhaseViewProps) {
  switch (phase.status) {
    case "loading":
      return (
        <>
          <WaitingScene items={request.items} />
          <GeneratingState />
        </>
      );
    case "error":
      return (
        <>
          <WaitingScene items={request.items} />
          <GenerateFailed
            error={phase.error}
            onRetry={() => onStart(request)}
          />
        </>
      );
    default:
      return (
        <DraftView
          key={turn}
          phase={phase}
          request={request}
          canRegenerate={() => canStart(request)}
          onRegenerate={() => onStart(request)}
        />
      );
  }
}

/** 만드는 동안 지도에 담은 곳을 둔다. */
function WaitingScene({ items }: { items: BasketItem[] }) {
  const { coords } = useContentCoordinates(
    items
      .filter(({ content }) => !contentCoord(content))
      .map(({ content }) => content.id),
  );
  useEffect(() => {
    useMapStageStore.getState().setScene(buildWaitingScene(items, coords));
  }, [items, coords]);
  return null;
}
