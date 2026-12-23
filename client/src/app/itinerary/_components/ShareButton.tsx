"use client";

import { Share01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useState } from "react";

import { SMALL_BUTTON_CLASS } from "@/components/surfaceStyles";
import { useAuth } from "@/hooks/useAuth";
import { parseApiError } from "@/lib/errors";
import { cn } from "@/lib/utils";
import { createShare } from "@/services/shareService";
import { LinkField } from "./LinkField";

interface ShareButtonProps {
  itineraryId: string;
  // 공유 링크가 만들어진 뒤의 링크 입력 박스 래퍼에 얹을 클래스.
  // 일정 결과 화면처럼 넓게 보여줄 곳에서만 넘긴다.
  linkBoxClassName?: string;
}

type ShareState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "created"; shareUrl: string }
  | { status: "error"; message: string };

export function ShareButton({
  itineraryId,
  linkBoxClassName,
}: ShareButtonProps) {
  const { runAuthed } = useAuth();
  const [state, setState] = useState<ShareState>({ status: "idle" });

  async function handleShare() {
    setState({ status: "loading" });
    try {
      const { token } = await runAuthed((accessToken) =>
        createShare(itineraryId, accessToken),
      );
      // 응답의 shareUrl은 백엔드 설정(app.share.link-base-url)이 만들어 API
      // 도메인을 가리키기도 한다. 공유 화면은 프론트 라우트라 토큰으로 직접
      // 조립해야 어느 환경에서든 열리는 링크가 나온다.
      setState({
        status: "created",
        shareUrl: `${window.location.origin}/share/${token}`,
      });
    } catch (err) {
      setState({ status: "error", message: parseApiError(err).message });
    }
  }

  if (state.status === "created") {
    return (
      <LinkField
        url={state.shareUrl}
        label="공유 링크"
        copyLabel="복사"
        className={linkBoxClassName}
      />
    );
  }

  if (state.status === "error") {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
        <button
          type="button"
          onClick={handleShare}
          className={SMALL_BUTTON_CLASS}
        >
          다시 시도
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      disabled={state.status === "loading"}
      onClick={handleShare}
      className={cn(SMALL_BUTTON_CLASS, "disabled:opacity-50")}
    >
      <HugeiconsIcon icon={Share01Icon} size={14} strokeWidth={2} />
      {state.status === "loading" ? "만드는 중" : "공유하기"}
    </button>
  );
}
