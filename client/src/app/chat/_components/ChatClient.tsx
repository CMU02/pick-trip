"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useAuth } from "@/hooks/useAuth";
import { useDamiChat } from "@/hooks/useDamiChat";
import { missingSentence } from "@/lib/dami/chat";
import { missingForPlan, tripRegionOf } from "@/lib/dami/snapshot";
import { savePendingGenerateOptions } from "@/lib/pendingGenerate";
import { cn } from "@/lib/utils";
import type { Content } from "@/types/content";

import { loginHref, planHref, planOptions } from "../_lib/plan";
import { ChatHeader } from "./ChatHeader";
import { ChatMap } from "./ChatMap";
import { Composer } from "./Composer";
import styles from "./chat.module.css";
import { MessageList } from "./MessageList";
import { RegionDialog } from "./RegionDialog";

const NOTICE_MS = 2400;

export function ChatClient() {
  const router = useRouter();
  const chat = useDamiChat();
  const { status } = useAuth();
  const [isOpen, setIsOpen] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const isEmpty = chat.messages.length === 0 && !chat.isRestoring;

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  async function handleToggle(content: Content) {
    setNotice(await chat.toggleBasket(content));
  }

  async function handleAddAll(contents: Content[]) {
    setNotice(await chat.addAll(contents));
  }

  // 모자란 조건은 담이가 묻고, 다 갖춰졌으면 일정 화면에서 바로 만든다. 로그인 안내를
  // 보고 누를 때도 그사이 바뀐 조건을 처음부터 다시 본다.
  async function handlePlan(isLoginAccepted = false) {
    const { snapshot } = chat;
    const missing = missingForPlan(snapshot);
    const region = tripRegionOf(snapshot);
    const href = planHref(snapshot);
    if (missing.length > 0 || !region || !href) {
      chat.say({
        text: missingSentence(missing),
        mood: "thinking",
        actions: [],
      });
      return;
    }
    if (!(await chat.prepareRegion(region))) return;
    savePendingGenerateOptions(planOptions(snapshot));
    if (status === "authenticated") {
      router.push(href);
      return;
    }
    if (isLoginAccepted) {
      router.push(loginHref(href));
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
      data-open={isOpen}
      data-empty={isEmpty}
      className={cn(styles.theme, styles.root)}
    >
      <h1 className="sr-only">담이와 일정 짜기</h1>
      <section aria-label="담이와 대화" className={styles.panel}>
        <ChatHeader
          messages={chat.messages}
          snapshot={chat.snapshot}
          isThinking={chat.awaitingReply}
          isOpen={isOpen}
          onToggleOpen={() => setIsOpen(!isOpen)}
          onReset={chat.messages.length > 0 ? chat.reset : undefined}
        />
        {/* 접어도 쓰던 문장과 스크롤 위치가 남도록 지우지 않고 숨긴다. */}
        <div
          className={cn(
            "relative flex min-h-0 flex-1 flex-col",
            !isOpen && "hidden",
          )}
        >
          <MessageList
            chat={chat}
            isGuest={status !== "authenticated"}
            onToggle={handleToggle}
            onAddAll={handleAddAll}
            onPlan={() => handlePlan()}
            onLoginAndPlan={() => handlePlan(true)}
          />
          <p
            role="status"
            className={cn(
              "pointer-events-none absolute inset-x-4 bottom-20 mx-auto w-fit rounded-full px-4 py-2 text-[13px] font-medium",
              notice && "bg-foreground text-white",
            )}
          >
            {notice}
          </p>
          <Composer
            isDisabled={!chat.ready || chat.pending}
            onSend={chat.send}
          />
        </div>
      </section>
      <ChatMap
        messages={chat.messages}
        basket={chat.snapshot.basket}
        className={styles.map}
        onSelect={(id) => router.push(`/contents/${id}`)}
      />
      <RegionDialog
        request={chat.regionConfirm}
        onAnswer={chat.answerRegionConfirm}
      />
    </main>
  );
}
