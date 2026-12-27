"use client";

import { type ReactElement, useEffect, useState } from "react";

import { RegionDialog } from "@/components/map/RegionDialog";
import { useRoutePathname } from "@/hooks/useRoutePathname";
import { useDamiStore } from "@/stores/damiStore";

const TALK_PATHS = ["/chat", "/chat/history"];

/** 지역을 바꿀지 묻는 창. 담기는 어느 화면에서나 하므로 화면 틀에 하나만 둔다. */
export function RegionConfirmHost(): ReactElement | null {
  const pathname = useRoutePathname();
  const request = useDamiStore((s) => s.regionConfirm);
  const isMoving = useDamiStore((s) => s.isMoving);
  const answer = useDamiStore((s) => s.answerRegionConfirm);

  const [opened, setOpened] = useState({ request, pathname });
  if (opened.request !== request) setOpened({ request, pathname });

  // 물은 화면을 떠났거나, 대화를 벗어난 뒤에 담이의 답이 물었다. 답을 기다리는 쪽이
  // 멈춰 있지 않게 거절한다.
  const hasLeft = opened.request === request && opened.pathname !== pathname;
  const isElsewhere = isMoving && !TALK_PATHS.includes(pathname);
  const orphan = hasLeft || isElsewhere ? request : null;
  useEffect(() => {
    if (orphan && useDamiStore.getState().regionConfirm === orphan) {
      answer(false);
    }
  }, [orphan, answer]);

  return <RegionDialog request={orphan ? null : request} onAnswer={answer} />;
}
