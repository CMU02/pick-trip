interface StartNewItineraryDeps {
  setInitialStops: (value: undefined) => void;
  setInitialItineraryId: (value: undefined) => void;
  setInitialItineraryTitle: (value: undefined) => void;
  setSkipCompanion: (value: boolean) => void;
  // 담이에서 시작했고 동행을 정하지 않았으면 일정에서 뺀다. 미리보기와 결과가 어긋나지 않게 한다.
  skipCompanion: boolean;
  resetDamiChat: () => unknown;
  navigate: () => void;
}

// 새 일정을 만들러 일정 화면으로 가는 모든 진입점이 이 함수를 거친다.
export function startNewItinerary({
  setInitialStops,
  setInitialItineraryId,
  setInitialItineraryTitle,
  setSkipCompanion,
  skipCompanion,
  resetDamiChat,
  navigate,
}: StartNewItineraryDeps): void {
  // 저장한 여행을 한 번이라도 열어봤으면 initialItineraryId/initialStops/initialItineraryTitle이
  // 그때 값으로 남아있다. 여기서 안 지우면 방금 새로 만든 일정을 저장할 때 그 값으로 폴백해서
  // (ItineraryResultScreen.handleSave 참고) 새 일정 대신 예전 일정을 덮어써버린다.
  setInitialStops(undefined);
  setInitialItineraryId(undefined);
  setInitialItineraryTitle(undefined);
  // 대화를 비우면 정한 값이 지워지므로, 그 전에 가린 결과를 따로 남긴다.
  setSkipCompanion(skipCompanion);
  // 새 일정으로 넘어가면 담이 대화도 새로 시작한다. 늦게 온 답이 바구니를 바꾸지 않게 한다.
  resetDamiChat();
  navigate();
}
