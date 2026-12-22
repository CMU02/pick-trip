import { MEMBER_HOME } from "@/lib/memberHint";

// 해석 기준으로만 쓰는 가짜 origin. `.invalid`는 등록될 수 없는 도메인이다.
const NEXT_PATH_BASE_ORIGIN = "https://next-path.invalid";
// `/` 바로 뒤에 오면 URL 파서가 도메인의 시작(`//`)으로 읽을 수 있는 글자.
const EXTERNAL_PREFIX = /^\/[/\\\t\r\n]/;

// 로그인 후 이동할 next 경로를 검증한다. URL 파서는 `\`를 `/`로 읽고
// 탭·줄바꿈을 지우므로, 앞 글자만 비교하면 `/\evil.com` 같은 값이 다른
// 도메인으로 가는 open redirect가 된다. 그래서 실제 이동과 같은 방식으로
// 해석해 origin이 바뀌지 않는 값만 허용한다. 해석한 경로가 `//`로 시작하는
// 값(`/.//evil.com`)도 뒤에서 한 번 더 이동할 때 외부로 읽힐 수 있어 막는다.
export function isSafeNextPath(
  value: string | null | undefined,
): value is string {
  // 쿼리에 next가 두 번 오면 타입과 달리 배열이 들어온다.
  if (typeof value !== "string") return false;
  if (!value.startsWith("/") || EXTERNAL_PREFIX.test(value)) return false;
  try {
    const url = new URL(value, NEXT_PATH_BASE_ORIGIN);
    return (
      url.origin === NEXT_PATH_BASE_ORIGIN && !url.pathname.startsWith("//")
    );
  } catch {
    return false;
  }
}

// 로그인한 뒤 갈 곳. 랜딩은 비로그인 화면이라 홈으로 보낸다.
export function postLoginPath(raw: string | null | undefined): string {
  return isSafeNextPath(raw) && raw !== "/" ? raw : MEMBER_HOME;
}

export const OAUTH_PROVIDERS = ["kakao", "google"] as const;
export type OAuthProvider = (typeof OAUTH_PROVIDERS)[number];

const DEFAULT_API_BASE_URL = "http://localhost:8080";

// 백엔드 Spring Security oauth2Login의 진입점. 인가 요청 state가 백엔드
// origin의 쿠키에 저장되고 소셜 콜백도 백엔드가 직접 받으므로, /api rewrites
// 프록시를 태우지 않고 백엔드 origin으로 곧장 전체 이동해야 한다.
// nonce를 쿼리로 실어 백엔드 state에 바인딩하고, 콜백 교환에서 같은 값을
// 다시 확인하게 함으로써 login CSRF(공격자 세션 주입)를 막는다.
export function oauthAuthorizationUrl(
  provider: OAuthProvider,
  nonce: string,
): string {
  const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? DEFAULT_API_BASE_URL;
  const url = new URL(`${baseUrl}/oauth2/authorization/${provider}`);
  url.searchParams.set("nonce", nonce);
  return url.toString();
}
