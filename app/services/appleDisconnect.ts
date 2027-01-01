import { Platform } from 'react-native';
import type { ApiErrorResponse } from '../types/apiError';
import { apiClient } from './apiClient';
import { isAppleCanceled, isAppleUnknownError, requestAppleCredential } from './appleAuth';
import { fetchCurrentUser } from './userService';

type AppleDisconnectResult = 'skipped' | 'canceled' | 'disconnected' | 'failed';

async function fetchProvider(): Promise<string | null> {
  try {
    return (await fetchCurrentUser()).provider;
  } catch (error) {
    // 이미 지워진 계정이다. 탈퇴 요청도 이 응답을 성공으로 본다(userService.withdrawAccount).
    if ((error as Partial<ApiErrorResponse>).code === 'USER_NOT_FOUND') return null;
    throw error;
  }
}

// 탈퇴하기 전에 Apple 쪽 로그인 연결을 끊는다. 서버가 연결을 끊으려면 새로 받은 코드가 있어야 해서
// Apple 창을 한 번 더 띄운다. canceled면 탈퇴도 멈추고, failed면 탈퇴는 이어 간다.
// 로그인 수단을 알아내지 못하면 던져서 탈퇴를 막는다.
// confirmWithoutApple: 기기에 Apple 계정이 없거나 창을 닫았는지 알 수 없을 때, 연결을 둔 채 탈퇴할지 묻는다.
export async function disconnectApple(
  knownProvider: string | undefined,
  confirmWithoutApple: () => Promise<boolean>,
): Promise<AppleDisconnectResult> {
  if (Platform.OS !== 'ios') return 'skipped';
  const provider = knownProvider ?? (await fetchProvider());
  if (provider?.toLowerCase() !== 'apple') return 'skipped';
  try {
    const { authorizationCode } = await requestAppleCredential();
    await apiClient.post('/users/me/apple/revoke', { authorizationCode });
    return 'disconnected';
  } catch (error) {
    if (isAppleCanceled(error)) return 'canceled';
    if (isAppleUnknownError(error)) return (await confirmWithoutApple()) ? 'failed' : 'canceled';
    return 'failed';
  }
}
