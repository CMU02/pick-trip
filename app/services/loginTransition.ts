// 다듬은 바구니를 로그인 후에도 이어 쓴다(#91의 초기화를 되돌림). 다른 사용자로 넘어가는 경우는 로그아웃 때 비우기로 막는다.
export function completeLogin({ setIsGuest }: { setIsGuest: (value: boolean) => void }): void {
  setIsGuest(false);
}

interface LogoutDeps {
  logout: () => void;
  resetSessionState: () => void;
  clearItems: () => Promise<void>;
}

// 공용 기기에서 앞 사용자의 바구니가 다음 사용자에게 넘어가지 않게 항목을 비운다. 여행 조건은 유지한다.
export function completeLogout({ logout, resetSessionState, clearItems }: LogoutDeps): void {
  logout();
  resetSessionState();
  // 비우기 실패가 로그아웃을 막으면 안 되므로 기다리지 않고 경고만 남긴다.
  clearItems().catch((error) => console.warn('[auth] 로그아웃 바구니 초기화 실패', error));
}

interface WithdrawDeps {
  resetSessionState: () => void;
  deleteTalks: () => Promise<unknown>;
  clearItems: () => Promise<void>;
  clearAiConsent: () => Promise<unknown>;
}

// 탈퇴한 뒤 기기에 남은 것을 지운다. 같은 기기의 다음 사용자에게 바구니나 동의가 넘어가지 않게 한다.
// 로그아웃은 동의를 지우지 않는다. 지우기가 실패해도 탈퇴 결과는 유지한다.
export function completeWithdraw({
  resetSessionState,
  deleteTalks,
  clearItems,
  clearAiConsent,
}: WithdrawDeps): void {
  resetSessionState();
  const jobs = [
    ['대화 지우기', deleteTalks],
    ['바구니 초기화', clearItems],
    ['AI 이용 동의 지우기', clearAiConsent],
  ] as const;
  for (const [name, job] of jobs) {
    job().catch((error) => console.warn(`[auth] 탈퇴 ${name} 실패`, error));
  }
}
