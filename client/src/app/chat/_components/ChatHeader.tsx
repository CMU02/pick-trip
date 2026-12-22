import { DAMI_MOODS, DamiFace, type DamiMood } from "@/components/DamiFace";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { tripRegionOf } from "@/lib/dami/snapshot";
import { tripTitle } from "@/lib/dami/surfaceRules";
import { cn } from "@/lib/utils";
import type { DamiMessage, DamiSnapshot } from "@/types/dami";

import styles from "./chat.module.css";

interface ChatHeaderProps {
  messages: DamiMessage[];
  snapshot: DamiSnapshot;
  isThinking: boolean;
  isOpen: boolean;
  onToggleOpen: () => void;
  onReset?: () => void;
}

// 가장 최근에 담이가 지은 표정. 웹에는 슬픈 얼굴 그림이 없어 고민하는 얼굴로 대신한다.
function moodOf(messages: DamiMessage[]): DamiMood {
  const last = messages.findLast((m) => m.role !== "user");
  if (!last) return "happy";
  const mood = last.role === "dami" ? last.reply.mood : last.mood;
  return mood === "sad" ? "thinking" : mood;
}

export function ChatHeader({
  messages,
  snapshot,
  isThinking,
  isOpen,
  onToggleOpen,
  onReset,
}: ChatHeaderProps) {
  const { title, detail } = tripTitle(snapshot.trip, tripRegionOf(snapshot));

  return (
    <header
      className={cn(
        "flex flex-none items-center gap-3 py-2.5 pr-2 pl-5",
        isOpen && "border-b border-border",
      )}
    >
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
      {onReset && (
        <Button variant="ghost" className="rounded-lg" onClick={onReset}>
          새 대화
        </Button>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="rounded-lg aria-expanded:bg-transparent aria-expanded:hover:bg-muted"
        aria-label={isOpen ? "대화 접기" : "대화 펼치기"}
        aria-expanded={isOpen}
        onClick={onToggleOpen}
      >
        <Icon name={isOpen ? "chevron-down" : "chevron-up"} size={20} />
      </Button>
    </header>
  );
}
