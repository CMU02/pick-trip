// 주소에서 읍·면·동 이름만 꺼낸다(예: "경남 하동군 화개면 쌍계로 15" → "화개면").
// 목록 응답엔 주소 문자열만 있어서, 탐색 목록의 짧은 메타 줄에 동네 이름을 붙일 때 쓴다.
// 시·군·구 다음에 처음 나오는 읍/면/동만 본다 — 그 뒤의 건물 동("101동") 같은 토큰을 잡지 않게 한다.
const AREA_PATTERN = /^[가-힣0-9]+[읍면동]$/;
const DISTRICT_PATTERN = /^[가-힣]+[시군구]$/;

export function getAddressArea(address: string): string | null {
  const tokens = address.trim().split(/\s+/);
  const districtIndex = tokens.findIndex((token) => DISTRICT_PATTERN.test(token));
  if (districtIndex === -1) return null;
  const next = tokens[districtIndex + 1];
  // "영주시 풍기읍"처럼 시 바로 다음, 또는 "포항시 북구 흥해읍"처럼 구를 하나 더 거친 다음만 본다.
  if (next && AREA_PATTERN.test(next)) return next;
  const afterGu = tokens[districtIndex + 2];
  if (next && /구$/.test(next) && afterGu && AREA_PATTERN.test(afterGu)) return afterGu;
  return null;
}
