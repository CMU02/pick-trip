import { useRef, useState } from 'react';
import { ConfirmModal } from '../components/molecules/ConfirmModal';
import { loginWithApple } from '../services/appleLogin';
import { type AuthProvider, type LoginResult, loginWithProvider } from '../services/authService';

// 로그인 화면과 내 정보 카드가 함께 쓰는 소셜 로그인. 처음 쓰는 Apple 계정이면 빈 계정이 생긴다는 것을
// 먼저 알려야 하므로, 부르는 쪽은 appleConfirm을 화면에 함께 그린다.
export function useSocialLogin() {
  const [confirming, setConfirming] = useState(false);
  const answerRef = useRef<((startNew: boolean) => void) | null>(null);

  const confirmNewAccount = () =>
    new Promise<boolean>((resolve) => {
      answerRef.current = resolve;
      setConfirming(true);
    });

  const answer = (startNew: boolean) => {
    setConfirming(false);
    answerRef.current?.(startNew);
    answerRef.current = null;
  };

  const login = (provider: AuthProvider): Promise<LoginResult> =>
    provider === 'apple' ? loginWithApple(confirmNewAccount) : loginWithProvider(provider);

  const appleConfirm = (
    <ConfirmModal
      visible={confirming}
      title="처음 쓰는 Apple 계정이에요"
      message="전에 카카오나 Google로 가입했다면 그 계정으로 로그인해야 저장한 일정이 보여요. Apple 계정은 지금은 아이폰 앱에서만 쓸 수 있어요."
      confirmLabel="새로 시작하기"
      cancelLabel="다른 방법으로 로그인"
      onConfirm={() => answer(true)}
      onCancel={() => answer(false)}
    />
  );

  return { login, appleConfirm };
}
