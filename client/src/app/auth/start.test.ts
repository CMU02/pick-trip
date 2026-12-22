import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { GET as startGoogle } from "./google/start/route";
import { GET as startKakao } from "./kakao/start/route";

describe.each([
  ["kakao", startKakao],
  ["google", startGoogle],
])("GET /auth/%s/start", (provider, GET) => {
  it.each([
    ["?next=%2Fbasket", "/basket"],
    ["?next=%2F", "/dashboard"],
    ["?next=https%3A%2F%2Fevil.example.com", "/dashboard"],
    ["", "/dashboard"],
  ])("%j이면 로그인한 뒤 갈 곳으로 %s를 남긴다", async (query, expected) => {
    const res = await GET(
      new NextRequest(`http://localhost/auth/${provider}/start${query}`),
    );

    expect(res.cookies.get("pt_oauth_next")?.value).toBe(expected);
    const target = new URL(res.headers.get("location") ?? "");
    expect(target.pathname).toBe(`/oauth2/authorization/${provider}`);
    expect(target.searchParams.get("nonce")).toBe(
      res.cookies.get("pt_oauth_nonce")?.value,
    );
  });
});
