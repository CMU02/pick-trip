"use client";

import Link from "next/link";
import { type CSSProperties, useEffect, useRef, useState } from "react";

import { DamiFace } from "@/components/DamiFace";
import { Button } from "@/components/ui/button";
import type { useDamiChat } from "@/hooks/useDamiChat";
import {
  activeReply,
  latestChange,
  numberedPlaces,
  retryableMessageId,
} from "@/lib/dami/chat";
import {
  companionAction,
  dateAction,
  replyLayout,
} from "@/lib/dami/surfaceRules";
import { dateToKey } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { Content } from "@/types/content";
import type {
  DamiLocalMessage,
  DamiMessage,
  DamiReplyMessage,
} from "@/types/dami";
import { REGION_LABELS, REGIONS } from "@/types/region";

import { loginHref } from "../_lib/plan";
import { ChangeCard } from "./ChangeCard";
import styles from "./chat.module.css";
import { DamiSurfaceView } from "./parts/DamiSurfaceView";
import { PlaceList } from "./parts/PlaceList";

const EXAMPLE_TAILS = [
  " 당일치기, 아이와 함께",
  " 1박 2일, 부모님과",
  "에서 비 와도 갈 만한 곳",
];

// 지역이 셋보다 적거나 많아도 맞도록 지역을 돌려 쓴다.
const EXAMPLES = EXAMPLE_TAILS.map(
  (tail, i) => `${REGION_LABELS[REGIONS[i % REGIONS.length]]}${tail}`,
);

interface MessageListProps {
  chat: ReturnType<typeof useDamiChat>;
  isGuest: boolean;
  onToggle: (content: Content) => void;
  onAddAll: (contents: Content[]) => void;
  onPlan: () => void;
  onLoginAndPlan: () => void;
}

export function MessageList({
  chat,
  isGuest,
  onToggle,
  onAddAll,
  onPlan,
  onLoginAndPlan,
}: MessageListProps) {
  const { messages, snapshot, pending } = chat;
  const logRef = useRef<HTMLDivElement>(null);
  const seenCountRef = useRef(0);
  // 다시 열었을 때 지난 답이 새로 온 것처럼 떠오르지 않게, 이미 있던 것을 기억한다.
  const [knownIds, setKnownIds] = useState<Set<string> | null>(null);
  if (chat.ready && knownIds === null) {
    setKnownIds(new Set(messages.map((m) => m.id)));
  }

  const active = activeReply(messages);
  const undoTarget = latestChange(messages);
  const retryId = retryableMessageId(messages);
  const numbered = numberedPlaces(messages);
  const numbers = new Map(
    numbered?.places.map((place, i) => [place.content.id, i + 1]),
  );
  const basketIds = new Set(snapshot.basket.map((item) => item.content.id));
  const today = dateToKey(new Date());

  // 답이 길어도 첫 문장부터 읽도록, 맨 아래가 아니라 방금 한 말이 맨 위에 오게 한다.
  useEffect(() => {
    const log = logRef.current;
    const isFirst = seenCountRef.current === 0;
    if (!log || messages.length === seenCountRef.current) return;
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
  }, [messages]);

  function renderReply(message: DamiReplyMessage) {
    const { id, reply, changes } = message;
    const layout = replyLayout(reply);
    const isActive = active?.id === id;
    const shownNumbers = numbered?.messageId === id ? numbers : NO_NUMBERS;
    return (
      <>
        <p>
          <span className="sr-only">담이: </span>
          {reply.text}
        </p>
        {layout.fixedPlaces.length > 0 && (
          <PlaceList
            places={layout.fixedPlaces}
            numbers={shownNumbers}
            basketIds={basketIds}
            disabled={pending}
            showPlanButton={layout.showFixedPlanButton}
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
            animate={knownIds !== null && !knownIds.has(id)}
            snapshot={isActive ? snapshot : (message.frozen ?? snapshot)}
            numbers={shownNumbers}
            showPlanButton={layout.showBlockPlanButton}
            today={today}
            onDate={(tripDate) => chat.applyAction(id, dateAction(tripDate))}
            onCompanion={(companion) =>
              chat.applyAction(id, companionAction(companion))
            }
            onToggle={onToggle}
            onAddAll={onAddAll}
            onAsk={chat.send}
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
            onPick={chat.send}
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
            styles.message,
            "max-w-[80%] self-end rounded-[10px] bg-muted px-3 py-2 whitespace-pre-line [overflow-wrap:anywhere]",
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
        className={cn(styles.message, "flex flex-col gap-3")}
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
      aria-busy={chat.awaitingReply}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: 키보드로도 대화를 스크롤할 수 있어야 한다
      tabIndex={0}
      className="relative flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto overscroll-contain p-5 text-[15px] leading-6 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      {messages.length === 0 && !chat.isRestoring ? (
        <div className="my-auto flex flex-col gap-5">
          <DamiFace mood="cheer" className="w-24 rounded-full" />
          <p className="text-2xl leading-[34px] font-extrabold tracking-[-0.025em]">
            어디로, 며칠,
            <br />
            누구와 가세요?
          </p>
          <Suggestions
            label="이렇게 말해 보세요"
            items={EXAMPLES}
            isDisabled={!chat.ready}
            onPick={chat.send}
          />
        </div>
      ) : (
        messages.map(renderMessage)
      )}
      {chat.awaitingReply && <Thinking />}
    </div>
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
