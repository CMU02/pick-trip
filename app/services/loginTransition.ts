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
