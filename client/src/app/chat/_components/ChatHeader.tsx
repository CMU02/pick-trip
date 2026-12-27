import { Clock04Icon, PencilEdit02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Link from "next/link";
import type { Ref } from "react";

import { DAMI_MOODS, DamiFace, type DamiMood } from "@/components/DamiFace";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { tripRegionOf } from "@/lib/dami/snapshot";
import { tripTitle } from "@/lib/dami/surfaceRules";
import { cn } from "@/lib/utils";
import type { DamiMessage, DamiSnapshot } from "@/types/dami";

import styles from "./chat.module.css";

interface ChatHeaderProps {
  foldRef?: Ref<HTMLButtonElement>;
  messages: DamiMessage[];
  snapshot: DamiSnapshot;
  isThinking: boolean;
  onNewTalk?: () => void;
  onFold: () => void;
}

// 가장 최근에 담이가 지은 표정. 웹에는 슬픈 얼굴 그림이 없어 고민하는 얼굴로 대신한다.
export function moodOf(messages: DamiMessage[]): DamiMood {
  const last = messages.findLast((m) => m.role !== "user");
  if (!last) return "happy";
  const mood = last.role === "dami" ? last.reply.mood : last.mood;
  return mood === "sad" ? "thinking" : mood;
}

export function ChatHeader({
  foldRef,
  messages,
  snapshot,
  isThinking,
  onNewTalk,
  onFold,
}: ChatHeaderProps) {
  const { title, detail } = tripTitle(snapshot.trip, tripRegionOf(snapshot));

  return (
    <header className="flex flex-none items-center gap-3 border-border border-b py-2 pr-2 pl-5">
      <DamiFace
        mood={isThinking ? "thinking" : moodOf(messages)}
        moods={DAMI_MOODS}
        className={cn(
          "w-9 flex-none rounded-full",
          styles.face,
          isThinking && styles.thinking,
        )}
      />
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-[15px] leading-5 font-semibold">
          {title}
        </h2>
        <p className="truncate text-[13px] leading-[18px] text-muted-foreground">
          {detail ?? "담이와 일정 짜기"}
        </p>
      </div>
      <div className="flex flex-none">
        {onNewTalk && (
          <Button
            variant="ghost"
            size="icon"
            className="rounded-lg"
            aria-label="새 대화"
            title="새 대화"
            onClick={onNewTalk}
          >
            <HugeiconsIcon icon={PencilEdit02Icon} size={18} strokeWidth={2} />
          </Button>
        )}
        <Button variant="ghost" size="icon" className="rounded-lg" asChild>
          <Link href="/chat/history" aria-label="지난 대화" title="지난 대화">
            <HugeiconsIcon icon={Clock04Icon} size={18} strokeWidth={2} />
          </Link>
        </Button>
        <Button
          ref={foldRef}
          variant="ghost"
          size="icon"
          className="rounded-lg aria-expanded:bg-transparent aria-expanded:hover:bg-muted"
          aria-label="대화 접기"
          title="대화 접기"
          aria-expanded
          onClick={onFold}
        >
          <Icon name="chevron-down" size={20} />
        </Button>
      </div>
    </header>
  );
}
