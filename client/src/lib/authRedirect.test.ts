import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isSafeNextPath,
  oauthAuthorizationUrl,
  postLoginPath,
} from "./authRedirect";

describe("isSafeNextPath", () => {
  it.each([
    ["/itinerary?regions=HADONG", true],
    ["/", true],
    ["/select/conditions", true],
    ["/itinerary?x=https://a.b", true],
    ["/itinerary?next=//evil.example.com", true],
    ["/contents/1#reviews", true],
    ["/지역/하동?이름=화개장터", true],
    // 인코딩된 역슬래시는 구분자가 아니라 경로 글자로 남는다.
    ["/%5Cevil.example.com", true],
  ])("%s -> %s (안전한 내부 경로)", (value, expected) => {
    expect(isSafeNextPath(value)).toBe(expected);
  });

  it.each([
    ["//evil.com", false],
    ["https://evil.com", false],
    ["evil.com", false],
    ["", false],
    [null, false],
    [undefined, false],
  ])("%s -> %s (open redirect 위험 또는 값 없음)", (value, expected) => {
    expect(isSafeNextPath(value)).toBe(expected);
  });

  it.each([
    "/\\evil.example.com",
    "/\\/evil.example.com",
    "/\\\\evil.example.com",
    "\\/evil.example.com",
    "\\\\evil.example.com",
    "/\t/evil.example.com",
    "/\n/evil.example.com",
    "/\r/evil.example.com",
    "/\r\n\t/evil.example.com",
    "/\t\\evil.example.com",
    "\t//evil.example.com",
    " //evil.example.com",
    "///evil.example.com",
    "//",
    "/\\evil.example.com:99999",
    "//next-path.invalid/a",
    "/\\next-path.invalid",
    "/\t/next-path.invalid",
    "/\n\\next-path.invalid",
    "/.//evil.example.com",
    "/a/..//evil.example.com",
  ])("%j는 URL 해석 결과가 외부이거나 해석할 수 없어 거부한다", (value) => {
    expect(isSafeNextPath(value)).toBe(false);
  });
});

describe("isSafeNextPath 입력 형태", () => {
  it("next가 두 번 와서 배열이 들어와도 오류 없이 거부한다", () => {
    const repeated: unknown = ["/a", "/b"];

    expect(isSafeNextPath(repeated as string)).toBe(false);
  });
});

describe("postLoginPath", () => {
  it.each(["/basket", "/itinerary?id=1&tab=map"])(
    "안전한 경로(%s)로는 그대로 돌아간다",
    (value) => {
      expect(postLoginPath(value)).toBe(value);
    },
  );

  it.each(["/", "", null, undefined, "https://evil.com", "/\\evil.com"])(
    "%j이면 홈으로 간다",
    (value) => {
      expect(postLoginPath(value)).toBe("/dashboard");
    },
  );
});

describe("oauthAuthorizationUrl", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    [
      "kakao" as const,
      "http://localhost:8080/oauth2/authorization/kakao?nonce=n-123",
    ],
    [
      "google" as const,
      "http://localhost:8080/oauth2/authorization/google?nonce=n-123",
    ],
  ])(
    "%s는 백엔드 기본 origin의 oauth2Login 진입점에 nonce를 실어 가리킨다",
    (provider, expected) => {
      vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", undefined);

      expect(oauthAuthorizationUrl(provider, "n-123")).toBe(expected);
    },
  );

  it("NEXT_PUBLIC_API_BASE_URL이 설정되면 그 origin을 사용한다", () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "https://api.picktrip.kr");

    expect(oauthAuthorizationUrl("kakao", "n-123")).toBe(
      "https://api.picktrip.kr/oauth2/authorization/kakao?nonce=n-123",
    );
  });
});
