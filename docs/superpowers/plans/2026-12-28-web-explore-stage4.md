# 웹 개편 4단계: 홈, 탐색, 장소 상세 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 홈, 탐색, 장소 상세를 앱과 같은 흐름으로 바꾸고, 흩어진 세 목록과 두 지도를 탐색 하나와 이어지는 지도 하나로 합친다.

**Architecture:** 1~3단계에서 만든 `AppShell`의 지도 하나(`MapStage`)에 `explore`와 `place` 장면을 더한다. 문서 전체가 스크롤되는 기존 배치(`data-scroll="page"`)를 그대로 쓴다. 조건은 지금처럼 주소에 남기고, 목록은 React Query 캐시에 둔다.

**Tech Stack:** Next.js 16 App Router, React 19(React Compiler), Tailwind 4 + CSS Modules, Zustand, React Query v5, Vitest, Biome 2, Bun

**Spec:** `docs/superpowers/specs/2026-12-26-web-map-shell-redesign-design.md`의 "4단계" 절. 이슈 #461.

## Global Constraints

- 경로는 따로 적지 않으면 `client/src/` 기준이다. 앱(`app/`)과 서버(`server/`)는 고치지 않는다.
- 코드를 쓰기 전에 `client/AGENTS.md`와, 쓰려는 Next 기능의 안내(`client/node_modules/next/dist/docs/`)를 읽는다. 라이브러리 사실은 기억으로 쓰지 않는다.
- 공개 API 응답 구조, 인증·토큰 저장 방식, 패키지, `next.config.ts`, TypeScript·React Compiler 설정은 바꾸지 않는다. 새 패키지를 넣지 않는다.
- `contents/[id]`와 그 위 `contents/` 바로 아래에 `loading.tsx`를 두지 않는다(ADR client 0001).
- 지역은 늘 `REGIONS`·`REGION_LABELS`에서 읽는다. 셋으로 고정하지 않는다.
- 새 색, 새 글꼴, 큰 색 면적을 쓰지 않는다. 강조는 선과 움직임으로 한다. `prefers-reduced-motion`이면 움직이지 않는다. 있는 부품(`Button`, `surfaceStyles`, `Icon`/Hugeicons, `ContentImage`, `RetryNote`, `DamiFace`)을 먼저 쓴다.
- 손으로 누르는 화면(`max-md`, `pointer-coarse`)의 누르는 자리는 44px 이상이다.
- 문구는 "~해요"체. 화면에 `…`를 붙인 진행 문구를 쓰지 않는다. 서버가 주지 않은 정보를 지어내지 않는다.
- 주석은 코드로 알 수 없는 까닭만 한국어로 짧게 쓴다. `useEffect` 안에서 동기적으로 상태를 바꾸지 않는다.
- 자기 작업의 파일만 고친다. 남의 파일을 고쳐야 하면 고치지 말고 보고한다. 커밋과 push는 하지 않는다(총괄이 한다). 커밋·PR 글에 AI 서명·출처 표기를 넣지 않는다.
- 시험은 바뀐 파일만 돌린다: `bunx vitest run <파일> --maxWorkers=2`. 전체 시험은 총괄이 돌린다.

## Review Focus

1. 탐색에서 여러 번 더 받고 아래로 내린 뒤 상세에 다녀올 때(뒤로 가기, `탐색으로` 둘 다): 카드 수, 조건, 스크롤, 지도가 그대로다. (T3, T4)
2. 상세 → 가까운 곳 → 또 가까운 곳으로 이어서 열었을 때: `탐색으로`를 한 번 누르면 탐색으로 간다. 브라우저 뒤로 가기는 한 곳씩 돌아간다. (T2)
3. 배포 중이라 세션 확인이 503일 때 회원이 홈과 저장한 일정을 열면: 랜딩으로 쫓겨나거나 로그인하라는 안내가 나오지 않고, 서버가 돌아오면 저절로 이어진다. (T1)
4. 목록 첫 요청, 더 받기, 상세, 가까운 곳, 지도가 각각 실패할 때: 받은 것은 남고 실패한 것만 다시 시도할 수 있다. (T3, T4)
5. 좌표 없는 장소, 사진 없는 장소, 없는 장소 주소(404): 빈 지도 칸이 남지 않고, 분류 그림이 나오고, 응답 코드 404가 그대로다. (T2, T4)

---

## 화면과 상태

| 상황 | `/explore` | `/contents/[id]` | 지도 |
|---|---|---|---|
| 받는 중 | 카드 자리표시 6장 | 서버가 그려 보냄 | 보던 곳 그대로 |
| 첫 요청 실패 | "장소를 불러오지 못했어요", `다시 시도` | "장소 정보를 불러오지 못했어요", `다시 시도`, `탐색으로` | 탐색은 핀 없이, 상세는 자리 없음 |
| 더 받다 실패 | 받은 카드 아래에 "더 불러오지 못했어요", `다시 시도` | — | 받은 핀 |
| 조건에 맞는 곳 없음 | 담이, "조건에 맞는 곳이 없어요", `조건 지우기` | — | 핀 없이 보던 곳 |
| 없는 주소 | — | 기존 404 화면, 응답 404 | 자리 없음 |

## File Structure

| 파일 | 맡은 일 | 작업 |
|---|---|---|
| `hooks/useAuth.tsx`(와 시험), `components/layout/SessionNotice.tsx` | 세션을 확인하지 못했을 때 | T1 |
| `services/contentService.ts`, `types/content.ts`, `hooks/useFestivals.ts` | 주차 판정, 축제 기간, 지역의 축제 | T1 |
| `hooks/useBasketToggle.ts` | 담고 뺀 뒤 되돌리기 | T1 |
| `lib/mapRoutes.ts`, `types/mapScene.ts`, `stores/mapStageStore.ts`, `hooks/useBlankMap.ts`, `hooks/useMapFold.ts`(← `useBasketMapFold.ts`), `lib/memberHint.ts`, `components/layout/{AppShell.tsx,shell.module.css}`, `components/map/**`, `app/globals.css` | 새 두 화면의 지도 | T2 |
| `stores/placeTrailStore.ts`, `hooks/usePlaceTrail.ts` | 상세에서 돌아갈 곳 | T2 |
| `app/explore/**`, `app/contents/(list)/page.tsx`, `app/contents/_components/**`, `app/dashboard/for-you/**`, `components/{ContentBrowser,BrowseMap,BasketLayout,ContentFilter,RegionSelect,BasketPanel,BrowseSkeleton}.tsx`, `lib/{exploreScene,exploreHref}.ts`, `hooks/useLoadMoreContents.ts` | 탐색과 합치기 | T3 |
| `app/contents/[id]/**`, `components/ui/dialog.tsx`, `components/ContentImage.tsx` | 장소 상세 | T4 |
| `app/dashboard/page.tsx`, `app/dashboard/_components/**`, `components/layout/HomeViewToggle.tsx`, `lib/weekPicks.ts` | 홈 | T5 |
| FAQ·ADR·README의 옛 설명, 쓰지 않는 코드 | 정리 | T6 |

T1과 T2를 함께, T3·T4·T5는 둘이 끝난 뒤 함께, T6은 마지막이다.

---

### T1: 세션, 콘텐츠 데이터, 담기 되돌리기

**Produces:**

```ts
// hooks/useAuth.tsx — AuthContextValue에 더한다
isUnverified: boolean; // 회원이던 브라우저인데 세션을 아직 확인하지 못했다. status는 "loading"이다
// components/layout/SessionNotice.tsx
SessionNotice(): ReactElement | null
// types/content.ts — ContentDetail에 더한다
eventPeriod: { start: string; end: string } | null; // "YYYY-MM-DD"
// services/contentService.ts
getFestivals(region: Region, signal?: AbortSignal): Promise<Content[]> // GET /api/v1/contents?region=&contentTypeId=15&size=40 (다른 값은 서버가 요구하지 않는다)
// hooks/useFestivals.ts — 지역이 null이면 묻지 않는다. 실패는 빈 목록으로 본다
useFestivals(region: Region | null): { festivals: Content[]; isLoading: boolean }
```

- [ ] **세션.** `isUnverified`를 `useMemo`의 의존성에도 넣는다. 실패를 비회원으로 보던 기존 시험(`확인에 실패하면`, `세션 요청이 거듭 실패하면`)은 회원이던 표시가 없는 경우로 좁힌다. 요청이 실패했고(`data`가 없고) `document.documentElement.dataset.member !== undefined`면 회원이던 브라우저로 본다. 이때 `status`는 `"loading"`으로 두고 `isUnverified`는 두 번째 실패부터 참이다. 스스로 다시 묻는 간격은 1초, 2초, 4초, 그 뒤 10초마다이고, 탭이 보이지 않으면 쉰다. 다시 묻는 동안에도 `isUnverified`가 깜박이지 않는다. 회원이던 표시가 없으면 지금처럼 한 번 더 묻고 `"unauthenticated"`다. 이미 받은 세션이 있으면 다시 확인하다 실패해도 `"authenticated"`를 지킨다. 200으로 온 비회원 답은 지금처럼 비회원이다. `startGuest()`는 확인된 비회원에게만 부른다.
  - 시험: `503이면 회원이던 브라우저를 비회원으로 바꾸지 않는다`, `서버가 돌아오면 저절로 로그인 상태가 된다`, `회원이던 표시가 없으면 비회원이다`, `200 비회원 답은 바로 비회원이다`, `다시 묻는 동안 isUnverified가 그대로다`
- [ ] **SessionNotice.** `isUnverified`일 때 상단 바 바로 아래(`top: calc(var(--header-h) + 12px)`, 상단 바보다 낮은 층) 가운데에 붙는 한 줄: "로그인 상태를 확인하지 못했어요. 다시 확인하고 있어요"와 `다시 시도`(`refresh`). `role="status"`. `AppShell`의 `<NoticeHost />` 바로 앞에 한 줄로 끼운다(이 한 줄과 import만 T1이 고친다).
- [ ] **주차.** `toParkingAvailable`: `/불가/` 또는 `/^\s*(주차(장|시설|공간)?(은|이)?\s*)?없(음|습니다|어요|다)/`이면 `false`, 비면 `null`, 나머지는 `true`. 시험: `"없음"`·`"주차장 없음"`·`"불가"`·`"주차 불가능"` → false, `"가능"`·`"있음"`·`"주차요금 없음"`·`"가능 (요금 없음)"` → true. JSON-LD가 이 값을 쓰는지 확인한다(T4의 파일이면 보고만).
- [ ] **축제.** 서버 상세의 `eventStartDate`·`eventEndDate`(둘 다 있을 때만)를 `eventPeriod`로. `getFestivals`는 `everydayStore`를 뺀다.
- [ ] **되돌리기.** `useBasketToggle`이 담거나 뺀 뒤 알림에 `되돌리기`를 붙인다. `toggleBasket`의 반환값은 바꾸지 않고, 부르기 전후의 `latestBasketItems()`를 견줘 원래 자리와 빠진 곳을 안다. 되돌릴 때는 저장된 바구니를 다시 읽는다. 담은 것이면 아직 있을 때만 빼고, 뺀 것이면 `putBack`으로 원래 자리에 넣는다. 담으면서 다른 곳이 빠졌으면(지역을 바꾼 것) `되돌리기`를 붙이지 않는다. 회원이 바뀌었으면(`useDamiStore`의 `owner`) 아무것도 하지 않는다. 기존 문구는 그대로다.

### T2: 새 두 화면의 지도와 돌아갈 곳

**Produces:**

```ts
// lib/mapRoutes.ts
type MapRoute = ... | "explore" | "place"; // /explore, /contents/[id]만. /contents는 null
// types/mapScene.ts
MapScene["owner"]에 "explore" | "place"
ScenePin.hasName?: true      // 번호가 없어도 이름표를 보인다(자리가 겹치면 숨긴다)
ScenePin.isCurrent?: true    // 지금 상세를 보고 있는 곳. 크고 채운 핀이고 간단 정보에 `자세히 보기`가 없다
ScenePin.isFaint?: true      // 여행지로 보기 어려운 매장. 흐리게
// hooks/useMapFold.ts — 바구니·탐색·상세가 함께 쓴다
type FoldRoute = "basket" | "explore" | "place";
useMapFold(route: FoldRoute): { isReady: boolean; isFolded: boolean; toggle(): void }
resetNarrowMap(route: FoldRoute): void
// hooks/useBlankMap.ts
useBlankMap(owner: "saved" | "trip" | "place", isBlank: boolean): void
// components/map/NoMap.tsx — 이 화면에 지도가 없다. 서버가 그린 HTML에서부터 지도 자리를 없앤다
NoMap(): ReactElement
// stores/placeTrailStore.ts
usePlaceTrail(): { label: string; goBack(): void } // hooks/usePlaceTrail.ts. 주소를 바로 열었으면 "탐색으로"이고 /explore로 간다
```

- [ ] **주소와 배치.** 두 화면 모두 `data-scroll="page"`. `--column-w`: explore `clamp(420px, 39vw, 580px)`, place `clamp(400px, 36vw, 520px)`. 768~1023px는 다른 화면처럼 위에 붙은 지도(`--map-h` 42%). `shell.module.css`와 `globals.css`의 선택자를 화면마다 되풀이하지 말고 `:is()`로 묶는다.
- [ ] **접기.** `useBasketMapFold`를 `useMapFold(route)`로 넓히고 옛 파일은 지운다(쓰는 곳: `AppShell`, `BasketPageClient`. 뒤의 것은 import와 부르는 한 줄만 고친다). 처음 값: basket은 지금 그대로. explore는 768px 이상 `open`, 미만 `folded`, 768px 이상에서 고른 값은 `pick-trip:explore-map`에 기억. place는 768px 이상에서 늘 `open`이고 접을 수 없으며 미만은 `folded`, 기억하지 않는다. `<html>`의 표시는 `data-basket-map`, `data-explore-map`, `data-place-map`. `PRE_PAINT_SCRIPT`가 `/explore`와 `/contents/<id>`에서도 첫 그리기 전에 정한다. 접힌 탐색의 본문은 최대 1104px(바구니와 저장한 일정의 760px 규칙과 나눈다). 휴대폰에서 돌려줄 스크롤과 초점(`leftList`)은 화면마다 따로 기억한다.
- [ ] **휴대폰의 전환.** 지도를 열면 목록을 감추고 남은 높이를 다 쓴다. 지도 위쪽 가운데의 떠 있는 버튼으로 돌아온다: explore `목록 보기`, place `상세 보기`(바구니의 기존 버튼은 그대로). 돌아오면 스크롤과 초점이 그대로다. 탐색의 지도에서 상세로 갔다가 돌아오면 지도가 열린 채다. 탐색과 상세가 아닌 화면으로 떠나면 둘 다 접는다(정리 함수가 아니라 앞뒤 `mapRoute`를 견줘 정한다). 알림이 버튼 줄과 간단 정보를 비키는 규칙(`.notice`, `docked-peek`)도 세 화면에 모두 맞춘다. 상세에서 다른 상세로 가면 상세의 지도를 접는다.
- [ ] **핀.** `hasName`이 있으면 `layoutNames`가 번호 핀 다음 차례로 이름표 자리를 잡는다. `isCurrent`의 원은 20px, 채운 색. `isFaint`는 불투명도 0.45. 작은 핀은 지금처럼 키보드와 낭독기에서 뺀다. `pinLayer`에서 `number === null`로 갈리던 곳(`update`의 비교, `layoutNames`, `dotRadius`, `baseZIndex`, `pinLabel`, `NAME_GAP`)을 모두 새 속성에 맞춘다. `PlacePeek`도 고친다.
- [ ] **NoMap.** 서버가 그린 `<span hidden data-slot="no-map" />`을 `.stage:has([data-slot="no-map"])`로 읽어 `data-map-blank`와 같은 배치가 되게 하고, 붙으면 `useBlankMap("place", true)`를 부른다. `--map-h`도 0이다. `AppShell`의 `isBlank`가 place도 보게 하고, 주소를 바로 열었을 때는 `NoMap`이 알린 뒤에 지도를 만들지 정해 SDK를 받지 않게 한다(`useMapFold`의 `isReady`). 비회원의 상세에서도 지도가 나온다(회원에게만 지도를 보이는 것은 saved·trip뿐이다).
- [ ] **돌아갈 곳.** `AppShell`이 주소가 바뀔 때(`useLayoutEffect`, 이름이 깜박이지 않게) `placeTrailStore`에 알린다. 자취는 `entries: string[]`(0번이 처음 화면)와 `cursor`다. 상세가 아닌 화면에서 상세로 오면 새로 시작하고, 상세에서 상세로 가면 `cursor` 뒤를 자르고 하나 더한다. `popstate`로 온 이동이면(`popstate` 때의 주소와 새 주소가 같을 때만) 자르지 않고 `cursor`만 옮긴다: 바로 앞, 바로 뒤, 그 밖의 가까운 차례로 같은 주소를 찾는다. 그래서 A → B → A로 돌거나 앞으로 가기를 해도 어긋나지 않는다. `goBack()`은 `history.go(-cursor)`. 새로고침하면 자취가 없으므로 주소를 바로 연 것과 같다. 이름: `/explore` `탐색으로`, `/dashboard` `홈으로`, `/basket` `바구니로`, `/chat`·`/chat/history` `대화로`, 그 밖 `뒤로`.
- [ ] 시험: 지금 있는 `AppShell`·`shell.module`·`globals`·`mapRoutes`·`memberHint`·`MapStage`·`useBasketMapFold` 시험을 새 화면까지 넓힌다. `explore에서 place로 갔다 오면 지도가 보던 곳으로 돌아간다`, `본문이 다시 마운트되지 않는다`, `이어서 연 상세에서 goBack은 처음 화면으로 간다`, `A → B → A에서 뒤로 가고 앞으로 가도 goBack이 처음 화면으로 간다`, `NoMap이면 지도를 만들지 않는다`

### T3: 탐색

**Consumes:** `useMapFold("explore")`, `ScenePin`, `useFestivals`, `useBasketToggle`, `useLoadMoreContents`

- [ ] **부품.** `ContentBrowser`를 `app/explore/_components/`로 옮기며 나눈다: `useExploreFilter.ts`(주소와 조건. 지금의 하이드레이션·`UrlListener`·`history.replaceState` 규칙과 시험을 그대로 옮긴다), `useExploreList.ts`(받기, 거르기, 펼치기), `ExploreClient.tsx`, `ExploreFilters.tsx`, `FestivalRow.tsx`, `PlaceCard.tsx`, `ExploreStatus.tsx`(실패·없음). `RecommendedCard`, `ContentFilter`는 다른 화면이 쓰지 않게 되면 옮기거나 지운다.
- [ ] **머리와 조건.** 제목은 지역이 있으면 `하동에서 가 볼 곳`, 없으면 `가 볼 곳`. 오른쪽에 `지도 접기`/`지도 펼치기`(768px 이상). 지역은 `전체` + `REGIONS`의 단추 묶음(`aria-pressed`), 검색창 "장소 이름이나 주소로 검색", 종류 칩은 `전체`와 여섯 종류. 종류는 지금처럼 여러 개를 고를 수 있고 `전체`를 누르면 비운다. 1024px 이상에서 머리와 조건이 `top: var(--header-h)`에 붙는다. `ids`가 있으면 `테마로 고른 곳` 칩을 두고 누르면 푼다. 지역을 바꿔도 종류와 검색어는 남는다.
- [ ] **축제 줄.** 지역이 하나이고 종류·검색·`ids`가 없을 때만 `하동 축제`. 옆으로 넘기고, 카드는 상세 링크(이름, 읍·면). 넓은 화면에서는 넘길 것이 있을 때 앞뒤 화살표를 둔다. 받는 동안 자리표시, 없으면 통째로 뺀다.
- [ ] **카드.** 사진, 이름, `문화 · 화개면 · 실내`(지역이 섞이면 `하동 화개면`), `담기`/`담았어요`(`aria-label`은 `가탄마을 담기`처럼 이름을 넣는다). 칸은 폭에 따라 2·3·4열(`@container`). 마우스를 올리거나 초점이 오면 `hover(id)`, 떠나면 `hover(null)`. `data-pin-card={id}`. 지도에서 고르거나 가리킨 카드는 테두리로 강조한다. 핀을 고르면 그 카드까지 펼치고 보이는 곳까지 스크롤한다.
- [ ] **더 받기.** 끝에서 600px 안에 들면 저절로 다음을 받거나 펼친다. 한 번에 하나만 받고, 실패하면 멈춰 `다시 시도`를 보인다. 받는 동안 카드 자리표시와 `role="status"` 한 줄. 다 받으면 `222곳을 모두 봤어요`. 펼친 수는 조건별로 모듈에 기억하고 첫 렌더에서 바로 읽는다(조건이 바뀔 때마다 이펙트로 되돌리던 것은 없앤다. 스크롤 복원이 잘린다). 조건이 있으면 `7곳을 찾았어요`와 `조건 지우기`(지역은 남긴다), 아직 받는 중이면 수를 적지 않는다.
- [ ] **첫 요청 실패.** 서버에서 받지 못했으면(`error`) 오류 문단을 굳히지 말고 씨앗 없이 `ExploreClient`를 그려 브라우저가 다시 받게 한다. 운영에서 다시 만들다 실패하면 지금처럼 던져 앞의 화면을 지킨다. `hooks/useLoadMoreContents.ts`에 첫 요청과 더 받기를 함께 다시 시도하는 `retry()`를 더하고(T3이 고친다) 첫 요청 실패와 더 받기 실패를 구분해 돌려준다.
- [ ] **장면.** `lib/exploreScene.ts`의 `buildExploreScene(...)`: 거른 곳 전부가 작은 핀, 담은 곳은 `isInBasket`, `everydayStore`는 `isFaint`. `fit.key`는 `지역|ids|검색어`. 점은 받은 곳(검색·`ids`가 있으면 끝까지 받은 뒤의 결과, 그 전에는 빈 배열). 검색어는 입력이 멈춘 뒤의 것(400ms)을 쓴다. 종류는 key에 넣지 않는다. 떠날 때 `clearScene("explore")`.
- [ ] **합치기.** `app/contents/(list)/page.tsx`와 `app/dashboard/for-you/page.tsx`는 `redirect()`만 한다. 조건을 옮기는 `lib/exploreHref.ts`의 `toExploreHref(params: Record<string, string | string[] | undefined>): string`를 함께 쓴다(`region`, `cat`, `q`, `ids`. `region`이 없고 `regions`가 아는 지역 하나면 `region`으로. 배열이면 첫 값). 두 파일의 `metadata`(색인하지 않음)는 남긴다(`searchIndexing` 시험이 본다). 두 화면의 `loading.tsx`와 부품, `BrowseMap`, `browse-map.module.css`, `ContentBrowser`를 지운다. `BasketLayout`에서는 `places`와 지도 자리만 뺀다(찜이 계속 쓴다). `searchIndexing`·`sitemap` 시험이 그대로 통과한다.
- [ ] 시험: 옮긴 시험에 더해 `첫 요청이 실패하면 다시 시도한다`, `더 받다 실패해도 카드가 남는다`, `핀을 고르면 접힌 카드까지 펼친다`, `종류를 바꿔도 fit.key가 그대로다`, `지역을 바꿔도 바구니가 그대로다`, `옛 주소가 조건을 지키며 옮겨 간다`

### T4: 장소 상세

**Consumes:** `usePlaceTrail`, `NoMap`, `useMapFold("place")`, `ScenePin.isCurrent/hasName`, `ContentDetail.eventPeriod`, `useBasketToggle`

- [ ] **배치.** 위에서부터: 머리(돌아가기, 찜, 공유), 사진, 종류·`실내` 칩, 이름(`h1`), `하동 화개면`, 소개(3줄, `더 보기`/`접기`), 이용 정보, 위치, 가까운 곳, `하동에서 더 둘러보기`, 방문자 통계. 768px 미만에서는 머리가 사진 위에 투명하게 겹치고 본문이 20px 둥근 모서리로 사진을 덮는다. 아래에 붙은 줄(`data-slot="action-bar"`, 바구니의 것과 같은 방식)에 `바구니에 담기`/`담았어요`와 길찾기 링크(`https://map.kakao.com/link/to/…`, 새 탭). 카드 테두리로 감싸지 않고 제목과 선으로 나눈다. 지금 서버 HTML에 있던 글(지역 페이지 링크, 지역의 다른 콘텐츠 링크 포함)이 빠지지 않는다.
- [ ] **사진.** `scroll-snap`으로 손으로 넘기고, 넓은 화면은 화살표와 키보드 좌우. `1 / 3` 표시. 사진을 누르면 전체 화면으로 크게 본다(`components/ui/dialog.tsx`를 `alert-dialog.tsx`와 같은 방식으로 새로 만든다. T4가 맡는다. `radix-ui`의 Dialog: 초점을 가두고 `Esc`로 닫고 누른 자리로 초점이 돌아온다). 같은 주소의 사진은 한 번만 보인다(http/https만 다른 것 포함). 첫 장만 먼저 받는다(`components/ContentImage.tsx`에 `isFirst` 속성을 더한다. T4가 맡고 기존 쓰임은 그대로다. Next 16의 속성 이름은 문서에서 확인한다). 사진이 없으면 분류 그림.
- [ ] **이용 정보.** 값이 있는 것만 보이고, 하나도 없으면 "이용 정보가 아직 없어요. 가기 전에 확인해 주세요." 축제는 맨 위에 `축제 기간`(`2027년 4월 3일 ~ 4월 5일`), 끝난 축제면 `지난 축제예요`를 덧붙인다. 데이터 출처 줄은 남긴다.
- [ ] **위치.** 주소와 `주소 복사`(결과는 `showNotice`), 768px 미만은 `지도에서 보기`. 좌표가 없으면 지도와 길찾기를 빼고 "정확한 위치 정보가 아직 없어요"라고 적는다.
- [ ] **가까운 곳.** 조회를 `useNearbyContents(id)`로 빼 목록과 장면이 함께 쓴다. 거리 표기는 지금 규칙 그대로. 줄에 올리면 핀이, 핀을 가리키면 줄이 강조된다. 실패하면 `다시 시도` 한 줄.
- [ ] **장면.** 보고 있는 곳(`isCurrent`, `hasName`)과 가까운 곳(`hasName`). `fit.key`는 처음에 `id`(점은 이곳 하나), 가까운 곳을 받으면 `id:near`(점은 전부). 떠날 때 `clearScene("place")`. `ContentMap`은 지운다.
- [ ] **실패와 404.** 상세를 받지 못하면 `PlaceError`(클라이언트, `router.refresh()`로 다시 시도, 돌아가기, `NoMap`)를 보이고 `robots: { index: false }`. `not-found.tsx`를 두어 기존 404 화면과 `NoMap`을 함께 그린다. 응답 404가 그대로인지 `next build` 뒤 `curl -I`로 확인한다. 좌표가 있을 때만 `KakaoMapsPreload`를 남긴다.
- [ ] 시험: 지금 있는 시험을 새 배치에 맞추고 `같은 사진이 두 번 나오지 않는다`, `좌표가 없으면 NoMap`, `축제 기간`, `상세 실패는 색인하지 않는다`, `가까운 곳을 받으면 장면에 더한다`를 더한다.

### T5: 홈

- [ ] **머리.** 검색창(`role="search"`, "장소, 지역 이름으로 검색")과 `HomeViewToggle`. 보내면 앞뒤 공백을 뺀 값이 지역 이름(`하동`, `하동군`, `영주시`)이면 `/explore?region=`, 비었으면 `/explore`, 아니면 `/explore?q=`. 세션을 확인하는 동안의 자리표시도 같은 크기다. 휴대폰은 검색창이 한 줄을 다 쓴다.
- [ ] **이번 주 추천.** 5초마다 넘어간다. 마우스, 초점, 보이지 않는 탭, 동작 줄이기에서는 멈춘다. 화살표·점·손으로 넘기면 그 뒤로는 저절로 넘어가지 않는다. 저절로 넘어갈 때는 낭독하지 않는다. 사진 아래 줄에 점과 `하동에서 더 보기`(`/explore?region=`). 사진은 겹쳐 바뀌며 천천히 커진다. 추천 수가 줄어도 깨지지 않게 번호를 범위 안으로 맞춘다.
- [ ] **추천을 받지 못했을 때.** 한 시간 굳지 않게 `getStaticFirstContents`와 같은 규칙을 쓴다: 다시 만들다 실패하면 던져 앞의 화면을 지키고, 빌드에서는 `canBuildWithoutContents()`일 때만 빈 목록으로 둔다. 묶음이 비면 0페이지에서 다시 고른다. 실패해도 홈을 그린다던 `dashboard/page.test.tsx`의 시험은 이 규칙으로 바꾼다.
- [ ] **질문 입력.** 예시 칩은 입력창을 채우고 초점을 옮긴다(보내지 않는다). 이어 갈 대화가 있으면(`useDamiStore`의 `hydrated`이고 `messages`가 비어 있지 않을 때) 맨 앞에 `담이와 하던 대화 잇기`(→ `/chat`). 빈 채로 보내면 지금처럼 `/chat`으로 간다. 입력창 왼쪽 담이 얼굴은 그대로다. 칩은 입력창 위로 옮긴다.
- [ ] 시험: `지역 이름이면 지역으로`, `아니면 모든 지역에서 찾기`, `손으로 넘기면 저절로 넘어가지 않는다`, `예시 칩은 채우기만 한다`, `이어 갈 대화가 없으면 칩이 없다`, `추천을 받지 못하면 던진다`

### T6: 정리

- [ ] `rg`로 `for-you`, `ContentBrowser`, `BrowseMap`, `ContentMap`, `useBasketMapFold`, "바구니 미리보기", "추천 더 보기"가 남은 곳을 찾아 고친다(FAQ, 탈퇴 안내, 메뉴의 `matchPaths`, `e2e`, 주석, `.agents/docs/client/**`, ADR client 0001·0002의 경로).
- [ ] 쓰지 않는 내보내기와 CSS를 지운다. `bun run lint`, `bunx tsc --noEmit`, `bun run build`가 통과한다.
