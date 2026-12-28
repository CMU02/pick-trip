const LEGACY_KEY = "pick-trip-saved-itineraries";

/**
 * 저장한 일정을 이 브라우저에 적어 두던 때의 목록을 지운다. 회원별 목록까지 모두 서버에
 * 저장한 일정의 요약이라 잃는 것이 없다.
 */
export function dropLegacySavedTrips(): void {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key === LEGACY_KEY || key.startsWith(`${LEGACY_KEY}:`)) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // 저장소를 쓸 수 없으면 남은 것도 없다.
  }
}
