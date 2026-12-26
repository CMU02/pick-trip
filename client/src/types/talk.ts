import type { Content } from "@/types/content";
import type { DamiHistoryTurn, DamiMessage, DamiSnapshot } from "@/types/dami";
import type { Region } from "@/types/region";

export interface TalkSummary {
  id: string;
  title: string;
  region: Region | null;
  placeCount: number;
  thumb: Pick<Content, "imageUrl" | "category"> | null;
  createdAt: number; // epoch ms
  updatedAt: number; // epoch ms
}

export interface TalkRecord extends TalkSummary {
  messages: DamiMessage[];
  turns: DamiHistoryTurn[];
  // 마지막으로 저장할 때의 여행과 바구니
  snapshot: DamiSnapshot;
}

// 회원 uid. 비로그인은 null이다.
export type TalkOwner = string | null;
