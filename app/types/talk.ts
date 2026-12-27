import type { DamiChatMessage } from '../hooks/useDamiChat';
import type { Content } from './content';
import type { DamiHistoryTurn } from './dami';

// 대화 목록 한 줄에 그리는 값
export interface TalkSummary {
  id: string;
  // 처음 보낸 말
  title: string;
  // 추천한 곳의 지역. 추천이 없거나 여러 지역이 섞였으면 null.
  regionId: string | null;
  placeCount: number;
  thumb: Pick<Content, 'imageUrl' | 'category'> | null;
  // epoch ms
  createdAt: number;
  updatedAt: number;
}

export interface TalkRecord extends TalkSummary {
  messages: DamiChatMessage[];
  turns: DamiHistoryTurn[];
  companionNote: string | null;
}

// talks는 최근에 나눈 것부터. currentId는 홈에서 이어 가는 대화다.
export interface TalkIndex {
  currentId: string | null;
  talks: TalkSummary[];
}
