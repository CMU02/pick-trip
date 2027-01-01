import { requireOptionalNativeModule } from 'expo';
import type {
  AppleAuthenticationCredential,
  AppleAuthenticationSignInOptions,
} from 'expo-apple-authentication';
import { Platform } from 'react-native';

// 이 모듈이 없는 스토어 앱(안드로이드 1.0.3 등)도 OTA로 이 JS를 받는다. 그래서 값으로는 어디서도
// import하지 않고, 네이티브 모듈이 있는지 확인한 뒤에만 여기서 require한다(liquidGlass.ts와 같은 방식).
const NATIVE_MODULE_NAME = 'ExpoAppleAuthentication';

type AppleAuthModule = typeof import('expo-apple-authentication');

function loadAppleAuth(): AppleAuthModule | null {
  if (Platform.OS !== 'ios') return null;
  if (requireOptionalNativeModule(NATIVE_MODULE_NAME) == null) return null;
  try {
    return require('expo-apple-authentication') as AppleAuthModule;
  } catch {
    return null;
  }
}

export const appleAuth = loadAppleAuth();

export async function isAppleLoginAvailable(): Promise<boolean> {
  try {
    return (await appleAuth?.isAvailableAsync()) ?? false;
  } catch {
    return false;
  }
}

// nonce를 주면 로그인용으로 이름과 이메일도 함께 요청한다.
export async function requestAppleCredential(login?: {
  nonce: string;
}): Promise<AppleAuthenticationCredential> {
  if (!appleAuth) throw new Error('Apple 로그인을 쓸 수 없는 기기입니다');
  const { FULL_NAME, EMAIL } = appleAuth.AppleAuthenticationScope;
  const options: AppleAuthenticationSignInOptions | undefined = login && {
    requestedScopes: [FULL_NAME, EMAIL],
    nonce: login.nonce,
  };
  return appleAuth.signInAsync(options);
}

function hasCode(error: unknown, code: string): boolean {
  return (error as { code?: unknown } | null)?.code === code;
}

export function isAppleCanceled(error: unknown): boolean {
  return hasCode(error, 'ERR_REQUEST_CANCELED');
}

// 기기에 Apple 계정이 없을 때 뜨는 안내를 닫거나 거기서 설정으로 나가도 이 오류가 온다.
export function isAppleUnknownError(error: unknown): boolean {
  return hasCode(error, 'ERR_REQUEST_UNKNOWN');
}
