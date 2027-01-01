"use client";

import Link from "next/link";
import {
  type CSSProperties,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { AiReportButton } from "@/components/AiReportButton";
import { Button } from "@/components/ui/button";
import type { useDamiChat } from "@/hooks/useDamiChat";
import { questionBefore, replyAiText } from "@/lib/aiReportText";
import {
  activeReply,
  latestChange,
  type numberedPlaces,
  retryableMessageId,
} from "@/lib/dami/chat";
import { type ConditionChange, pickedDateText } from "@/lib/dami/conditionEdit";
import { conditionChips } from "@/lib/dami/conditions";
import { loginHref } from "@/lib/dami/plan";
import {
  companionAction,
  dateAction,
  replyLayout,
} from "@/lib/dami/surfaceRules";
import { dateToKey } from "@/lib/date";
import { cn } from "@/lib/utils";
import { requestAiConsent } from "@/stores/aiConsentStore";
import { useMapStageStore } from "@/stores/mapStageStore";
import type { BasketItem } from "@/types/basket";
import type { Content } from "@/types/content";
import type {
  DamiAction,
  DamiLocalMessage,
  DamiMessage,
  DamiReplyMessage,
} from "@/types/dami";
import { COMPANION_CONDITION_LABELS } from "@/types/travel-condition";

import { ChangeCard } from "./ChangeCard";
import { ConditionChips } from "./ConditionChips";
import styles from "./chat.module.css";
import { DamiSurfaceView } from "./parts/DamiSurfaceView";
import { PlaceList } from "./parts/PlaceList";

const idsOf = (basket: BasketItem[]) =>
  new Set(basket.map((item) => item.content.id));

interface MessageListProps {
  chat: ReturnType<typeof useDamiChat>;
  isGuest: boolean;
  // 지도에 번호 핀으로 올린 추천. 카드에도 같은 번호를 붙인다.
  numbered: ReturnType<typeof numberedPlaces>;
  // 대화가 열려 있는지. 접어도 지우지 않는다.
  isShown: boolean;
  isThinking: boolean;
  // 지금 보이는 범위로 다시 물을 수 있는지.
  isMapAvailable: boolean;
  onSend: (text: string) => void;
  onCondition: (change: ConditionChange) => void;
  onToggle: (content: Content) => void;
  onAddAll: (contents: Content[]) => void;
  onPlan: () => void;
  onLoginAndPlan: () => void;
}

export function MessageList({
  chat,
  isGuest,
  numbered,
  isShown,
  isThinking,
  isMapAvailable,
  onSend,
  onCondition,
  onToggle,
  onAddAll,
  onPlan,
  onLoginAndPlan,
}: MessageListProps) {
  const { messages, snapshot, pending, isReopened } = chat;
  const selectedId = useMapStageStore((s) => s.selectedId);
  const logRef = useRef<HTMLDivElement>(null);
  const seenCountRef = useRef(0);
  const scrollTopRef = useRef(0);
  // 다시 열거나 접었다 폈을 때 지난 말이 새로 온 것처럼 떠오르지 않게, 이미 있던
  // 것을 기억한다.
  const [knownIds, setKnownIds] = useState<Set<string> | null>(null);
  const isNew = (id: string) => knownIds !== null && !knownIds.has(id);
  const hasMissed = !isShown && messages.some((m) => isNew(m.id));
  if (chat.ready && (knownIds === null || hasMissed)) {
    setKnownIds(new Set(messages.map((m) => m.id)));
  }

  const active = activeReply(messages);
  const undoTarget = isReopened ? null : latestChange(messages);
  const retryId = retryableMessageId(messages);
  const numbers = new Map(
    numbered?.places.map((place, i) => [place.content.id, i + 1]),
  );
  const basketIds = idsOf(snapshot.basket);
  // 다시 연 대화의 날짜와 동행은 지금 여행이 아니라 그때의 것이다.
  const shownSnapshot = chat.frozenSnapshot ?? snapshot;
  const today = dateToKey(new Date());

  // 숨긴 동안 스크롤 위치를 잃는 브라우저가 있다.
  useLayoutEffect(() => {
    if (isShown && logRef.current) {
      logRef.current.scrollTop = scrollTopRef.current;
    }
  }, [isShown]);

  // 답이 길어도 첫 문장부터 읽도록, 맨 아래가 아니라 방금 한 말이 맨 위에 오게 한다.
  useEffect(() => {
    const log = logRef.current;
    const isFirst = seenCountRef.current === 0;
    if (!log || !isShown || messages.length === seenCountRef.current) return;
    seenCountRef.current = messages.length;
    if (isFirst && messages.length > 1) {
      log.scrollTop = log.scrollHeight;
      return;
    }
    const isLocal = messages.at(-1)?.role === "local";
    const said = log.querySelectorAll<HTMLElement>("[data-user]");
    const target = isLocal ? undefined : said[said.length - 1];
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    log.scrollTo?.({
      top: target ? target.offsetTop - 20 : log.scrollHeight,
      behavior: reduced ? "auto" : "smooth",
    });
  }, [messages, isShown]);

  // 지도에서 고른 핀의 카드를 보이는 곳으로 옮긴다.
  useEffect(() => {
    if (selectedId === null || !isShown) return;
    const cards =
      logRef.current?.querySelectorAll<HTMLElement>("[data-pin-card]") ?? [];
    [...cards]
      .find((card) => card.dataset.pinCard === selectedId)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [selectedId, isShown]);

  // 달력이나 동행을 누르면 고른 값을 말로도 보내 담이가 다음 단계로 이어 가게 한다.
  // 여행을 바꾸기 전에 동의부터 묻는다. 거절하면 고른 값도 남지 않는다.
  function handlePick(id: string, action: DamiAction, text: string) {
    requestAiConsent("talk", async () => {
      if (await chat.applyAction(id, action)) onSend(text);
    });
  }

  function renderReply(message: DamiReplyMessage) {
    const { id, reply, changes } = message;
    const layout = replyLayout(reply);
    const isActive = active?.id === id;
    const shownNumbers = numbered?.messageId === id ? numbers : NO_NUMBERS;
    const partSnapshot = isActive
      ? shownSnapshot
      : (message.frozen ?? shownSnapshot);
    const chips =
      isActive && !isReopened
        ? conditionChips(reply, snapshot.trip, chat.tripRegion)
        : [];
    return (
      <>
        <div className="flex items-start gap-1">
          <p className="min-w-0 flex-1">
            <span className="sr-only">담이: </span>
            {reply.text}
          </p>
          <ReplyReportButton message={message} chat={chat} />
        </div>
        <ConditionChips
          chips={chips}
          state={{
            trip: snapshot.trip,
            region: chat.tripRegion,
            hasBasketItems: snapshot.basket.length > 0,
            isMapAvailable,
          }}
          hasPlaces={numbered !== null}
          today={today}
          isDisabled={pending}
          onApply={onCondition}
        />
        {layout.fixedPlaces.length > 0 && (
          <PlaceList
            places={layout.fixedPlaces}
            numbers={shownNumbers}
            basketIds={basketIds}
            disabled={pending}
            showPlanButton={layout.showFixedPlanButton && !isReopened}
            onToggle={onToggle}
            onAddAll={onAddAll}
            onPlan={onPlan}
          />
        )}
        {reply.surface && (
          <DamiSurfaceView
            surface={reply.surface}
            active={isActive}
            pending={pending}
            isReopened={isReopened}
            animate={isNew(id)}
            snapshot={partSnapshot}
            // 지난 답은 그때 담겨 있던 모습 그대로 둔다. 다시 연 대화에서는 담을 수
            // 있으므로 지금 바구니를 따른다.
            basketIds={
              isActive || isReopened ? basketIds : idsOf(partSnapshot.basket)
            }
            numbers={shownNumbers}
            showPlanButton={layout.showBlockPlanButton}
            today={today}
            onDate={(tripDate) =>
              handlePick(id, dateAction(tripDate), pickedDateText(tripDate))
            }
            onCompanion={(companion) =>
              handlePick(
                id,
                companionAction(companion),
                COMPANION_CONDITION_LABELS[companion],
              )
            }
            onToggle={onToggle}
            onAddAll={onAddAll}
            onAsk={onSend}
            onPlan={onPlan}
          />
        )}
        {changes.map((change, i) => (
          <ChangeCard
            // biome-ignore lint/suspicious/noArrayIndexKey: 변경은 뒤에 덧붙기만 한다
            key={i}
            change={change}
            isLatest={undoTarget?.messageId === id && undoTarget.index === i}
            isDisabled={pending}
            onUndo={() => chat.undo(id)}
          />
        ))}
        {isActive && layout.showSuggestions && reply.suggestions.length > 0 && (
          <Suggestions
            label="이렇게 말해 보세요"
            items={reply.suggestions}
            isDisabled={pending}
            onPick={onSend}
          />
        )}
      </>
    );
  }

  function renderLocal(message: DamiLocalMessage) {
    const isLast = messages.at(-1)?.id === message.id;
    const actions = message.actions.flatMap((action) => {
      if (action.kind === "explore") {
        return (
          <Button
            key="explore"
            variant="outline"
            className="rounded-lg bg-white"
            asChild
          >
            <Link href="/explore">직접 둘러보기</Link>
          </Button>
        );
      }
      if (action.kind === "retry") {
        if (retryId !== message.id) return [];
        return (
          <Button
            key="retry"
            className="rounded-lg"
            disabled={pending || !chat.ready}
            onClick={() => chat.retry(message.id)}
          >
            다시 보내기
          </Button>
        );
      }
      if (!isLast) return [];
      const isPlan = action.next.startsWith("/itinerary");
      if (isPlan && isReopened) return [];
      if (isPlan) {
        // 다른 화면에서 로그인하고 돌아왔으면 로그인하라고 하지 않는다.
        return (
          <Button
            key="plan"
            className="rounded-lg"
            disabled={pending}
            onClick={isGuest ? onLoginAndPlan : onPlan}
          >
            {isGuest ? "로그인하고 계속하기" : "이 일정으로 만들기"}
          </Button>
        );
      }
      return isGuest ? (
        <Button key="login" className="rounded-lg" asChild>
          <Link href={loginHref(action.next)}>로그인하고 계속하기</Link>
        </Button>
      ) : (
        []
      );
    });
    return (
      <>
        <p className="whitespace-pre-line">
          <span className="sr-only">담이: </span>
          {message.text}
        </p>
        {actions.length > 0 && (
          <div className="flex flex-wrap gap-2">{actions}</div>
        )}
      </>
    );
  }

  function renderMessage(message: DamiMessage) {
    if (message.role === "user") {
      return (
        <p
          key={message.id}
          data-user=""
          className={cn(
            isNew(message.id) && styles.message,
            "max-w-[80%] self-end rounded-[10px] bg-primary px-3 py-2 text-primary-foreground whitespace-pre-line [overflow-wrap:anywhere]",
          )}
        >
          <span className="sr-only">나: </span>
          {message.text}
        </p>
      );
    }
    return (
      <div
        key={message.id}
        className={cn(
          isNew(message.id) && styles.message,
          "flex flex-col gap-3",
        )}
      >
        {message.role === "dami" ? renderReply(message) : renderLocal(message)}
      </div>
    );
  }

  return (
    <div
      ref={logRef}
      role="log"
      aria-label="담이와 나눈 대화"
      aria-busy={isThinking}
      hidden={!isShown}
      onScroll={(event) => {
        if (isShown) scrollTopRef.current = event.currentTarget.scrollTop;
      }}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: 키보드로도 대화를 스크롤할 수 있어야 한다
      tabIndex={0}
      className="relative flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-5 text-[15px] leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      {messages.map(renderMessage)}
      {isThinking && <Thinking />}
    </div>
  );
}

interface ReplyReportButtonProps {
  message: DamiReplyMessage;
  chat: MessageListProps["chat"];
}

function ReplyReportButton({ message, chat }: ReplyReportButtonProps) {
  const { messages, talkId, markReported } = chat;
  const content = replyAiText(message.reply);
  if (!content || talkId === null) return null;
  return (
    <AiReportButton
      target="DAMI_REPLY"
      content={content}
      question={questionBefore(messages, message.id)}
      isReported={message.reported === true}
      onReported={() => markReported(talkId, message.id)}
      // 누르는 영역은 넓게 두되 첫 줄과 나란히 놓는다.
      className="-my-2.5 -mr-3"
    />
  );
}

const NO_NUMBERS = new Map<string, number>();

interface SuggestionsProps {
  label: string;
  items: string[];
  isDisabled: boolean;
  onPick: (text: string) => void;
}

function Suggestions({ label, items, isDisabled, onPick }: SuggestionsProps) {
  return (
    <fieldset className="flex flex-wrap gap-2">
      <legend className="mb-2 text-[13px] text-muted-foreground">
        {label}
      </legend>
      {items.map((item) => (
        <Button
          key={item}
          variant="outline"
          className="h-auto min-h-11 rounded-lg bg-white py-2 text-left whitespace-normal"
          disabled={isDisabled}
          onClick={() => onPick(item)}
        >
          {item}
        </Button>
      ))}
    </fieldset>
  );
}

function Thinking() {
  return (
    <p className="flex items-center gap-2.5 text-muted-foreground">
      갈 만한 곳을 살펴보고 있어요
      <span aria-hidden="true" className="flex gap-1">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            style={{ "--i": i } as CSSProperties}
            className={cn(styles.dot, "size-1.5 rounded-full bg-primary")}
          />
        ))}
      </span>
    </p>
  );
}
