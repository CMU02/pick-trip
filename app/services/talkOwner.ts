import { readAccessToken } from './authStorage';

export const GUEST_OWNER = 'guest';

// 로그인한 계정의 구분값(액세스 토큰의 sub). 휴대폰 안에서 계정별로 저장 자리를 나누는 데만 쓴다.
// 토큰의 서명과 만료는 보지 않는다 — 네트워크 없이 앱을 켜도 지난 대화가 보여야 한다.
export async function readTalkOwner(): Promise<string> {
  const { accessToken } = await readAccessToken();
  const payload = accessToken?.split('.')[1];
  if (!payload) throw new Error('로그인 정보를 읽지 못했습니다');
  const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
  const { sub } = JSON.parse(atob(padded)) as { sub?: unknown };
  if (typeof sub !== 'string' || !sub) throw new Error('계정 구분값이 없습니다');
  return sub;
}
