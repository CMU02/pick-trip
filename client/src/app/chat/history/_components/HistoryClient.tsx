"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { DamiFace } from "@/components/DamiFace";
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
import { Button } from "@/components/ui/button";
import { useBasket } from "@/hooks/useBasket";
import { numberedPlaces } from "@/lib/dami/chat";
import { tripRegionOf } from "@/lib/dami/snapshot";
import { loadTalk } from "@/lib/dami/talkStorage";
import { groupTalks, MAX_TALKS, restoreMessages } from "@/lib/dami/talks";
import { contentCoord } from "@/lib/geo";
import { useDamiStore } from "@/stores/damiStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import { showNotice } from "@/stores/noticeStore";
import type { BasketItem } from "@/types/basket";
import type { MapScene, ScenePin } from "@/types/mapScene";
import type { Region } from "@/types/region";
import type { TalkOwner, TalkSummary } from "@/types/talk";

import { TalkRow, talkRowId } from "./TalkRow";

const BUSY_OPEN = "답을 기다리는 중이에요. 답이 오면 다른 대화를 열 수 있어요.";
const BUSY_NEW = "답을 기다리는 중이에요. 답이 오면 새로 시작할 수 있어요.";
const BUSY_REMOVE = "답을 기다리는 중이에요. 답이 오면 지울 수 있어요.";
const BUSY_CHANGE =
  "다른 변경을 적용하는 중이에요. 잠시 뒤에 다시 눌러 주세요.";

function tellBusy(whileWaiting: string) {
  const { awaitingReply } = useDamiStore.getState();
  showNotice(awaitingReply ? whileWaiting : BUSY_CHANGE);
}
// 다른 탭에서 지웠거나 30개를 넘겨 밀려났다.
const GONE = "이 대화는 이제 남아 있지 않아요.";

// 이 대화를 열었을 때 지도에 뜰 추천. 나누던 대화가 아니면 다시 연 모습으로 센다.
function previewScene(
  id: string,
  owner: TalkOwner,
  basket: BasketItem[],
  tripRegion: Region | null,
  isOngoing: boolean,
): MapScene {
  const messages = loadTalk(owner, id)?.messages ?? [];
  const numbered = numberedPlaces(
    isOngoing ? messages : restoreMessages(messages, tripRegion, () => id),
    { tripRegion, isMoving: false },
  );
  const inBasket = new Set(basket.map((item) => item.content.id));
  const places = numbered?.places ?? [];
  // 좌표가 없어 빠지는 곳도 번호는 차지한다. 카드 번호와 어긋나지 않게 한다.
  const pins = places.flatMap(({ content, reason }, index): ScenePin[] => {
    const coord = contentCoord(content);
    if (!coord) return [];
    return [
      {
        ...coord,
        content,
        number: index + 1,
        isInBasket: inBasket.has(content.id),
        reason: reason || undefined,
      },
    ];
  });
  return {
    owner: "history",
    pins,
    fit:
      pins.length > 0
        ? {
            // 같은 대화라도 새 추천이 오면 다시 맞춘다.
            key: `${id}:${places.map((place) => place.content.id).join(",")}`,
            points: pins.map(({ lat, lng }) => ({ lat, lng })),
          }
        : null,
  };
}

function TalkListSkeleton() {
  return (
    <div role="status" className="p-3 pt-11">
      <span className="sr-only">대화를 불러오고 있어요</span>
      {["first", "second", "third"].map((key) => (
        <div
          key={key}
          className="flex h-[72px] animate-pulse items-center gap-3 px-4 motion-reduce:animate-none"
        >
          <div className="size-12 flex-none rounded-lg bg-muted" />
          <div className="flex flex-1 flex-col gap-2">
            <div className="h-3.5 w-3/5 rounded bg-muted" />
            <div className="h-3 w-2/5 rounded bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function HistoryClient() {
  const router = useRouter();
  const chat = useDamiStore();
  const { items: basket } = useBasket();
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [isClearing, setIsClearing] = useState(false);
  const askRef = useRef<HTMLAnchorElement>(null);
  const clearRef = useRef<HTMLButtonElement>(null);

  const { hydrated, talks, talkId, owner, pending, isReopened } = chat;
  const tripRegion = tripRegionOf({ trip: chat.trip, basket });
  const previewed = hydrated
    ? (talks.find((talk) => talk.id === previewId) ?? talks[0] ?? null)
    : null;
  const isOngoing = previewed?.id === talkId && !isReopened;

  // 다른 탭에서 나누거나 지운 대화는 이 탭의 스토어에 알려지지 않는다.
  useEffect(() => {
    const { refreshTalks } = useDamiStore.getState();
    refreshTalks();
    window.addEventListener("storage", refreshTalks);
    return () => window.removeEventListener("storage", refreshTalks);
  }, []);

  // previewed는 대화가 저장될 때마다 새 값이라, 기다리던 답이 오면 핀도 따라 바뀐다.
  useEffect(() => {
    const { setScene, clearScene } = useMapStageStore.getState();
    if (!previewed) {
      clearScene("history");
      return;
    }
    setScene(previewScene(previewed.id, owner, basket, tripRegion, isOngoing));
  }, [previewed, owner, basket, tripRegion, isOngoing]);

  // 장면이 바뀔 때마다 지우면 고른 핀이 풀리므로 떠날 때만 지운다.
  useEffect(() => () => useMapStageStore.getState().clearScene("history"), []);

  function focusRow(id: string | undefined) {
    const row = id && document.getElementById(talkRowId(id));
    (row || askRef.current)?.focus();
  }

  // 이 줄이 사라지면 포커스를 받을 줄.
  function neighborOf(id: string): string | undefined {
    const index = talks.findIndex((talk) => talk.id === id);
    return (talks[index + 1] ?? talks[index - 1])?.id;
  }

  function handleNewTalk() {
    if (chat.newTalk()) router.push("/chat");
    else tellBusy(BUSY_NEW);
  }

  function handleOpen(id: string) {
    // 나누던 대화는 답을 기다리는 중에도 돌아갈 수 있다.
    if (id === talkId) {
      router.push("/chat");
      return;
    }
    if (pending) {
      tellBusy(BUSY_OPEN);
      return;
    }
    const neighbor = neighborOf(id);
    if (flushSync(() => chat.openTalk(id))) {
      router.push("/chat");
      return;
    }
    showNotice(GONE);
    focusRow(neighbor);
  }

  function handleRemove({ id }: TalkSummary) {
    const neighbor = neighborOf(id);
    const undo = flushSync(() => chat.removeTalk(id));
    if (!undo) {
      tellBusy(BUSY_REMOVE);
      return;
    }
    focusRow(neighbor);
    if (undo === "gone") {
      showNotice(GONE);
      return;
    }
    showNotice("대화를 지웠어요", {
      label: "되돌리기",
      onAction: () => {
        flushSync(undo);
        // 다른 화면으로 옮겼으면 돌아갈 줄이 없다.
        document.getElementById(talkRowId(id))?.focus();
      },
    });
  }

  function handleAskClear() {
    if (pending) tellBusy(BUSY_REMOVE);
    else setIsClearing(true);
  }

  function handleClear() {
    if (chat.removeAllTalks()) showNotice("대화를 모두 지웠어요");
    else tellBusy(BUSY_REMOVE);
  }

  const now = Date.now();

  return (
    <main className="flex h-full flex-col">
      <header className="flex min-h-[60px] flex-none items-center gap-2 border-b border-border py-2 pr-3 pl-5">
        <h1 className="min-w-0 flex-1 text-lg font-semibold">대화</h1>
        <Button
          variant="outline"
          className="rounded-lg"
          onClick={handleNewTalk}
        >
          새 대화
        </Button>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto pb-(--bottom-inset)">
        {!hydrated && <TalkListSkeleton />}
        {hydrated && talks.length === 0 && (
          <div className="flex flex-col items-center px-6 py-16 text-center">
            <DamiFace mood="neutral" className="w-20 rounded-full" />
            <p className="mt-4 text-[17px] leading-6 font-semibold">
              아직 나눈 대화가 없어요
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              담이에게 물어보면 여기에 남아요.
            </p>
            <Button asChild className="mt-5 rounded-lg px-5">
              <Link ref={askRef} href="/chat">
                담이에게 물어보기
              </Link>
            </Button>
          </div>
        )}
        {hydrated && talks.length > 0 && (
          <>
            {groupTalks(talks, now).map((group) => (
              <section
                key={group.title}
                aria-label={group.title}
                className="px-3 pt-4"
              >
                <h2 className="px-4 pb-1 text-[13px] leading-[18px] font-medium text-muted-foreground">
                  {group.title}
                </h2>
                <ul className="flex flex-col gap-1">
                  {group.talks.map((talk) => (
                    <TalkRow
                      key={talk.id}
                      talk={talk}
                      now={now}
                      isCurrent={talk.id === talkId}
                      isPreviewed={talk.id === previewed?.id}
                      isBlocked={pending && talk.id !== talkId}
                      onPreview={() => setPreviewId(talk.id)}
                      onOpen={() => handleOpen(talk.id)}
                      onRemove={() => handleRemove(talk)}
                    />
                  ))}
                </ul>
              </section>
            ))}
            <div className="flex flex-wrap items-center justify-between gap-x-3 py-4 pr-3 pl-7">
              <p className="text-[13px] leading-[18px] text-muted-foreground">
                {`이 브라우저에만 저장돼요. 최근 ${MAX_TALKS}개까지 남아요.`}
              </p>
              <Button
                ref={clearRef}
                variant="ghost"
                className="-ml-3 rounded-lg text-[13px] text-muted-foreground"
                onClick={handleAskClear}
              >
                모두 지우기
              </Button>
            </div>
          </>
        )}
      </div>

      <AlertDialog open={isClearing} onOpenChange={setIsClearing}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            (clearRef.current ?? askRef.current)?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>지난 대화를 모두 지울까요?</AlertDialogTitle>
            <AlertDialogDescription>
              지운 대화는 되돌릴 수 없어요. 바구니에 담은 곳은 그대로 있어요.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-lg">취소</AlertDialogCancel>
            <AlertDialogAction className="rounded-lg" onClick={handleClear}>
              모두 지우기
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}
