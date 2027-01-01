"use client";

import { type ReactElement, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";

import { PromptDialog } from "@/components/PromptDialog";
import { FOCUS_CLASS } from "@/components/surfaceStyles";
import { Button } from "@/components/ui/button";
import { DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { useAuth } from "@/hooks/useAuth";
import { useRoutePathname } from "@/hooks/useRoutePathname";
import { cn } from "@/lib/utils";
import {
  type AiUse,
  settleAiConsent,
  useAiConsentStore,
} from "@/stores/aiConsentStore";

const TITLES: Record<AiUse, string> = {
  talk: "담이와 대화하기 전에",
  itinerary: "AI로 일정을 만들기 전에",
};

// 적던 칸으로 돌아가면 휴대폰은 키보드를 다시 올린다. 스크롤을 막으면 그 칸이 키보드에 가린다.
function returnFocus(opener: HTMLElement | null) {
  opener?.focus({
    preventScroll: !opener.matches("input, textarea"),
  });
}

/** AI로 보내도 되는지 묻는 창. 어느 화면에서나 물으므로 화면 틀에 하나만 둔다. */
export function AiConsentHost(): ReactElement | null {
  const pathname = useRoutePathname();
  const { status, user } = useAuth();
  const request = useAiConsentStore((s) => s.request);
  const uid = user?.uid ?? null;

  const [opened, setOpened] = useState({ request, pathname, status, uid });
  if (opened.request !== request) {
    setOpened({ request, pathname, status, uid });
  }

  // 물은 화면을 떠났거나 다른 사람이 되었다. 하려던 동작은 그 화면과 그 사람의 것이다.
  const isSame = opened.request === request;
  const hasLeft = isSame && opened.pathname !== pathname;
  const isOther = isSame && opened.status !== "loading" && opened.uid !== uid;
  const orphan = hasLeft || isOther ? request : null;
  useEffect(() => {
    if (!orphan || useAiConsentStore.getState().request !== orphan) return;
    useAiConsentStore.setState({ request: null });
    settleAiConsent(orphan, false);
  }, [orphan]);

  // 답하지 않고 닫힐 때도 이번에 누른 버튼으로 돌아가도록 물을 때 적어 둔다.
  const openerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!request) return;
    const { opener } = request;
    openerRef.current = opener instanceof HTMLElement ? opener : null;
  }, [request]);

  function answer(isAgreed: boolean) {
    const now = useAiConsentStore.getState().request;
    if (!now) return;
    // 이어지는 동작이 다른 창을 열거나 초점을 옮길 수 있어, 먼저 닫고 제자리로 돌려놓는다.
    flushSync(() => useAiConsentStore.setState({ request: null }));
    returnFocus(openerRef.current);
    settleAiConsent(now, isAgreed);
  }

  if (!request || orphan) return null;
  return (
    <PromptDialog
      isOpen
      onClose={() => answer(false)}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        // 바깥을 눌러 닫으면 제자리로 돌려놓은 초점을 그 누르기가 다시 빼앗는다.
        if (document.activeElement === document.body) {
          returnFocus(openerRef.current);
        }
      }}
    >
      <DialogTitle>{TITLES[request.use]}</DialogTitle>
      <DialogDescription asChild>
        <div className="grid gap-3">
          {/* 한 번 동의하면 대화와 일정에 모두 쓰므로, 어디서 묻든 같은 내용을 알린다. */}
          <p>
            담이의 답과 일정은 AI가 만들어요. 이때 아래 내용을 미국의 AI 회사
            Anthropic에 보내요.
          </p>
          <div className="grid gap-1.5 rounded-lg bg-muted px-4 py-3 text-foreground">
            <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 [&_dt]:text-muted-foreground">
              <dt>보내는 것</dt>
              <dd>담이와 나눈 대화, 여행 조건, 바구니에 담은 곳</dd>
              <dt>보내지 않는 것</dt>
              <dd>계정 이름, 이메일</dd>
              <dt>보관</dt>
              <dd>보통 30일 안에 지워요</dd>
            </dl>
            <p>AI 학습에는 쓰지 않아요</p>
          </div>
          <p>이름이나 연락처는 대화에 적지 마세요.</p>
        </div>
      </DialogDescription>
      {/* 새 탭으로 열어 이 창과 적던 글을 남긴다. */}
      <a
        href="/privacy"
        target="_blank"
        rel="noopener noreferrer"
        className={cn(
          FOCUS_CLASS,
          "-my-2 inline-flex min-h-11 items-center justify-self-start rounded-sm text-sm font-medium underline underline-offset-4",
        )}
      >
        개인정보처리방침
        <span className="sr-only"> (새 탭)</span>
      </a>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" onClick={() => answer(false)}>
          나중에
        </Button>
        <Button onClick={() => answer(true)}>동의하고 시작</Button>
      </div>
    </PromptDialog>
  );
}
