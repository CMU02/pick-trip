import { ContentImage } from "@/components/ContentImage";
import { DamiFace } from "@/components/DamiFace";
import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { talkMeta } from "@/lib/dami/talks";
import { cn } from "@/lib/utils";
import type { TalkSummary } from "@/types/talk";

export const talkRowId = (id: string) => `talk-row-${id}`;

interface TalkRowProps {
  talk: TalkSummary;
  now: number;
  isCurrent: boolean;
  // 추천한 곳을 지도에 보여 주고 있는지.
  isPreviewed: boolean;
  // 답을 기다리거나 바꾸는 중이라 열 수 없는지. 누르면 까닭을 알린다.
  isBlocked: boolean;
  onPreview: () => void;
  onOpen: () => void;
  onRemove: () => void;
}

export function TalkRow({
  talk,
  now,
  isCurrent,
  isPreviewed,
  isBlocked,
  onPreview,
  onOpen,
  onRemove,
}: TalkRowProps) {
  const { id, title, thumb } = talk;

  return (
    <li
      className={cn(
        "relative flex items-center rounded-[10px] pr-1 transition-colors motion-reduce:transition-none",
        isPreviewed && "bg-accent",
        isCurrent &&
          "before:absolute before:inset-y-3 before:left-0 before:w-[3px] before:rounded-full before:bg-primary",
      )}
      onMouseEnter={onPreview}
      onFocus={onPreview}
    >
      <button
        type="button"
        id={talkRowId(id)}
        aria-current={isCurrent || undefined}
        // 흐리게만 한다. 정말 끄면 포커스를 잃고 까닭도 알릴 수 없다.
        aria-disabled={isBlocked || undefined}
        className={cn(
          FOCUS_CLASS,
          "flex min-h-[72px] min-w-0 flex-1 items-center gap-3 rounded-[10px] py-3 pl-4 text-left aria-disabled:opacity-50",
        )}
        onClick={onOpen}
      >
        <span className="relative size-12 flex-none overflow-hidden rounded-lg bg-muted">
          {thumb ? (
            <ContentImage
              src={thumb.imageUrl}
              alt=""
              category={thumb.category}
              size="sm"
              sizes="48px"
            />
          ) : (
            <DamiFace mood="happy" />
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] leading-[21px] font-semibold">
            {title}
          </span>
          <span className="mt-0.5 block text-[13px] leading-[18px] text-muted-foreground">
            {isCurrent && (
              <>
                <span className="font-medium text-primary">지금 대화</span>
                {" · "}
              </>
            )}
            {talkMeta(talk, now)}
          </span>
        </span>
      </button>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`${title} 대화 지우기`}
        className="rounded-lg text-muted-foreground"
        onClick={onRemove}
      >
        <Icon name="trash" size={18} />
      </Button>
    </li>
  );
}
