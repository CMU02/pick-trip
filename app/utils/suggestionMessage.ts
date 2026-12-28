import type { ItinerarySuggestion } from '../types/itinerary';
import { fillJosa, withEulReul, withEunNeun } from './josa';

// 서버 바구니에 이름이 없으면 이름 자리가 비거나 "null"인 채로 온다("12시쯤 은(는) 너무 …").
const NAME_MISSING = /(^|\s)(null)?(은\(는\)|을\(를\))/;

// 순서 바꾸기 제안 문구. 서버 문구에 이름이 빠졌으면 앱이 아는 이름으로 다시 만들고, 이름을
// 모르면 무엇을 바꾸자는 말인지 알 수 없으므로 null을 준다(호출부가 제안을 숨긴다).
export function toSuggestionMessage(
  { message, contentId, swapWithContentId }: ItinerarySuggestion,
  nameOf: (contentId: string) => string | null | undefined,
): string | null {
  if (!NAME_MISSING.test(message)) return fillJosa(message);
  const crowded = nameOf(contentId);
  const instead = swapWithContentId && nameOf(swapWithContentId);
  if (!crowded || !instead) return null;
  const when = message.match(/^\d+시쯤 /)?.[0] ?? '';
  return `${when}${withEunNeun(crowded)} 너무 붐빕니다. ${withEulReul(instead)} 먼저 방문하도록 순서를 바꿀까요?`;
}
