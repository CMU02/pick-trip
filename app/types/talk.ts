import type { DamiChatMessage } from '../hooks/useDamiChat';
import type { CompanionType } from './companion';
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

// 대화에서 정한 여행 값. 정한 것만 들어 있다. 날짜는 yyyy-MM-dd.
export interface DecidedValues {
  region?: string;
  tripDate?: { startDate: string; nights: number };
  companion?: CompanionType;
  departTimes?: Record<number, string>;
}

export interface TalkRecord extends TalkSummary {
  messages: DamiChatMessage[];
  turns: DamiHistoryTurn[];
  companionNote: string | null;
  // 예전에 저장한 대화에는 없다.
  decided?: DecidedValues;
}

// talks는 최근에 나눈 것부터. currentId는 홈에서 이어 가는 대화다.
export interface TalkIndex {
  currentId: string | null;
  talks: TalkSummary[];
}
