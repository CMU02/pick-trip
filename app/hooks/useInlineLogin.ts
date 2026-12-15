import { useAppState } from '../contexts/AppStateContext';
import { type AuthProvider, loginWithProvider } from '../services/authService';
import { completeLogin } from '../services/loginTransition';

// 로그인 화면(RootNavigator LoginGate)을 거치지 않고 그 자리에서 소셜 로그인한다.
// 순서는 로그인 화면과 같다: 소셜 로그인 → 성공하면 게스트 해제.
export function useInlineLogin() {
  const { setIsGuest } = useAppState();
  return async (provider: AuthProvider) => {
    const result = await loginWithProvider(provider);
    if (result.success) completeLogin({ setIsGuest });
    return result;
  };
}
