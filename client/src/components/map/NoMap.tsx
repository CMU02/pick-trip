"use client";

import type { ReactElement } from "react";

import { useBlankMap } from "@/hooks/useBlankMap";

/**
 * 이 장소에는 지도에 보일 것이 없다. 서버가 그린 HTML에서는 shell.module.css가 이
 * 표시를 보고 지도 자리를 없애고, 하이드레이션 뒤에는 AppShell이 지도를 만들지 않는다.
 */
export function NoMap(): ReactElement {
  useBlankMap("place", true);
  return <span hidden data-slot="no-map" />;
}
