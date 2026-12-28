"use client";

import { PencilEdit02Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { SaveError } from "@/app/itinerary/_components/SaveError";
import { TITLE_MAX } from "@/app/itinerary/_lib/itinerarySummary";
import { FOCUS_CLASS, SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { isAbandoned, useModifyItinerary } from "@/hooks/useItineraries";
import { type ParsedApiError, parseApiError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { showNotice } from "@/stores/noticeStore";

interface TripTitleProps {
  itineraryId: string;
  title: string;
  description: string;
  canRename: boolean;
}

/** 저장한 일정의 이름. 연필을 누르면 그 자리에서 고친다. */
export function TripTitle({
  itineraryId,
  title,
  description,
  canRename,
}: TripTitleProps) {
  const [isNaming, setIsNaming] = useState(false);
  const pencilRef = useRef<HTMLButtonElement>(null);

  function close() {
    flushSync(() => setIsNaming(false));
    // 저장을 기다리다 다른 곳으로 옮긴 초점은 그대로 둔다.
    if (document.activeElement === document.body) {
      pencilRef.current?.focus({ preventScroll: true });
    }
  }

  return (
    <div>
      <div className="flex items-start gap-2">
        <h1
          className={cn(
            "min-w-0 flex-1 text-[26px] leading-8 font-semibold tracking-[-0.025em] wrap-anywhere md:text-[30px] md:leading-9",
            isNaming && "sr-only",
          )}
        >
          {title}
        </h1>
        {canRename && !isNaming && (
          <button
            ref={pencilRef}
            type="button"
            aria-label="일정 이름 바꾸기"
            onClick={() => setIsNaming(true)}
            className={cn(
              SMALL_BUTTON_CLASS,
              "w-8 border-transparent px-0 shadow-none",
            )}
          >
            <HugeiconsIcon icon={PencilEdit02Icon} size={18} strokeWidth={2} />
          </button>
        )}
      </div>
      {isNaming && (
        <NameForm itineraryId={itineraryId} title={title} onClose={close} />
      )}
      <p className="mt-1.5 text-[15px] leading-6 text-muted-foreground">
        {description}
      </p>
    </div>
  );
}

interface NameFormProps {
  itineraryId: string;
  title: string;
  onClose: () => void;
}

function NameForm({ itineraryId, title, onClose }: NameFormProps) {
  const { rename } = useModifyItinerary();
  const [name, setName] = useState(title);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<ParsedApiError | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const isShownRef = useRef(false);

  useEffect(() => {
    isShownRef.current = true;
    inputRef.current?.focus();
    return () => {
      isShownRef.current = false;
    };
  }, []);

  const trimmed = name.trim();
  const isSame = trimmed === title;
  // 앱이나 서버가 지은 이름은 더 길 수 있다. 고칠 때만 줄이게 한다.
  const isTooLong = !isSame && trimmed.length > TITLE_MAX;
  const canSave = trimmed !== "" && !isTooLong && !isSaving;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    if (isSame) {
      onClose();
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await rename(itineraryId, trimmed);
    } catch (err) {
      if (isAbandoned(err)) {
        setIsSaving(false);
        return;
      }
      if (!isShownRef.current) {
        showNotice("일정 이름을 바꾸지 못했어요");
        return;
      }
      flushSync(() => {
        setIsSaving(false);
        setError(parseApiError(err));
      });
      // 누른 버튼은 보내는 동안 꺼져 초점을 잃었다.
      if (document.activeElement === document.body) inputRef.current?.focus();
      return;
    }
    showNotice("일정 이름을 바꿨어요");
    if (isShownRef.current) onClose();
  }

  return (
    <form
      // 길이는 아래에서 직접 알린다. 브라우저의 말풍선은 띄우지 않는다.
      noValidate
      onSubmit={(event) => void handleSubmit(event)}
      onKeyDown={({ key, nativeEvent }) => {
        // 한글을 조합하다 누른 Esc는 조합만 그만둔다.
        if (key === "Escape" && !nativeEvent.isComposing && !isSaving) {
          onClose();
        }
      }}
      className="flex flex-col gap-2"
    >
      <div className="flex gap-2">
        <input
          ref={inputRef}
          aria-label="일정 이름"
          value={name}
          maxLength={TITLE_MAX}
          readOnly={isSaving}
          onChange={(event) => setName(event.target.value)}
          className={cn(
            "h-11 min-w-0 flex-1 rounded-md border border-input bg-background px-3 text-base shadow-xs read-only:opacity-50 md:text-sm",
            FOCUS_CLASS,
          )}
        />
        <Button
          type="button"
          variant="outline"
          disabled={isSaving}
          onClick={onClose}
        >
          취소
        </Button>
        <Button type="submit" disabled={!canSave}>
          {isSaving ? "저장 중..." : "저장"}
        </Button>
      </div>
      {isTooLong && (
        <p role="status" className="text-sm text-muted-foreground">
          {TITLE_MAX}자까지 쓸 수 있어요
        </p>
      )}
      {error && <SaveError error={error} />}
    </form>
  );
}
