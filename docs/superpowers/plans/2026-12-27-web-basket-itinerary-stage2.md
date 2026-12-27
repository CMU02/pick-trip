# 웹 개편 2단계(바구니와 일정) 구현 계획

> **구현하는 에이전트에게:** 자기 작업과 `공통 제약`, `정한 것`, 작업이 쓰는 앞 작업의 `Interfaces`를 읽고 시작한다. 단계는 체크박스로 표시한다. 실행은 Workflow로 하며, 같은 물결의 작업은 병렬로 돈다.

**Goal:** 바구니 한 화면에서 조건과 장소를 모두 정해 바로 일정을 만들고, 저장하기 전에도 일정을 고치며, 그동안 지도가 끊기지 않는다.

**Architecture:** 여행 조건은 이미 있는 "지금 여행"(`damiStore.trip`) 하나만 쓴다. 바구니 화면은 그 값을 고치고, 일정 화면은 만드는 중·미리보기·저장됨 상태를 `itineraryDraftStore`에 두어 다른 화면에 다녀와도 잃지 않는다. 두 화면 모두 `mapStageStore`에 장면을 놓아 1단계의 지도를 이어 쓴다.

**Tech Stack:** Next.js 16 App Router, React 19(React Compiler), Tailwind 4 + CSS Modules, Zustand, React Query, Kakao Maps JS SDK, Vitest + Testing Library, Biome, Bun

**Spec:** `docs/superpowers/specs/2026-12-26-web-map-shell-redesign-design.md`의 `2단계: 바구니와 일정`과 `설계: 공통 틀`

**이슈:** #414

## 공통 제약

- 워크트리 `/Users/choehyeonjun/Project/picktrip-feat-414`에서만 일한다. 경로는 따로 적지 않으면 `client/src/` 기준이다.
- **커밋, 스태시, 브랜치 전환, push를 하지 않는다.** 자기 작업의 `Files`에 없는 파일은 고치지 말고, 꼭 필요하면 보고한다.
- 패키지를 더하지 않는다. `next.config.ts`, `tsconfig.json`, `biome.json`, `package.json`, `.env*`, 서버와 앱 코드는 고치지 않는다.
- 코드를 쓰기 전에 `client/node_modules/next/dist/docs/`의 관련 안내와 `.agents/rules/client/*.md`를 읽는다.
- 지역은 `REGIONS`에서 읽는다. 새 색을 들이지 않는다. 강조는 `--primary`의 선·점·글자와 움직임으로 하고 큰 면을 칠하지 않는다.
- 폭 경계는 768px, 1024px, 1280px이다. 움직임은 `prefers-reduced-motion`을 지킨다. 누르는 것은 좁은 화면에서 44px 이상이다.
- 문구는 해요체다. 주석은 한국어로, 코드에서 읽을 수 없는 까닭만 적는다. 이슈·작업 번호는 적지 않는다.
- `useMemo`, `useCallback`, `memo`를 새로 쓰지 않는다. React Compiler가 맡는다.
- `AppShell`은 `children`을 늘 같은 자리에 둔다.
- 서버가 주지 않은 시각을 지어내지 않는다. 장소 고정(`pinned`)을 잃지 않는다.
- 테스트를 먼저 쓴다. 자기 파일만 돌린다: `cd client && bunx vitest run <파일들>`. 전체 테스트는 통합(Task 8)에서만 돌린다. 이 계획이 바꾸는 동작을 확인하던 테스트만 고치고, 이름과 까닭을 보고한다.
- 테스트에 운영 API, 실제 토큰, 실제 회원 정보를 쓰지 않는다.

## 정한 것

설계가 정하지 않았거나 조사에서 새로 드러난 것이다.

1. **편집한 날의 시각은 비운다.** 서버에는 시각을 다시 계산하는 API가 없고, 웹이 계산하면 이동·운영시간·식사를 반영하지 못한 시각이 된다. 지금 저장한 뒤의 편집과 같은 규칙이다. 빼기를 되돌리면 시각도 돌아온다.
2. **머무는 시간이 줄었다는 알림은 밤 12시를 넘겨 잘린 경우에만 나온다.** 서버는 그 밖에는 정한 시간을 줄이지 않는다.
3. **바구니는 저장할 때 비운다.** 지금은 만들자마자 비워, 저장하기 전에 화면을 떠나면 바구니도 일정도 없다. 저장하면 그 일정을 만들 때 쓴 장소만 뺀다.
4. **우선순위를 정하지 않은 곳은 `가면 좋음`이다.** 앱과 시안의 기본값이다. 지금 웹은 `시간 남으면`으로 보낸다.
5. **시안에 없지만 지금 웹에 있는 선택은 남긴다.** 여행 스타일, AI 추천 장소 더하기, 둘째 날부터의 출발 시각은 `자세히 정하기`에 접어 둔다.
6. **이동수단을 정하지 않았으면 `둘 다 비교`다.** 지금처럼 두 안을 만들어 고르게 한다.
7. **`여기서 출발`은 그곳을 맨 앞(1번)으로 옮기고 출발지로 표시한다.** 다시 누르면 표시만 푼다. 표시한 곳이 있을 때만 `startContentId`를 보낸다.
8. **비로그인으로 `일정 만들기`를 누르면** 지금처럼 예시 일정과 로그인 안내를 보여 준다. 서버는 부르지 않는다.
9. **담이의 답을 기다리는 동안** 다른 화면에서 담기와 조건 바꾸기는 막고 까닭을 알린다(지도의 핀과 같다). 빼기, 우선순위, 머무는 시간은 막지 않는다.
10. 새 대화를 시작하면 바구니에서 정한 날짜와 동행도 비워진다. 지금 여행이 하나뿐이라서이며 앱과 같다.

## Review Focus

설계가 따로 말하지 않았지만 사람이 부딪히기 쉬운 것. 괄호는 테스트를 두는 작업이다.

1. 일정에서 장소 이름을 눌러 상세를 보고 뒤로 가면, 고치던 일정이 그대로 있고 다시 만들지 않는다. (5, 7)
2. 만드는 중에 다른 화면에 갔다 와도 만드는 중이거나 만든 결과가 보인다. 요청은 한 번만 나간다. (5)
3. 지역을 바꿀지 묻는 창이 떠 있을 때 뒤로 가면, 거절로 끝나고 다음 담기가 막히지 않는다. (1)
4. 뺀 뒤 다른 것을 고치고 나서 `되돌리기`를 누르면, 뺀 곳만 돌아오고 그사이 고친 것은 남는다. (1)
5. 정한 머무는 시간을 `기본값`으로 돌리면 서버 바구니의 옛 값이 일정에 쓰이지 않는다. (5)

## 물결

| 물결 | 작업 | 병렬 |
|---|---|---|
| 1 | Task 1 약속(타입, 순수 함수) | 혼자 |
| 2 | Task 2 지도, Task 3 틀, Task 4 한 지역만 담기, Task 5 서버 맞추기와 일정 상태 | 4개 |
| 3 | Task 6 바구니 화면, Task 7 일정 화면 | 2개 |
| 4 | Task 8 통합·문서 | 혼자 |

---

### Task 1: 약속

**Files:**
- Modify: `types/mapScene.ts`, `types/basket.ts`, `types/content.ts`, `services/contentService.ts`(`defaultStayMinutes`를 읽는 것만), `lib/mapRoutes.ts`(+test), `lib/pendingGenerate.ts`, `lib/dami/snapshot.ts`(+test), `lib/dami/guards.ts`(`isStart`는 없거나 `true`), `stores/basketStore.ts`, `stores/damiStore.ts`(`latestBasket`을 옮긴 만큼만), `components/map/MapStage.tsx`(+test. `MapRegionDialog`를 떼는 것만), `components/layout/AppShell.tsx`(`RegionConfirmHost`를 두는 것만. 배치는 Task 3), 옮긴 파일을 import하는 곳(`ChatClient.tsx`, `ItineraryClient.tsx`, `PreGenerateView.tsx` 등. import 경로만)
- Move(+test): `app/chat/_lib/plan.ts` → `lib/dami/plan.ts`, `app/itinerary/_lib/dayStartTime.ts` → `lib/dayStartTime.ts`, `app/chat/_components/parts/DatePart.tsx` → `components/DatePart.tsx`
- Create(+test): `lib/basketEdit.ts`, `lib/itineraryEdit.ts`, `components/layout/RegionConfirmHost.tsx`, `lib/pendingGenerate.test.ts`

주소별 화면은 이 작업에서 바뀌지 않는다. `mapRouteOf`가 새 주소를 알아보게 하는 것은 Task 3이 배치와 함께 한다(이 작업은 `MapRoute` 타입과 `isPageScrolled`만 더한다).

**Interfaces (Produces):**

```ts
// types/mapScene.ts
export interface ScenePin extends LatLng {
  content: Content; number: number | null; isInBasket: boolean; reason?: string;
  key?: string;         // 같은 장소가 두 번 나올 때의 구분. 없으면 content.id
  status?: string;      // 낭독 문구("일정 3번째"). 없으면 지금 문구
  isViewOnly?: true;    // 간단 정보에 담기/빼기를 두지 않는다
}
export const pinKey: (pin: ScenePin) => string; // key ?? content.id
export interface MapScene {
  owner: "chat" | "history" | "basket" | "itinerary";
  pins: ScenePin[];
  fit: { key: string; points: LatLng[] } | null;
  // 길. isRoad가 false면 직선 점선이다.
  line?: { path: LatLng[]; isRoad: boolean } | null;
}
// mapStageStore의 selectedId, hotId는 pinKey 값이다.

// lib/mapRoutes.ts
export type MapRoute = "chat" | "history" | "basket" | "itinerary";
export function isPageScrolled(route: MapRoute): boolean; // basket, itinerary는 true

// types/content.ts: Content.defaultStayMinutes?: number | null
//   목록과 요약(getContentSummaries) 응답에만 있다. 상세와 주변 응답에는 없다
// types/basket.ts
//   BasketItem.isStart?: true
export const DEFAULT_PRIORITY: BasketPriority = "SHOULD";
export const priorityOf: (item: BasketItem) => BasketPriority;
export const BASKET_WAITING: string, BASKET_BUSY: string; // PlacePeek에 있는 두 문구를 옮긴다

// stores/basketStore.ts — 다른 탭이 바꾼 저장값과 맞춘 뒤 돌려준다(damiStore의 latestBasket)
export function latestBasketItems(): BasketItem[];
// 여러 항목을 고치는 곳은 모두 save(고친 latestBasketItems())로 저장한다. isStart를 위한 동작은 따로 두지 않는다

// components/layout/RegionConfirmHost.tsx — AppShell이 모든 화면에 하나 둔다
export function RegionConfirmHost(): React.ReactElement | null;

// lib/basketEdit.ts
export const STAY_MIN = 10, STAY_MAX = 480, STAY_STEP = 10;
export function shownStay(item: BasketItem, defaultMinutes?: number | null): number; // 정한 값 ?? 기본값 ?? 60
export function stepStay(shown: number, dir: 1 | -1): number; // 10분 단위로 맞추고 범위에서 멈춘다. 37 → +는 40, -는 30
export function markStart(items: BasketItem[], id: string): BasketItem[]; // 맨 앞으로 옮기고 하나만 표시. 이미 표시된 곳이면 표시만 푼다
export function swapPlace(items: BasketItem[], id: string, next: Content): BasketItem[]; // 자리·우선순위·출발 표시는 잇고 머무는 시간은 비운다
export function putBack(items: BasketItem[], removed: BasketItem, index: number): BasketItem[]; // 이미 있거나 지역이 다르면 그대로

// lib/itineraryEdit.ts — 모두 새 Day[]를 준다. 바뀐 날은 clearDaySchedule을 거친다(고정 토글만 예외)
export function moveItem(days: Day[], dayId: string, itemId: string, dir: "up" | "down"): Day[];
export function removeItem(days: Day[], dayId: string, itemId: string): Day[];
export function togglePinned(days: Day[], dayId: string, itemId: string): Day[];
export function replaceItem(days: Day[], dayId: string, itemId: string, next: Content): Day[];
export function addItem(days: Day[], dayId: string, content: Content, itemId: string): Day[]; // 그날 맨 뒤
// before는 빼기 직전, after는 뺀 직후. 지금 days가 after와 같은 참조면 before를, 아니면 그 장소만 dayIndex와 순서로 찾아 넣는다
export function undoRemove(days: Day[], removal: { before: Day[]; after: Day[]; dayId: string; itemId: string }): Day[];
// 끝 시각이 23:59이고 정한 시간보다 짧은 곳. 시작도 23:59면 머무는 시간은 0이다(stayMinutes는 null을 준다)
export function clippedStays(days: Day[], wanted: Record<string, number>): { title: string; lostMinutes: number }[];

// lib/pendingGenerate.ts — 저장소가 막혀 있어도 이 탭 안에서는 동작한다(모듈 변수에도 둔다)
export function savePendingGenerateOptions(options: ItineraryGenerateRequest): void;
export function hasPendingGenerate(): boolean;
// PENDING_GENERATE_OPTIONS_KEY는 Task 7이 끝날 때까지 남긴다
export function takePendingGenerate(): ItineraryGenerateRequest | null; // 읽고 지운다. 깨졌으면 {travelModes: ALL_TRAVEL_MODES}

// lib/dami/plan.ts — planOptions가 바구니의 isStart를 startContentId로 싣고, 더 정한 것을 받는다
export interface PlanExtras { mode?: ItineraryGenerateMode; laterStartTimes?: (string | null)[] } // [0]이 2일차
export function planOptions(snapshot: DamiSnapshot, extras?: PlanExtras): ItineraryGenerateRequest;
```

`sameSnapshot`은 `isStart`도 견준다. `diffSnapshots`의 우선순위는 `priorityOf`로 비교한다(우선순위가 `정하지 않음`이던 기존 테스트의 기대값이 `가면 좋음`으로 바뀐다).

`RegionConfirmHost`는 `regionConfirm`을 어느 화면에서든 띄운다. 창을 **연 때의 주소**를 기억해 두고 주소(`pathname`)가 그와 달라지면 거절로 끝낸다. 담이의 답이 지역을 바꾸려는 것(`isMoving`)은 `/chat`과 `/chat/history`가 아니면 지금처럼 바로 거절한다.

- [ ] 실패하는 테스트를 쓴다: `/explore`에서도 지역 확인 창이 뜬다, 떠 있는 채로 주소가 바뀌면 `false`로 답한다, 주소가 바뀐 직후 새로 뜬 창은 닫히지 않는다, `/explore`에서 `isMoving`이면 바로 거절한다, `stepStay` 경계(37, 10, 480), `markStart`의 옮기기·풀기·하나만, `swapPlace`가 자리를 지키고 시간을 비움, `putBack`이 다른 지역에는 넣지 않음, `undoRemove` 두 경우(그대로일 때 시각까지, 그사이 고쳤을 때 그 장소만), `replaceItem`이 `pinned`를 지킴, `clippedStays`가 21:00~23:59(정한 값 240)와 23:59~23:59(정한 값 60, 60분 줄어듦)는 잡고 09:00~10:00(정한 값 60)은 잡지 않음, `takePendingGenerate`가 두 번째에는 null, `planOptions`가 `dayStartTimes`를 `[첫째 날, ...laterStartTimes]`로 만들고 모두 비었으면 싣지 않음
- [ ] 구현한다. `bunx tsc --noEmit`, `bunx vitest run src/lib src/stores src/components src/app/chat src/app/itinerary src/services/contentService.test.ts` 통과

### Task 2: 지도가 길과 일정 핀을 그린다

**Files:**
- Modify: `components/map/MapStage.tsx`, `components/map/pinLayer.ts`, `components/map/map-stage.module.css`와 각 테스트, `app/itinerary/_components/ItineraryMap.tsx`(`lineColor`를 옮긴 만큼만), 필요하면 `test/kakaoMapMock.ts`
- Create: `lib/mapLine.ts`(`lineColor()`를 옮긴다)

**Interfaces:** Consumes Task 1의 `pinKey`, `MapScene.line`. 간단 정보(`PlacePeek`)의 안쪽은 Task 4가 맡는다.

- 길은 핀 아래에 `Polyline` 하나로 그린다. 두께 5, 불투명도 0.9, 색은 `ItineraryMap`의 `lineColor()`와 같은 토큰, `isRoad`면 실선, 아니면 `shortdash`. 경로 내용이 같으면 다시 만들지 않는다. 장면이 바뀌거나 `line`이 없으면 지운다.
- 핀 목록, 강조, 고르기, 포커스의 열쇠를 모두 `pinKey`로 바꾼다.
- 화면 아래에 붙는 간단 정보(`dockedPeek`)와 확대 버튼은 지도 높이가 280px쯤일 때도 서로 가리지 않아야 한다. 낮으면 간단 정보를 가로로 납작하게 하거나 확대 버튼을 감춘다.
- 카카오 로고를 안전 영역 위로 올리는 규칙은 지도가 화면 아래 끝에 닿는 모든 경우에 적용한다.
- 지도는 길이 생기거나 바뀌어도 움직이지 않는다. `fit.key`가 바뀔 때만 맞춘다.

- [ ] 실패하는 테스트: 같은 `content.id`에 `key`가 다른 핀 둘이 모두 그려진다, 길의 실선/점선, 같은 경로로 장면을 다시 놓아도 `Polyline`을 새로 만들지 않는다, 장면을 바꾸면 앞 길이 지워진다, `status`가 낭독 문구에 쓰인다
- [ ] 구현하고 `bunx vitest run src/components/map` 통과

### Task 3: 틀이 바구니와 일정에 지도를 둔다

**Files:**
- Modify: `lib/mapRoutes.ts`(두 주소를 더한다. 정확히 맞을 때만), `components/layout/AppShell.tsx`, `components/layout/shell.module.css`, `components/layout/Header.tsx`, `app/globals.css`, `lib/memberHint.ts`와 각 테스트
- Create: `hooks/useBasketMapFold.ts`(+test)

**Interfaces (Produces):**

```ts
// hooks/useBasketMapFold.ts — 768px 이상에서 고른 것만 localStorage "pick-trip:basket-map"에 남긴다
export function useBasketMapFold(): { isFolded: boolean; toggle(): void };
```

- `/basket`과 `/itinerary`는 **문서 전체가 스크롤된다.** `data-map-route`와 함께 `data-scroll="page"`를 붙이고, 1단계의 겹침 배치(`position: absolute`, `overflow: hidden`)는 `data-scroll="inside"`인 `/chat`, `/chat/history`에만 적용한다. `globals.css`의 `:has([data-map-route])` 규칙(스크롤바 자리, `--header-h: 0`)도 `inside`로 좁힌다. 로그인한 좁은 화면의 위쪽 줄(`MemberTopBar`)은 두 새 화면에서 지금처럼 보인다. 지금 조건 `!mapRoute`를 `inside`가 아닐 때로 바꾼다.
- 1024px 이상: 왼쪽 열 너비는 `/basket` `clamp(400px, 43vw, 620px)`, `/itinerary` `clamp(380px, 36vw, 520px)`. 지도는 `position: sticky; top: var(--header-h); align-self: flex-start`이고 높이는 `calc(100dvh - var(--header-h))`다. `page`에서는 조상 어디에도 `overflow: hidden`을 두지 않는다. 푸터는 왼쪽 열 끝에 있다.
- 1024px 미만: 지도가 위(보이는 차례만 `order`로 올리고 DOM 순서는 본문이 먼저), `sticky`로 헤더 아래에 붙어 있고 본문이 그 밑으로 지나간다. 지도가 본문보다 위에 그려진다. 지도 높이는 `--map-h` 하나로 두고, 남은 높이(`100svh - --header-h - --tabbar-h`)의 42%, 768px 미만의 일정은 38%다. 주소창이 접힐 때마다 크기가 바뀌지 않게 `svh`를 쓴다. 본문의 위쪽 모서리는 첫 위치에서만 둥글게 겹친다. 높이가 560px 이하이면 지도를 붙이지 않고 본문과 함께 흘려보낸다. 포커스와 `scrollIntoView`가 가려지지 않게 `scroll-padding-top`은 `--header-h + --map-h`, `scroll-padding-bottom`은 하단 탭과 아래 버튼 줄만큼 둔다.
- 바구니의 지도 접기: 고른 것이 없으면 1024px 미만은 접힘, 이상은 펼침이다. 768px 미만은 늘 접힌 채 시작하고 `지도 보기`를 누르면 지도가 남은 높이를 모두 쓰고 문서가 스크롤되지 않는다. 본문은 언마운트하지 않고 감추기만 한다. 감추면 브라우저가 스크롤을 0으로 자르므로 `window.scrollY`를 기억했다가 `목록 보기`에서 되돌린다. 열어 둔 달력도 그대로다. 돌아오는 버튼은 지도 위에 있다. 접으면 본문이 가운데 최대 760px이다. 첫 그림이 흔들리지 않게 `PRE_PAINT_SCRIPT`가 `html[data-basket-map]`을 남긴다.
- 접힌 동안 `MapStage`는 `isVisible={false}`다. 접힌 채로 들어온 화면에서는 `MapStage`를 마운트하지 않는다(`hasShownMap`을 지도가 보일 때만 켠다). 마운트하면 보이지 않아도 SDK를 받는다.
- `data-panel`은 `/chat`에서만 `mapStageStore.panel`을 쓰고 `/chat/history`는 `open`, 두 새 화면은 붙이지 않는다. 대화를 접어 둔 상태가 다른 화면의 알림 자리를 바꾸지 않게 한다.
- 알림은 두 화면의 아래 버튼 줄(`data-slot="action-bar"`)을 비킨다.
- `Header`의 "폭을 다 쓰고 고정하지 않는다"는 `inside`에만 적용한다.

- [ ] 실패하는 테스트: `/chat → /basket → /itinerary → /contents/1 → /itinerary`를 오가도 `children`이 한 번만 마운트되고 `MapStage`도 하나다, 두 새 주소에 푸터가 있다, `/basket`에서 접으면 `MapStage`가 감춰지고 다시 열면 같은 지도다, 접힌 채로 들어오면 `MapStage`가 마운트되지 않는다, 저장된 접힘이 첫 그림의 속성에 나온다, 로그인한 좁은 화면의 `/basket`에 위쪽 줄이 있고 `/chat`에는 없다, `mapRouteOf("/basket/x") === null`
- [ ] 구현하고 `bunx vitest run src/components/layout src/hooks/useBasketMapFold.test.ts src/lib` 통과

### Task 4: 어디서나 한 지역만 담는다

**Files:**
- Modify: `stores/damiStore.ts`, `components/map/RegionDialog.tsx`, `components/map/PlacePeek.tsx`, `components/layout/RegionConfirmHost.test.tsx`(`keepCount`를 더하는 것만), `components/ContentCardActions.tsx`, `app/contents/[id]/_components/ContentDetailView.tsx`, `app/contents/[id]/_components/NearbyContents.tsx`와 각 테스트
- Create: `hooks/useBasketToggle.ts`(+test)

**Interfaces (Produces):**

```ts
// hooks/useBasketToggle.ts
export function useBasketToggle(content: Content): {
  inBasket: boolean;
  canAdd: boolean;     // content.region이 REGIONS에 있다
  isBlocked: boolean;  // 담을 수 없는 동안. 빼기에는 해당 없다
  toggle(): Promise<void>; // 결과를 showNotice로 알린다
};
// stores/damiStore.ts
//   regionConfirm: { region: Region; dropCount: number; keepCount: number } | null
//   changeConditions(steps, options?: { isQuiet?: boolean }): 대화가 아닌 화면은 isQuiet로 불러 실패해도 말풍선을 남기지 않는다
//   prepareRegion(region, options?: { isQuiet?: boolean }): 위와 같다
```

- 확인 창 문구: 남는 곳이 없으면 제목 `바구니를 비우고 {지역}로 바꿀까요?`, 버튼 `비우고 바꾸기`. 남는 곳이 있으면 제목 `{지역}만 남길까요?`, 버튼 `{지역}만 남기기`. 본문은 `한 여행에는 한 지역만 담을 수 있어요. 다른 지역에서 담은 {n}곳은 바구니에서 빠져요.`, 그만두기는 `그대로 두기`다. 조사(로/으로)는 `withRo`를 쓴다.
- 빼기는 `pending`이어도 바로 된다. `damiStore.toggleBasket`에서 빼는 경우를 `begin()` 앞으로 옮긴다. `changeTrip`은 기다린 뒤마다 바구니를 다시 읽지만, 담이의 답이 이미 담겨 있던 곳을 또 담으라고 했으면 그사이 뺀 곳이 다시 담긴다. 담이에게 요청을 보낸 때의 바구니 id를 기억해, 그때 있었는데 적용할 때 없는 곳은 `addPlaces`에서 뺀다. 지역 확인 창이 뜨지 않는 답에도 적용한다.
- `PlacePeek`도 이 훅을 쓴다. `isViewOnly`인 핀에는 `자세히 보기`만 둔다.
- 바구니가 준비되기 전(`hydrated === false`)이거나 `damiStore`가 아직 누구의 것인지 모를 때 누르면, 담지 않고 `BASKET_BUSY`를 알린다. 주인이 정해지기 전에 여행 지역을 저장하면 다른 회원의 여행에 섞인다.
- 담기 버튼은 막혀도 `disabled`로 끄지 않고 `aria-disabled`로 흐리게만 한다.

- [ ] 실패하는 테스트: 하동을 담은 채 탐색 카드에서 영주를 담으면 묻고, 거절하면 바구니와 여행 지역이 그대로다. 받아들이면 영주 한 곳만 남는다. 같은 지역은 묻지 않는다. 답을 기다리는 동안 담기는 막히고 빼기는 된다. 답을 기다리는 동안 뺀 곳은 그 답이 담으라고 해도 돌아오지 않는다. `isViewOnly`면 담기 버튼이 없다. 상세와 근처 장소에서도 같다. 두 가지 확인 창 문구
- [ ] 구현하고 `bunx vitest run src/stores/damiStore.test.ts src/hooks/useBasketToggle.test.tsx src/components "src/app/contents"` 통과

### Task 5: 서버 바구니 맞추기와 일정 상태

**Files:**
- Modify: `services/basketService.ts`(+test), `hooks/useAuth.tsx`(+test. 초기화 호출만), `app/itinerary/_components/ItineraryClient.tsx`(옮긴 함수의 import만)
- Create(+test): `lib/basketSync.ts`, `stores/itineraryDraftStore.ts`, `hooks/useGenerateItinerary.ts`, `lib/itineraryVariants.ts`(`ItineraryClient.tsx`의 `activeVariantOf`, 제안 적용, `buildLoginPreviewItinerary`와 `CongestionSuggestions.tsx`의 `suggestionKey`를 옮긴다. `CongestionSuggestions.tsx`와 그 테스트는 import만 고친다)

**Interfaces (Produces):**

```ts
// services/basketService.ts
export function updateBasketItem(itemId: string,
  patch: { priority?: ServerBasketPriority; desiredStayMinutes?: number }, token?: string): Promise<BasketItemResponse>;

// lib/basketSync.ts — 차례로 부른다. 하나라도 실패하면 던진다
export function syncBasket(conditions: UpdateBasketConditionsRequest, items: BasketItem[], token: string): Promise<void>;

// stores/itineraryDraftStore.ts
export interface DraftRequest {
  region: Region; startDate: string; nights: number; companions: CompanionCondition[];
  options: ItineraryGenerateRequest; items: BasketItem[]; // 만들 때의 바구니
}
export type DraftPhase =
  | { status: "idle" } | { status: "loading" }
  | { status: "preview"; data: ItineraryGenerateResponse; error?: ParsedApiError }
  | { status: "loginPreview"; data: ItineraryGenerateResponse }
  | { status: "saving"; data: ItineraryGenerateResponse }
  | { status: "saved"; data: ItineraryResponse }
  | { status: "error"; error: ParsedApiError };
interface ItineraryDraftState {
  phase: DraftPhase; request: DraftRequest | null;
  turn: number;                         // start와 reset이 올린다. saveChanges는 보낼 때의 값을 기억한다
  variantIndex: number | null;          // 안이 여럿이고 아직 고르지 않았으면 null
  edited: Record<number, Day[]>;        // 안마다 고친 일정
  savedEdit: Day[] | null;              // 저장한 뒤 고치고 아직 저장하지 않은 일정
  acceptedSuggestions: string[];
  selectedDay: number;
  start(request: DraftRequest): number; // loading으로 바꾸고 차례 번호를 준다
  finish(turn: number, phase: DraftPhase): void; // 그사이 새로 시작했거나 비웠으면 버린다
  chooseVariant(index: number): void; selectDay(index: number): void;
  edit(change: (days: Day[]) => Day[]): void; // 저장 전에는 edited, 저장 뒤에는 savedEdit을 고친다
  acceptSuggestion(s: ItinerarySuggestion): void; // 지금 draftDays에서 두 곳을 맞바꾼다. 하나라도 없으면 제안만 감춘다
  beginSave(): { turn: number; data: ItineraryGenerateResponse } | null;
  replaceSaved(turn: number, data: ItineraryResponse): boolean; // 차례가 지났으면 false
  reset(): void;
}
export function draftDays(state: ItineraryDraftState): Day[]; // 고친 것 ?? 고른 안이나 저장한 일정의 days

// hooks/useGenerateItinerary.ts
export function useGenerateItinerary(): {
  generate(request: DraftRequest): void; // 비로그인이면 서버를 부르지 않고 loginPreview
  save(title: string): Promise<ItineraryResponse | null>;       // POST
  saveChanges(): Promise<ItineraryResponse | null>;             // PATCH. 성공하면 replaceSaved로 맞춘다
  isSavingChanges: boolean; saveError: ParsedApiError | null;
};
// useItineraryEditor를 대신한다. 옛 훅은 Task 7이 지운다
```

`syncBasket`의 규칙: ① 조건 PUT ② GET ③ 바구니에 없는 항목 DELETE ④ **서버에는 머무는 시간이 있고 바구니에는 없으면** DELETE 뒤 POST(서버는 null을 "그대로 둠"으로 읽는다) ⑤ 그 밖에 있는 항목은 우선순위와 머무는 시간을 `?? null`로 맞춰 견주고 바뀐 것만 한 번의 PATCH ⑥ 없는 항목 POST. `BASKET_ITEM_DUPLICATE`는 지금처럼 넘어간다.

- 요청의 성공·실패는 React Query의 콜백에 맡기지 않고, 보통의 `async` 함수에서 `await` 뒤에 `useItineraryDraftStore.getState().finish(turn, …)`로 적는다. 화면이 사라져도 결과가 남아야 한다.
- 생성에 성공해도 바구니를 비우지 않는다. 저장에 성공하면 `latestBasketItems()`에서 `request.items`의 장소만 빼고 한 번에 저장한다. 그사이 새로 담은 곳은 다른 탭에서 담았더라도 남긴다.
- 처음부터 비로그인이었든 중간에 로그인이 풀렸든(`AUTH_REQUIRED`) 예시(`loginPreview`)를 보인다. 이때 요청을 다시 남기지 않는다. 남기면 상세에 다녀오기만 해도 다시 만든다. `로그인하고 일정 만들기`를 누를 때 `savePendingGenerateOptions(request.options)`를 부른다(Task 7).
- 저장과 고친 것 저장도 만들기와 같은 차례 번호를 쓴다. 그사이 로그아웃했거나 새로 만들었으면 늦게 온 응답은 화면에도 바구니에도 반영하지 않는다.
- 로그아웃, 다른 탭의 로그아웃, 탈퇴, 다른 회원 로그인에서 `reset()`을 부른다. 자리는 `releaseMember`와 `dropPreviousMember` 두 곳이다. 비로그인에서 로그인할 때는 부르지 않는다.
- 저장할 때 `order`는 배열 순서로 다시 매긴다.

- [ ] 실패하는 테스트: 서버에 있는 항목의 우선순위를 바꾸면 PATCH가 바뀐 필드만 담아 한 번 나간다(#414의 버그), 바뀐 것이 없으면 나가지 않는다, 기본값으로 돌린 항목은 우선순위까지 바뀌었어도 PATCH 없이 DELETE 다음 POST(`desiredStayMinutes` 없음)다, 순서를 고친 뒤 혼잡 제안을 받아들이면 둘 다 남는다, 중간에 실패하면 생성을 부르지 않는다, 만드는 동안 화면이 사라져도 결과가 남는다, `reset` 뒤에 온 늦은 결과는 버린다, 저장하면 쓴 장소만 바구니에서 빠진다, 비로그인은 요청이 0건이다, 로그아웃하면 비워진다
- [ ] 구현하고 자기 테스트와 `src/hooks/useAuth.test.tsx`, `src/app/itinerary` 통과

### Task 6: 바구니 화면

**Files:**
- Modify: `app/basket/page.tsx`, `app/basket/_components/BasketPageClient.tsx`, `BasketRow.tsx`(+test), `app/select/conditions/page.tsx`, `app/contents/(list)/page.tsx`, `app/contents/_components/ContentGrid.tsx`, `app/dashboard/for-you/_components/ForYouGrid.tsx`, `app/favorites/_components/FavoritesClient.tsx`, `components/{BasketLayout,BasketPanel,BasketDrawer,BasketItems,ContentBrowser}.tsx`(`generateHref`를 없애는 것만), `components/layout/Footer.tsx`와 링크를 확인하던 테스트
- Create: `app/basket/_components/{TripConditions,StayStepper,MoreOptions,MixedRegions}.tsx`, `app/basket/_lib/{basketScene,similarPlace}.ts`, `hooks/useStayDefaults.ts`, `stores/planExtrasStore.ts`와 각 테스트
- Delete: `app/select/conditions/_components/*`(테스트 포함)

**화면(위에서 아래로):**
1. 머리: `{지역} 바구니`와 담은 수, `지도 접기`/`지도 보기`, `전체 비우기`(되돌리기 알림)
2. 저장하지 않은 일정이 있으면 `저장하지 않은 일정이 있어요`와 `이어 보기`(`/itinerary`)
3. 여러 지역이 담겨 있으면 `MixedRegions`: 어느 지역으로 갈지 지역마다 버튼 하나(담은 수 포함). 누르면 `prepareRegion(region, { isQuiet: true })`
4. 여행 조건: 날짜(누르면 그 자리에서 `DatePart`가 열린다), 누구와(하나만, 다시 누르면 해제. 담이에게 말로 전한 동행이 있으면 그 말을 칩으로 보이고 누르면 뺀다), 이동수단(`자동차`/`대중교통`/`둘 다 비교`), 첫째 날 출발(30분 단위, 05:00~18:00, 정하지 않으면 09:00). 고칠 때마다 `changeConditions(steps, { isQuiet: true })`
5. `자세히 정하기`(접힘): 여행 스타일(여러 개), AI 추천 장소도 넣기, 둘째 날부터의 출발 시각. 스타일은 지금 여행에, 나머지는 `planExtrasStore`(메모리)에 둔다. 둘째 날부터의 출발 시각은 정할 때의 지역·날짜와 함께 두고, 지금 여행과 다르면 없는 것으로 친다. 담이가 날짜를 바꾸거나 새 대화를 시작해도 옛 시각이 실리지 않는다
6. 담은 곳: 번호, 사진, 이름, 분류, 찜, 빼기(되돌리기 알림) / 우선순위, 머무는 시간 10분 단위(정하지 않았으면 `기본`이라고 함께 적고, 정했으면 `기본값으로`), `비슷한 곳으로`, `여기서 출발`
7. `더 담기`, 아래에 붙은 `일정 만들기`와 그 위 한 줄(`3곳 · 1월 9일부터 1박 2일`)

- 기본 머무는 시간은 상세나 주변에서 담은 장소에는 없다. `useStayDefaults(items)`가 없는 것만 `getContentSummaries`로 한 번에 묻는다. 받기 전이나 실패하면 숫자 대신 `기본`이라고만 적고, 그때 누르면 60분에서 시작한다.
- 아래 버튼 줄은 `data-slot="action-bar"`를 쓴다.
- 빈 바구니에도 여행 조건은 보인다. 목록 자리에는 `아직 담은 곳이 없어요`, `탐색에서 담기`, `담이에게 추천받기`를 둔다.
- `일정 만들기`는 늘 누를 수 있다. 모자라면 까닭을 버튼 위에 `role="alert"`로 적고 그 자리로 포커스를 옮긴다. 차례: 여러 지역 → `어느 지역으로 갈지 먼저 골라 주세요`, 두 곳 미만 → `두 곳부터 담으면 일정을 만들 수 있어요`, 날짜 없음 → `떠나는 날을 골라 주세요`(달력을 연다), 지난 날짜도 날짜 없음과 같다. 갖췄으면 `savePendingGenerateOptions(planOptions(...))` 뒤 `planHref`로 간다. 이때 앞의 일정 상태는 `reset()`한다.
- `비슷한 곳으로`: `getNearbyContents(id, { radiusKm: 20, size: 30 })`에서 같은 지역·같은 분류이고 바구니에 없는 가장 가까운 곳. 없거나 위치를 모르면 `getContents`의 같은 지역에서 같은 분류. 이번에 이미 바꿔 나온 곳은 다시 고르지 않는다. 바꾸면 `{새 이름}으로 바꿨어요`와 `되돌리기`, 없으면 `바꿀 만한 곳이 없어요`, 실패하면 `잠시 뒤에 다시 눌러 주세요`. 축제에는 버튼을 두지 않는다. 찾는 동안 그 줄만 기다리는 표시를 하고 다시 눌러도 또 찾지 않는다. 결과가 오면 `latestBasketItems()`에서 다시 본다: 그 장소가 이미 없거나, 새 장소가 그사이 담겼으면 버린다.
- 장면: 담은 순서의 번호 핀(좌표 없는 곳도 번호는 차지한다), `fit.key`는 담은 장소의 id 목록이다. 우선순위나 시간을 바꿔도 지도가 움직이지 않는다. 카드와 핀의 강조가 서로 이어진다.
- `/select/conditions`는 `redirect("/basket")`이다. 이 주소로 가던 링크는 모두 `/basket`으로 바꾼다. 탐색 화면의 `조건 바꾸기`는 `여행 조건 정하기`로 적는다. 탐색 옆 바구니 칸은 `generateHref`가 없을 때의 지금 동작(바구니 화면으로 보내기) 하나만 남긴다.
- 페이지에 `KakaoMapsPreload`를 두지 않는다. 서버는 폭과 접은 상태를 몰라 필요 없는 화면에서도 받게 된다.

- [ ] 실패하는 테스트: 위 막힘 차례 네 가지와 포커스, 갖췄을 때 넘기는 주소와 옵션(출발지·출발 시각·AUGMENT 포함), 날짜를 고르면 `trip`에 저장된다, 담이와 정한 조건이 그대로 보인다, 여러 지역에서 하나를 고르면 나머지만 빠진다, 되돌리기가 제자리로 돌린다, 비슷한 곳의 고르는 차례와 세 문구, 찾는 사이 전체를 비우면 아무것도 담기지 않는다, 상세에서 담은 관광지의 기본 시간이 120분으로 나오고 `+`를 누르면 130분이 된다, 담이가 날짜를 바꾸면 둘째 날 출발 시각이 실리지 않는다, 우선순위를 바꿔도 `fit.key`가 같다, `/select/conditions`가 `/basket`으로 간다
- [ ] 구현하고 자기 테스트 통과

### Task 7: 일정 화면

**Files:**
- Modify: `app/itinerary/page.tsx`, `app/itinerary/loading.tsx`, `app/itinerary/_components/{ItineraryClient,ItineraryResult,DayCard,PlaceItem,AdjustmentsNotice}.tsx`와 테스트, `hooks/useItineraryMapData.ts`(+test. 길찾기를 늦추는 것만), `app/chat/_components/ChatClient.tsx`(`savePendingGenerateOptions`와 `reset()`을 일정이나 로그인 화면으로 옮기기 직전에만 부른다. 로그인 안내 말풍선만 띄울 때는 둘 다 부르지 않는다), `lib/pendingGenerate.ts`(쓰지 않게 된 export 정리)
- Create: `app/itinerary/_components/{DraftView,SavedView,PlacePicker,GenerateFailed}.tsx`, `app/itinerary/_lib/itineraryScene.ts`와 각 테스트
- Delete: `PreGenerateView.tsx`, `AlternativePlacePicker.tsx`(`PlacePicker`가 대신한다), `hooks/useItineraryEditor.ts`와 각 테스트

**들어왔을 때의 차례:** ① `hasPendingGenerate()`이고 로그인 확인과 바구니 읽기가 끝났으면 먼저 `takePendingGenerate()`로 꺼내 지운다. 그다음 바구니가 두 곳 미만이거나 주소에 지역·날짜가 없으면 `/basket`으로 보내고, 아니면 한 번만 만든다. 확인이 끝나기 전에는 기다리는 화면을 보인다. ② 아니면 `itineraryDraftStore`에 있는 것을 보여 준다. ③ 둘 다 아니면 `router.replace("/basket")`. `resume=1`은 주소에 남아도 만드는 까닭이 되지 않는다. 그래서 새로고침이나 뒤로 가기로 다시 만들지 않는다.

- **저장 전(`DraftView`):** 순서 바꾸기, 빼기, 고정, 다른 곳으로 바꾸기, `장소 더하기`를 저장한 뒤와 똑같이 쓴다. AI가 더한 곳도 같은 빼기를 쓴다. 아래 버튼은 `다시 만들기`(바구니로 돌아간다) / `공유` / `저장하기`. `공유`를 누르면 `저장하면 공유 링크를 만들 수 있어요`와 `저장` 버튼이 있는 알림이 뜬다. 저장 실패 안내와 일정명 입력은 지금 그대로다.
- **저장 후(`SavedView`):** 지금 기능에 `장소 더하기`와 되돌리기를 더한다. 고치던 것은 `savedEdit`에 있어 상세에 다녀와도 남는다.
- **장소 이름은 상세로 가는 링크다.** 지금은 글자뿐이다. 두 화면과 저장한 일정, 공유 화면이 같은 줄을 쓰므로 모두 링크가 된다.
- **빼기:** 두 번 눌러 확인하던 것을 바로 빼고 `{이름을} 뺐어요`와 `되돌리기`를 띄우는 것으로 바꾼다. 그날의 마지막 곳도 뺄 수 있고, 빈 날에는 `장소 더하기`를 크게 보인다. 저장은 막고 `{n}일차에 장소를 더하면 저장할 수 있어요`라고 적는다.
- **시각:** 고친 날은 시각을 비우고 그 날 제목 아래에 `순서를 바꾼 날은 도착 시각을 비워 두었어요`라고 한 번 적는다. 총 이동 시간은 숫자 대신 지금의 안내를 둔다.
- **잘린 시간:** `clippedStays`가 있으면 `AdjustmentsNotice`에 `밤 12시를 넘겨서 {이름}에 머무는 시간이 {n}분 줄었어요`를 더한다.
- **`PlacePicker`:** `{ title, actionLabel, region, near: string | null, category?, excludeIds, onSelect, onClose }`. 처음에는 `near` 주변 20km의 같은 지역 장소(바꾸기면 같은 분류가 먼저), 없으면 그 지역 목록. 검색창에 쓰면 `useRegionPlaces(region)`로 받은 그 지역의 모든 장소에서 이름으로 찾는다. 다 받기 전이면 `더 찾는 중이에요`를 함께 보인다. 이미 일정에 있는 곳은 뺀다. 불러오는 중·실패(`다시 시도`)·없음을 나눠 보이고, 닫으면 연 버튼으로 포커스를 돌린다.
- **장면:** 고른 날의 번호 핀(목록과 같은 `toRoutePoints`의 번호, `key`는 `itemId`, `isViewOnly`)과 그날의 길. `fit.key`는 날과 그날 장소의 id 묶음(순서와 무관)이라 순서만 바꿀 때는 지도가 움직이지 않는다. 만드는 중과 안을 고르는 동안, 예시를 만들기 전에는 바구니의 핀을 그대로 보여 준다. 핀을 고르면 그 줄이 보이는 곳까지 스크롤되고, 줄에 마우스를 올리거나 포커스를 두면 핀이 강조된다.
- `ItineraryClient`의 자기 지도(`DayMapPanel`)는 없앤다. `/share/[id]`와 `/itineraries`가 쓰는 `ItineraryResult`의 단독 지도는 그대로다.
- 길찾기(`/api/directions`)는 편집을 멈추고 600ms 뒤에 부른다. 그동안은 점선이다. 처음 열 때는 늦추지 않는다.

- [ ] 실패하는 테스트: 들어왔을 때의 세 차례, 조건이 모자라 바구니로 보낸 뒤 다시 들어와도 만들지 않음, 비로그인 예시에서 로그인하고 돌아오면 같은 옵션으로 만듦, 예시에서 상세에 다녀오면 다시 만들지 않음, `resume=1`만 있을 때 만들지 않음, 상세에 다녀와도 저장 전과 후 모두 고친 순서가 남고 생성 요청이 1건, 저장 전 순서 바꾸기·빼기·되돌리기·더하기가 저장 요청의 `days`에 그대로 실림(`pinned`와 고치지 않은 날의 시각 포함), 되돌리면 시각도 돌아옴, 빈 날이면 저장이 막히고 장소를 더하면 풀림, 저장 전 공유 안내, 카드와 핀의 번호가 같음(서버의 `order`가 1부터일 때도), 순서만 바꾸면 `fit.key`가 같음, 비로그인 예시, 만들기 실패 뒤 `다시 시도`와 `바구니로 돌아가기`
- [ ] 구현하고 `bunx vitest run src/app/itinerary src/app/itineraries src/app/share src/app/chat` 통과

### Task 8: 통합과 문서

**Files:**
- Modify: `docs/adr/client/0002-one-map-in-app-shell.md`(지도를 쓰는 주소, 문서 스크롤, 길), `.agents/rules/client/file-structure.md`, `.agents/docs/product/key-usage-flow.md`, 설계 문서의 `제안한 것`에 `정한 것` 1~7
- Test: 전체

- [ ] `bunx tsc --noEmit`, `bun run lint`, `bun run test`, `bun run build` 통과. 쓰는 곳이 없어진 코드(`STAY_MINUTES_OPTIONS`, `RegionSelect`의 바구니 사용 등)를 지운다
- [ ] 시험용 API와 실제 카카오 지도로 1440·1180·820·390px에서 누를 수 있는 모든 요소를 확인한다: 넘침, 가림, 알림 위치, 카드와 핀 번호. 지도를 만드는 호출은 `/chat → /basket → /itinerary` 동안 한 번이다
- [ ] 상황: 비로그인, 만들기 실패·느린 응답, 지도 실패, 여러 지역이 담긴 옛 바구니, 좌표 없는 장소, 저장소가 막힌 브라우저, 큰 글자, 동작 줄이기, 키보드만 쓰기
- [ ] 갤럭시 실기기의 Chrome에서 바구니 → 만들기 → 고치기 → 저장 → 공유를 확인한다

## 이 단계에서 하지 않는 것

- 시각을 다시 계산하는 서버 API. 필요하면 별도 이슈로 만든다.
- 일정의 장소를 다른 날로 옮기기, 바구니 끌어서 순서 바꾸기. 앱에도 없다.
- 비로그인으로 일정 화면의 헤더에서 로그인하면 홈으로 가는 지금 동작. 담은 곳과 조건은 남는다.
- `/explore`, `/contents`의 바구니 칸과 자기 지도(4단계), 저장한 일정 목록(3단계).
