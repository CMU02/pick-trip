import AsyncStorage from '@react-native-async-storage/async-storage';

const HIDDEN_KEY = 'pick-trip:hidden-itinerary-ids';

// "저장한 여행" 목록에서 홈/마이페이지 카드에 쓰는 요약 정보.
// services/itineraryService.ts의 listItineraryPlans()가 GET /itineraries 응답을 이 형태로 매핑한다.
export interface SavedItinerarySummary {
  itineraryId: string;
  title: string;
  region: string;
  travelDate: string | null;
  duration: number | null;
  savedAt: string;
}

// 2026-08-26에 백엔드팀이 GET /itineraries(목록)를 배포하면서, "저장한 여행" 목록은 이제
// 이 API에서 직접 받아온다(contexts/AppStateContext.tsx 참고) — 예전엔 목록 API가 없어서
// 저장할 때마다 요약을 기기에 쌓아두는 방식으로 임시 구현했었다.
//
// 지금은 일정을 지우면 서버에서 지운다(services/deleteSavedItinerary.ts). 예전에는 이 기기에서만
// 숨겼고 그 일정은 서버에 남아 있어, 그때 숨긴 id를 계속 읽어 서버 목록에서 걸러 낸다.
// 당시 안내가 "목록에서 지웁니다"였으므로 서버에서 자동으로 지우지는 않는다.
export async function loadHiddenItineraryIds(): Promise<string[]> {
  const raw = await AsyncStorage.getItem(HIDDEN_KEY);
  return raw ? (JSON.parse(raw) as string[]) : [];
}
