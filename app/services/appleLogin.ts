import type {
  AppleAuthenticationCredential,
  AppleAuthenticationFullName,
} from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import type { ApiErrorResponse } from '../types/apiError';
import { postAnonymously } from './apiClient';
import { toErrorMessage } from './apiError';
import { isAppleCanceled, requestAppleCredential } from './appleAuth';
import {
  LOGIN_CANCELED_MESSAGE,
  LOGIN_FAILED_MESSAGE,
  type LoginResult,
  type OAuthExchangeResponse,
} from './authService';
import { saveTokens } from './authStorage';

const HANGUL_ONLY = /^[가-힣]+$/;

// 한글 이름은 성과 이름을 붙이고, 그 밖에는 이름을 앞에 둔다.
export function formatAppleName(fullName: AppleAuthenticationFullName | null): string | null {
  const family = fullName?.familyName?.trim() ?? '';
  const given = fullName?.givenName?.trim() ?? '';
  if (HANGUL_ONLY.test(family + given)) return family + given;
  return [given, family].filter(Boolean).join(' ') || null;
}

const nameKey = (user: string) => `pick-trip.apple-name.${user}`;

// Apple은 이름을 첫 동의 때만 준다. 그 요청이 가입으로 이어지지 않으면 다시 받을 수 없어 잠깐 보관한다.
// 보관하지 못해도 로그인은 이어 간다.
async function keepName({ user, fullName }: AppleAuthenticationCredential): Promise<string | null> {
  const name = formatAppleName(fullName);
  try {
    if (!name) return await SecureStore.getItemAsync(nameKey(user));
    await SecureStore.setItemAsync(nameKey(user), name);
  } catch (error) {
    console.warn('[auth] Apple 이름 보관 실패', error);
  }
  return name;
}

function isAccountNotFound(error: unknown): boolean {
  return (error as Partial<ApiErrorResponse> | null)?.code === 'AUTH_APPLE_ACCOUNT_NOT_FOUND';
}

// confirmNewAccount: 처음 쓰는 Apple 계정일 때 새로 시작할지 묻는다. false면 서버에 아무것도 남지 않는다.
export async function loginWithApple(
  confirmNewAccount: () => Promise<boolean>,
): Promise<LoginResult> {
  const nonce = Crypto.randomUUID();
  let credential: AppleAuthenticationCredential;
  try {
    const hashed = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
    credential = await requestAppleCredential({ nonce: hashed });
  } catch (error) {
    return {
      success: false,
      message: isAppleCanceled(error) ? LOGIN_CANCELED_MESSAGE : LOGIN_FAILED_MESSAGE,
    };
  }

  const fullName = await keepName(credential);
  const { identityToken, user } = credential;
  const signIn = (createAccount: boolean) =>
    postAnonymously<OAuthExchangeResponse>('/auth/apple', {
      identityToken,
      nonce,
      fullName,
      createAccount,
    });

  try {
    let response: Awaited<ReturnType<typeof signIn>>;
    try {
      response = await signIn(false);
    } catch (error) {
      if (!isAccountNotFound(error)) throw error;
      if (!(await confirmNewAccount())) return { success: false, message: '' };
      response = await signIn(true);
    }
    await saveTokens(response.data.accessToken, response.data.refreshToken);
  } catch (error) {
    return { success: false, message: toErrorMessage(error, LOGIN_FAILED_MESSAGE) };
  }
  await SecureStore.deleteItemAsync(nameKey(user)).catch((error) =>
    console.warn('[auth] Apple 이름 지우기 실패', error),
  );
  return { success: true };
}
