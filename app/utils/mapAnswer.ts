import { placeCardPlaces, replyLayout } from '../components/dami/a2ui/surfaceRules';
import { REGIONS } from '../constants/regions';
import type { DamiChatMessage } from '../hooks/useDamiChat';
import type { Content } from '../types/content';
import type { DamiReply } from '../types/dami';
import type { AnswerPin } from './kakaoMapHomeHtml';

// 지도 홈에서 담이 답을 지도 핀·카드·채팅 창에 나눠 그릴 때의 판단만 모았다.

export interface AnswerPlace {
  content: Content;
  reason: string;
  // 지도에 못 올리는 곳은 null
  number: number | null;
}

export interface MapAnswer {
  reply: DamiReply;
  cards: AnswerPlace[];
  compared: AnswerPlace[];
}

// 좌표를 모르는 장소는 (0, 0)으로 들어온다. 그대로 올리면 지도가 바다까지 넓어진다.
export function onMap({ latitude, longitude }: Content): boolean {
  if (latitude === 0 && longitude === 0) return false;
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
}

export function mapAnswerOf(reply: DamiReply): MapAnswer | null {
  const { surface } = reply;
  const parts = surface?.parts ?? [];
  const cardSources = [
    ...replyLayout(reply).fixedPlaces,
    ...parts.flatMap((part) =>
      surface && part.kind === 'PlaceCard' ? placeCardPlaces(surface, part) : [],
    ),
  ];
  const comparedSources = parts.flatMap((part) =>
    part.kind === 'PlaceCompare' ? part.placeIds.flatMap((id) => surface?.places[id] ?? []) : [],
  );

  // 같은 장소는 카드와 비교에서 같은 번호를 쓴다. cards를 먼저 훑어 번호가 앞선다.
  const byId = new Map<string, AnswerPlace>();
  let count = 0;
  const numbered = (sources: DamiReply['places']): AnswerPlace[] => {
    const list = new Map<string, AnswerPlace>();
    for (const { content, reason } of sources) {
      let place = byId.get(content.id);
      if (!place) {
        place = { content, reason, number: onMap(content) ? ++count : null };
        byId.set(content.id, place);
      }
      list.set(content.id, place);
    }
    return [...list.values()];
  };

  const cards = numbered(cardSources);
  const compared = numbered(comparedSources);
  return cards.length || compared.length ? { reply, cards, compared } : null;
}

// 지원 지역끼리는 200km 넘게 떨어져 있어 한 지역만 본다. 여행 지역이 없으면 첫 지역을 보여 준다.
export const mapRegionOf = (tripRegionId: string | null | undefined) =>
  REGIONS.find((region) => region.id === tripRegionId) ?? REGIONS[0];

// 답이 온 뒤로 지역이 바뀌어 그 답의 장소가 지금 지역에 한 곳도 없는지. 답 핀이 남으면 지도가 앞 지역에 머문다.
// 지역이 그대로면 담이가 다른 지역을 추천한 것이므로 걷지 않는다.
function leftBehind(
  { change, regionId }: Extract<DamiChatMessage, { role: 'dami' }>,
  { cards, compared }: MapAnswer,
  mapRegionId: string,
): boolean {
  // 다시 연 대화는 그때 바꾼 지역이 아니라 연 순간의 지역(regionId)을 따른다.
  const moved = change?.undo === 'expired' ? null : change;
  const [from, to] = [moved?.before, moved?.after].map((trip) => trip?.selectedRegions[0]);
  // 이 답이 지역을 바꿨으면 답이 온 순간이 아니라 바뀐 뒤의 지역이 이 답의 지역이다.
  const answeredIn = mapRegionOf(from === to ? regionId : to).id;
  return (
    answeredIn !== mapRegionId &&
    [...cards, ...compared].every(({ content }) => content.regionId !== mapRegionId)
  );
}

// 지도에 번호 핀으로 띄울 추천. 뒤에 장소 없는 답이나 실패가 와도 핀은 남긴다.
// 지역을 옮길지 확인하는 중(moving)인 마지막 답과, 옮기지 않기로 해 적용하지 않은 답은 건너뛴다.
export function latestMapAnswer(
  messages: DamiChatMessage[],
  { mapRegionId, moving = false }: { mapRegionId: string; moving?: boolean },
): MapAnswer | null {
  let kept = false;
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.role === 'user') kept = false;
    if (message.role === 'dami-local' && message.mood === 'neutral') kept = true;
    if (message.role !== 'dami' || kept || (moving && i === messages.length - 1)) continue;
    const answer = mapAnswerOf(message.reply);
    if (answer && !leftBehind(message, answer, mapRegionId)) return answer;
  }
  return null;
}

export function answerPins(answer: MapAnswer | null): AnswerPin[] {
  if (!answer) return [];
  const pins = new Map<string, AnswerPin>();
  for (const { content, number } of [...answer.cards, ...answer.compared]) {
    if (number === null) continue;
    const { id, name, latitude, longitude } = content;
    pins.set(id, { id, name, number, latitude, longitude });
  }
  return [...pins.values()].sort((a, b) => a.number - b.number);
}

export interface LatestExchange {
  question: string | null;
  replies: Exclude<DamiChatMessage, { role: 'user' }>[];
}

export function latestExchange(messages: DamiChatMessage[]): LatestExchange {
  let question: string | null = null;
  let replies: LatestExchange['replies'] = [];
  for (const message of messages) {
    if (message.role === 'user') {
      question = message.text;
      replies = [];
    } else {
      replies.push(message);
    }
  }
  return { question, replies };
}

// 대화에 나온 장소. 지도에 올린 목록에 없는 곳도 간단 정보를 열 수 있게 한다.
export function mentionedPlaces(messages: DamiChatMessage[]): Map<string, Content> {
  const places = new Map<string, Content>();
  for (const message of messages) {
    if (message.role !== 'dami') continue;
    const { places: listed, surface } = message.reply;
    for (const { content } of [...listed, ...Object.values(surface?.places ?? {})]) {
      places.set(content.id, content);
    }
  }
  return places;
}
