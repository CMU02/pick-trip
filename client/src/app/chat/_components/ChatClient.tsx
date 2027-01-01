"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { HomeViewToggle } from "@/components/layout/HomeViewToggle";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/useAuth";
import { useContentCoordinates } from "@/hooks/useContentCoordinates";
import { useDamiChat } from "@/hooks/useDamiChat";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useRegionPlaces } from "@/hooks/useRegionPlaces";
import { hasAiConsent } from "@/lib/aiConsent";
import {
  hasSpokenNights,
  missingSentence,
  numberedPlaces,
} from "@/lib/dami/chat";
import type { ConditionChange } from "@/lib/dami/conditionEdit";
import { loginHref, planHref, planOptions } from "@/lib/dami/plan";
import { missingForPlan, tripRegionOf } from "@/lib/dami/snapshot";
import { talkRegion } from "@/lib/dami/talks";
import { contentCoord } from "@/lib/geo";
import { savePendingGenerateOptions } from "@/lib/pendingGenerate";
import { cn } from "@/lib/utils";
import { requestAiConsent } from "@/stores/aiConsentStore";
import { useDamiStore } from "@/stores/damiStore";
import { tripKeyOf, useDayStartStore } from "@/stores/dayStartStore";
import { useItineraryDraftStore } from "@/stores/itineraryDraftStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import { showNotice } from "@/stores/noticeStore";
import type { Content } from "@/types/content";
import { REGIONS, type Region } from "@/types/region";

import { buildScenePins, countInView } from "../_lib/mapPins";
import { ChatHeader, moodOf } from "./ChatHeader";
import { ChatStart } from "./ChatStart";
import { Composer, type ComposerHandle } from "./Composer";
import styles from "./chat.module.css";
import { FoldedBar } from "./FoldedBar";
import { MessageList } from "./MessageList";
import { ReopenedNote } from "./ReopenedNote";

const NEW_TALK_BUSY =
  "답을 기다리는 중이에요. 답이 오면 새로 시작할 수 있어요.";
const PLAN_SAVING = "일정을 저장하는 중이에요. 저장이 끝나면 만들 수 있어요.";
// 열린 대화가 지도를 다 가리는 화면. shell.module.css와 같은 기준이다.
const MAP_COVERED = "(max-width: 767px) and (max-height: 560px)";

export function ChatClient() {
  const router = useRouter();
  const composerRef = useRef<ComposerHandle>(null);
  const chat = useDamiChat((text) => composerRef.current?.fill(text));
  const { status } = useAuth();
  // 랜딩이나 대시보드에서 넘긴 첫 문장. 곧 보내므로 첫 화면을 거치지 않는다.
  const hasDraft = useDamiStore((s) => s.draft !== null);
  const bounds = useMapStageStore((s) => s.bounds);
  const isCoverable = useMediaQuery(MAP_COVERED);
  // 접은 대화. 다른 대화로 바뀌면 펴진 채 시작한다.
  const [foldedTalkId, setFoldedTalkId] = useState<string | null>(null);
  // 저장하지 않은 일정을 버려도 되는지 묻는 중.
  const [discarding, setDiscarding] = useState<{
    isLoginAccepted: boolean;
  } | null>(null);
  // 묻는 창을 연 버튼. radix는 창 밖의 버튼으로 돌아가지 못한다.
  const openerRef = useRef<Element | null>(null);
  const panelRef = useRef<HTMLElement>(null);
  // 접는 버튼과 펴는 버튼 가운데 지금 있는 것.
  const foldRef = useRef<HTMLButtonElement>(null);

  const { messages, snapshot, tripRegion, isReopened } = chat;
  const hasTalk = messages.length > 0 || chat.isRestoring || hasDraft;
  const isFolded = foldedTalkId !== null && foldedTalkId === chat.talkId;
  const view = !hasTalk ? "start" : isFolded ? "folded" : "open";
  const isThinking = chat.awaitingReply || hasDraft;

  const numbered = numberedPlaces(messages, {
    tripRegion,
    isMoving: chat.isMoving,
  });
  const recommended = numbered?.places ?? [];
  const reopenedRegion = isReopened ? talkRegion(messages) : null;
  const mapRegion = reopenedRegion ?? tripRegion ?? REGIONS[0];
  const { places, isComplete, isError, retry } = useRegionPlaces(mapRegion);

  // 담은 곳의 좌표는 지역 장소에서 먼저 찾는다. 다 받고도 없는 것만 따로 묻는다.
  const placeIds = new Set(places.map((content) => content.id));
  const recommendedIds = recommended.map((place) => place.content.id);
  const { coords } = useContentCoordinates(
    isComplete || isError
      ? snapshot.basket
          .map((item) => item.content)
          .filter(
            (content) =>
              !contentCoord(content) &&
              !placeIds.has(content.id) &&
              !recommendedIds.includes(content.id),
          )
          .map((content) => content.id)
      : [],
  );
  const pins = buildScenePins({
    numbered: recommended,
    basket: snapshot.basket,
    places,
    coords,
  });
  const numberedPins = pins.filter((pin) => pin.number !== null);
  const fit = numbered
    ? {
        key: `${chat.talkId}:${recommendedIds.join(",")}`,
        points: numberedPins,
      }
    : {
        key: `region:${mapRegion}`,
        points: places.flatMap((content) => contentCoord(content) ?? []),
      };

  // 맞출 곳이 없으면 지도는 앞 지역이나 처음 자리에 머문다. 그 범위를 보내면 다른 지역에서 찾는다.
  const isMapUsable =
    fit.points.length > 0 && !(view === "open" && isCoverable);
  const mapView = isMapUsable ? bounds : null;

  // 여행 지역은 불러온 뒤에야 안다. 그 전에 놓으면 다른 지역을 비췄다가 옮겨 간다.
  useEffect(() => {
    if (!chat.ready) return;
    useMapStageStore.getState().setScene({ owner: "chat", pins, fit });
  }, [chat.ready, pins, fit]);

  useEffect(() => () => useMapStageStore.getState().clearScene("chat"), []);

  // 이어 갈 대화가 있는지 모르는 동안에는 정하지 않는다. 그때는 틀이 html[data-talk]을 본다.
  const isViewKnown = chat.ready || hasTalk;
  useLayoutEffect(() => {
    if (!isViewKnown) return;
    useMapStageStore.getState().setPanel(view === "open" ? "open" : "floating");
  }, [isViewKnown, view]);

  function handleSend(text: string) {
    requestAiConsent("talk", () => {
      setFoldedTalkId(null);
      if (mapView) chat.send(text, { mapView });
      else chat.send(text);
    });
  }

  function handleCondition(change: ConditionChange) {
    requestAiConsent("talk", () => {
      void chat.applyCondition(change, mapView);
      // 손으로 누르는 화면에서 입력창에 두면 키보드가 올라와 답을 가린다.
      const isTouch = window.matchMedia("(pointer: coarse)").matches;
      (isTouch ? panelRef : composerRef).current?.focus();
    });
  }

  // 누른 버튼이 사라지므로 그 자리를 잇는 버튼으로 포커스를 옮긴다.
  function setFolded(shouldFold: boolean) {
    flushSync(() => setFoldedTalkId(shouldFold ? chat.talkId : null));
    foldRef.current?.focus();
  }

  function handleNewTalk() {
    if (chat.newTalk()) panelRef.current?.focus();
    else showNotice(NEW_TALK_BUSY);
  }

  async function handleRegion(region: Region) {
    await chat.changeConditions([{ kind: "region", region }]);
  }

  async function handleSwitchRegion(region: Region) {
    await handleRegion(region);
    // 바꾸면 안내가 사라진다.
    if (document.activeElement === document.body) panelRef.current?.focus();
  }

  async function handleToggle(content: Content) {
    const message = await chat.toggleBasket(content);
    if (message) showNotice(message);
  }

  async function handleAddAll(contents: Content[]) {
    const message = await chat.addAll(contents);
    if (message) showNotice(message);
  }

  // 모자란 조건은 담이가 묻고, 다 갖춰졌으면 일정 화면에서 바로 만든다. 로그인 안내를
  // 보고 누를 때도 그사이 바뀐 조건을 처음부터 다시 본다.
  async function handlePlan(isLoginAccepted = false, canDiscard = false) {
    const missing = missingForPlan(snapshot);
    const region = tripRegionOf(snapshot);
    const href = planHref(snapshot);
    if (missing.length > 0 || !region || !href) {
      const placedIds = snapshot.basket
        .filter(({ content }) => content.region === region)
        .map(({ content }) => content.id);
      chat.say({
        text: missingSentence(missing, {
          isNightsKnown: hasSpokenNights(messages),
          placeCount: placedIds.length,
          recommendedCount: recommended.filter(
            ({ content }) =>
              content.region === region && !placedIds.includes(content.id),
          ).length,
        }),
        mood: "thinking",
        actions: [],
      });
      return;
    }
    const draft = useItineraryDraftStore.getState();
    // 저장하던 일정을 비우면 저장하지 못했을 때 되살릴 수 없다.
    if (draft.phase.status === "saving") {
      showNotice(PLAN_SAVING);
      return;
    }
    const isLeaving = status === "authenticated" || isLoginAccepted;
    if (isLeaving && !hasAiConsent()) {
      requestAiConsent(
        "itinerary",
        () => void handlePlan(isLoginAccepted, canDiscard),
      );
      return;
    }
    if (isLeaving && !canDiscard && draft.phase.status === "preview") {
      setDiscarding({ isLoginAccepted });
      return;
    }
    if (!(await chat.prepareRegion(region))) return;
    if (isLeaving) {
      const dayStart = useDayStartStore.getState();
      // 둘째 날부터의 시각은 바구니의 여행에 붙어 있다. 담이와는 지역을 말하지 않고
      // 담은 곳으로만 정했을 수 있다.
      const { basketTrip } = useDamiStore.getState();
      const isSameTrip = dayStart.tripKey === tripKeyOf(basketTrip);
      savePendingGenerateOptions(
        planOptions(snapshot, isSameTrip ? dayStart.times : []),
      );
      draft.reset();
      router.push(status === "authenticated" ? href : loginHref(href));
      return;
    }
    chat.say({
      text: "일정을 만들려면 로그인이 필요해요. 담은 곳과 나눈 대화는 로그인해도 그대로 있어요.",
      mood: "happy",
      actions: [{ kind: "login", next: href }],
    });
  }

  return (
    <main
      data-view={view}
      data-ready={chat.ready || undefined}
      className={styles.root}
    >
      <h1 className="sr-only">담이와 일정 짜기</h1>
      {status !== "unauthenticated" && (
        <div className={styles.view}>
          <HomeViewToggle
            current="map"
            className={cn("shadow-md", status === "loading" && "member-only")}
          />
        </div>
      )}
      <section
        ref={panelRef}
        aria-label="담이와 대화"
        tabIndex={-1}
        className={styles.panel}
      >
        {view === "start" && (
          <ChatStart
            tripRegion={tripRegion}
            visibleCount={
              chat.ready && isComplete && bounds && fit.points.length > 0
                ? countInView(pins, bounds)
                : null
            }
            isPlacesError={isError}
            isBusy={!chat.ready || chat.pending}
            hasPastTalks={status === "unauthenticated" && chat.talks.length > 0}
            onRetryPlaces={retry}
            onRegionChange={handleRegion}
            onExample={(text) => composerRef.current?.fill(text)}
          />
        )}
        {view === "folded" && (
          <FoldedBar
            ref={foldRef}
            mood={moodOf(messages)}
            placeCount={recommended.length}
            pinnedCount={bounds ? numberedPins.length : 0}
            isThinking={isThinking}
            onOpen={() => setFolded(false)}
          />
        )}
        {view === "open" && (
          <ChatHeader
            foldRef={foldRef}
            messages={messages}
            snapshot={chat.frozenSnapshot ?? snapshot}
            isThinking={isThinking}
            onNewTalk={messages.length > 0 ? handleNewTalk : undefined}
            onFold={() => setFolded(true)}
          />
        )}
        {view === "open" &&
          reopenedRegion &&
          tripRegion &&
          reopenedRegion !== tripRegion && (
            <ReopenedNote
              tripRegion={tripRegion}
              talkRegion={reopenedRegion}
              isDisabled={chat.pending}
              onSwitch={() => handleSwitchRegion(reopenedRegion)}
            />
          )}
        <MessageList
          // 대화를 바꿀 때 지난 답이 새로 온 것처럼 떠오르지 않게 나눈다.
          key={chat.talkId}
          chat={chat}
          isGuest={status !== "authenticated"}
          numbered={numbered}
          isShown={view === "open"}
          isThinking={isThinking}
          isMapAvailable={mapView !== null}
          onSend={handleSend}
          onCondition={handleCondition}
          onToggle={handleToggle}
          onAddAll={handleAddAll}
          onPlan={() => handlePlan()}
          onLoginAndPlan={() => handlePlan(true)}
        />
        <Composer
          ref={composerRef}
          isDisabled={!chat.ready || chat.pending}
          onSend={handleSend}
        />
      </section>
      <AlertDialog
        open={discarding !== null}
        onOpenChange={(isOpen) => !isOpen && setDiscarding(null)}
      >
        <AlertDialogContent
          onOpenAutoFocus={() => {
            openerRef.current = document.activeElement;
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const opener = openerRef.current;
            if (opener instanceof HTMLElement) opener.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>일정을 새로 만들까요?</AlertDialogTitle>
            <AlertDialogDescription>
              저장하지 않은 일정이 있어요. 새로 만들면 그 일정과 바꾼 순서는
              사라져요.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>취소</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void handlePlan(discarding?.isLoginAccepted, true)}
            >
              새로 만들기
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
