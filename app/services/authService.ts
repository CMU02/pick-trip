import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { API_BASE_URL } from '../constants/api';
import { apiClient, revokeSession } from './apiClient';
import { toErrorMessage } from './apiError';
import { saveTokens, takeTokens } from './authStorage';

type WebAuthProvider = 'kakao' | 'google';
export type AuthProvider = WebAuthProvider | 'apple';
export type LoginResult = { success: true } | { success: false; message: string };

export const LOGIN_CANCELED_MESSAGE = '로그인이 취소되었습니다.';
export const LOGIN_FAILED_MESSAGE = '로그인에 실패했습니다. 잠시 후 다시 시도해주세요.';

export interface OAuthExchangeResponse {
  accessToken: string;
  refreshToken: string;
}

// 브라우저에서 로그인한다. Apple은 시스템 창을 쓴다(appleLogin.ts).
export async function loginWithProvider(provider: WebAuthProvider): Promise<LoginResult> {
  const nonce = Crypto.randomUUID();
  const redirectUri = Linking.createURL('auth/callback');
  const authUrl = `${API_BASE_URL}/oauth2/authorization/${provider}?client=app&nonce=${encodeURIComponent(nonce)}`;

  const result = await WebBrowser.openAuthSessionAsync(authUrl, redirectUri);
  if (result.type !== 'success') {
    return { success: false, message: LOGIN_CANCELED_MESSAGE };
  }

  const { queryParams } = Linking.parse(result.url);
  const code = queryParams?.code;
  if (typeof code !== 'string') {
    return { success: false, message: LOGIN_FAILED_MESSAGE };
  }

  try {
    const { data } = await apiClient.post<OAuthExchangeResponse>('/auth/oauth/exchange', {
      code,
      nonce,
    });
    await saveTokens(data.accessToken, data.refreshToken);
    return { success: true };
  } catch (error) {
    // 오류 본문에 message가 없으면 빈 문자열이 되므로, 기본 문구로 물러나야 화면에 안내가 뜬다.
    return {
      success: false,
      message: toErrorMessage(error, LOGIN_FAILED_MESSAGE),
    };
  }
}

export async function logout(): Promise<void> {
  // 응답을 기다리다 앱이 종료돼도 로그인이 남지 않게 저장소부터 비운다.
  const taken = await takeTokens();
  if (!taken) return;
  try {
    await revokeSession(taken.accessToken, taken.refreshToken);
  } catch {
    // 서버 로그아웃이 실패해도 기기에서는 이미 로그아웃했다.
  }
}
