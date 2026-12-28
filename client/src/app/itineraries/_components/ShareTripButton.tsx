"use client";

import { Share03Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useRef, useState } from "react";

import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { isAbandoned, useShareItinerary } from "@/hooks/useItineraries";
import { parseApiError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { showNotice } from "@/stores/noticeStore";
import { LinkField } from "./LinkField";

interface ShareTripButtonProps {
  itineraryId: string;
  title: string;
  // icon: 카드 안의 그림 버튼. bar: 화면 아래 줄의 넓은 버튼.
  variant: "icon" | "bar";
  isDisabled?: boolean;
}

/** 공유 창이나 복사로 보낸다. 둘 다 막히면 false. 화면을 떠났으면 거기서 그만둔다. */
async function sendLink(
  title: string,
  url: string,
  isShown: () => boolean,
): Promise<boolean> {
  const isTouch = window.matchMedia("(pointer: coarse)").matches;
  if (isTouch && typeof navigator.share === "function") {
    try {
      await navigator.share({ title, url });
      return true;
    } catch (err) {
      // 공유 창을 닫은 것은 실패가 아니다. 그 밖의 실패는 복사로 넘어간다.
      if ((err as { name?: string } | null)?.name === "AbortError") return true;
      if (!isShown()) return true;
    }
  }
  try {
    await navigator.clipboard.writeText(url);
    if (isShown()) showNotice("공유 링크를 복사했어요");
    return true;
  } catch {
    return false;
  }
}

/** 저장한 일정의 공유 링크를 만들어 바로 보내거나 복사한다. */
export function ShareTripButton({
  itineraryId,
  title,
  variant,
  isDisabled = false,
}: ShareTripButtonProps) {
  const share = useShareItinerary();
  const [isMaking, setIsMaking] = useState(false);
  const [url, setUrl] = useState("");
  const [isBlocked, setIsBlocked] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const isShownRef = useRef(false);

  useEffect(() => {
    isShownRef.current = true;
    return () => {
      isShownRef.current = false;
    };
  }, []);

  async function handleShare() {
    if (isMaking) return;
    setIsMaking(true);
    try {
      const link = await share(itineraryId);
      // 다른 화면으로 떠난 뒤에 공유 창이 뜨거나 복사한 것을 덮지 않게 한다.
      if (!isShownRef.current) return;
      const isSent = await sendLink(title, link, () => isShownRef.current);
      setUrl(link);
      setIsBlocked(!isSent);
    } catch (err) {
      if (isShownRef.current && !isAbandoned(err)) {
        showNotice(parseApiError(err).message);
      }
    }
    setIsMaking(false);
  }

  const buttonProps = {
    ref: buttonRef,
    type: "button" as const,
    disabled: isDisabled,
    // 만드는 동안 disabled로 끄면 누른 버튼에서 초점이 사라진다.
    "aria-disabled": isMaking,
    onClick: () => void handleShare(),
  };

  return (
    <>
      {variant === "icon" ? (
        <button
          {...buttonProps}
          aria-label={`${title} 공유하기`}
          className={cn(
            SMALL_BUTTON_CLASS,
            "w-8 px-0 disabled:opacity-50 aria-disabled:opacity-50",
          )}
        >
          <HugeiconsIcon icon={Share03Icon} size={16} strokeWidth={2} />
        </button>
      ) : (
        <Button
          {...buttonProps}
          variant="outline"
          className="flex-1 aria-disabled:opacity-50"
        >
          <HugeiconsIcon icon={Share03Icon} size={16} strokeWidth={2} />
          {isMaking ? "만드는 중" : "공유"}
        </Button>
      )}
      <AlertDialog open={isBlocked} onOpenChange={setIsBlocked}>
        <AlertDialogContent
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            buttonRef.current?.focus();
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>공유 링크를 만들었어요</AlertDialogTitle>
            <AlertDialogDescription>
              브라우저가 복사를 막았어요. 아래 주소를 복사해 보내 주세요.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <LinkField url={url} label="공유 링크" copyLabel="복사" />
          <AlertDialogFooter>
            <AlertDialogCancel>닫기</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
