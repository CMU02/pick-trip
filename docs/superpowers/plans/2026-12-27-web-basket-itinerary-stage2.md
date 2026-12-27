# 웹 개편 2단계(바구니와 일정) 구현 계획

> **구현하는 에이전트에게:** 자기 작업과 `공통 제약`, `정한 것`, 작업이 쓰는 앞 작업의 `Interfaces`를 읽고 시작한다. 단계는 체크박스로 표시한다. 실행은 Workflow로 하며, 같은 물결의 작업은 병렬로 돈다.

**Goal:** 바구니와 일정이 **앱과 같은 방식으로** 움직인다. 바구니 한 화면에서 조건과 장소를 모두 정해 바로 일정을 만들고, 저장하기 전에도 고치며, 그동안 지도가 끊기지 않는다.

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
- **동작의 기준은 앱이다.** 헷갈리면 `app/`의 해당 파일을 읽고 그대로 따른다(고치지는 않는다). 바구니는 `app/screens/BasketRefineContent.tsx`, `app/components/molecules/Basket{StartCard,StopRow}.tsx`, `app/navigation/MainTabNavigator.tsx`의 `BasketTabScreen`, 일정은 `app/screens/ItineraryResultScreen.tsx`, `app/components/organisms/ItineraryTimeline.tsx`, `app/services/scheduleActions.ts`, 여행 상태는 `app/contexts/AppStateContext.tsx`다.
- 장소 고정(`pinned`)과 저장된 일정의 실제 시각을 잃지 않는다. 앱은 저장한 일정의 시각을 10시부터 2시간씩 채우는데, 웹은 서버가 준 시각을 쓴다.
- 테스트를 먼저 쓴다. 자기 파일만 돌린다: `cd client && bunx vitest run <파일들>`. 전체 테스트는 통합(Task 8)에서만 돌린다. 이 계획이 바꾸는 동작을 확인하던 테스트만 고치고, 이름과 까닭을 보고한다.
- 테스트에 운영 API, 실제 토큰, 실제 회원 정보를 쓰지 않는다.

## 정한 것

동작은 앱을 따른다. 앱 코드에서 확인한 규칙이다.

1. **편집한 날의 시각은 다시 흘려 보낸다**(`scheduleActions.ts`의 `recalculateTimes`). 그날 원래 첫 시각에서 시작해 장소마다 머무는 시간만 이어 더한다. 시각을 말하는 메모(`12:00까지 대기`)는 시각이 바뀌면 뺀다. 이동 시간은 더하지 않으므로 그 날에 `머무는 시간만 이어 본 시각이에요`라고 적는다. 하루의 이동 합계는 지금처럼 비운다.
2. **새 대화를 시작해도 바구니의 지역·날짜·동행·출발 시각은 남는다.** 담이는 이 대화에서 정한 것만 본다. 여행 스타일과 이동수단은 담이도 이어서 쓴다.
3. **서버에서 일정을 만들기 시작하면 담이 대화도 새로 시작한다.** 비로그인 예시는 만들지 않은 것이므로 그대로 둔다. 앞 대화는 지난 대화에 남는다. 답을 기다리던 중이면 그 답은 버린다.
4. **장소는 바구니의 것만 쓴다.** AI 추천 장소 더하기(`AUGMENT`)는 앱에서 없앤 기능이라 웹에서도 없앤다. 늘 `STRICT`로 보낸다.
5. **이동수단은 자동차와 대중교통을 각각 켜고 끈다.** 처음은 자동차이고 하나는 남아야 한다. 둘을 고르면 두 안을 만들어 첫 안을 바로 보여 주고, 위의 단추로 바꿔 본다. 비교 카드 화면(`VariantSelector`)은 없앤다.
6. **출발 시각은 날마다 정한다.** 30분 단위, 05:00~18:00, 처음은 09:00이다. 날짜나 지역을 바꾸면 모두 비운다.
7. **우선순위의 처음 값은 `가면 좋음`이다.** 지금 웹은 `시간 남으면`으로 보낸다.
8. **머무는 시간은 장소 기본값에서 10분씩 바꾼다.** 한 번 정하면 기본값으로 돌리는 버튼은 없다.
9. **`여기서 출발`은 표시만 바꾼다.** 순서는 그대로 두고 `startContentId`로 보낸다. 다시 누르면 해제한다.
10. **`비슷한 곳으로 바꾸기`는 `POST /recommendations`로 한 곳을 받아 바로 바꾼다.** 같은 지역·분류, 날짜·동행·스타일을 보내고 바구니와 이번에 뺀 곳은 뺀다.
11. **바구니에 예상 시간표를 보인다.** 담은 순서대로 머무는 시간만 이은 시각, 장소 사이의 직선거리, 모두 돌면 끝나는 시각이다.
12. **두 곳이 안 되면 `일정 만들기`를 끄고 까닭을 늘 적어 둔다. 날짜가 없으면 눌렀을 때 알리고 달력으로 데려간다.**
13. **일정에서 빼기는 한 번 확인한다. 빈 날은 `이 날은 아직 비어 있어요`로 두고, 저장할 때는 장소가 있는 날만 보낸다.** 모두 빼면 저장을 끄고 `저장할 장소가 없어요`라고 적는다.
14. **`다시 만들기`는 확인을 받고 그 자리에서 같은 조건으로 다시 만든다.**
15. **바구니는 일정을 저장하면 비운다.**

웹이라서 앱과 다른 것이다.

- 다시 흘려 보낸 시각이 자정을 넘으면 23:59에서 멈춘다. 앱은 00:00으로 넘어가 앞 시각처럼 보인다.
- 안을 바꿔 봐도 안마다 고친 것이 남는다. 앱은 버린다.
- **다른 지역의 장소를 담을 때는 어디서든 묻는다.** 앱은 담이에서만 묻는다. 설계에서 이미 정했다.
- **조건을 바구니에서 고친다.** 앱은 동행과 스타일을 내 정보에서 고치는데, 웹에는 그 자리가 없다.
- **일정 화면을 떠나도 저장하지 않은 일정이 남는다.** 앱은 일정 위에 상세를 겹쳐 띄우지만, 웹은 다른 주소로 가므로 상태를 따로 두어야 같은 결과가 된다.
- **저장한 뒤 일정 화면에 머문다.** 앱은 홈으로 간다. 웹은 그 자리에서 공유까지 하던 지금 흐름을 지킨다.
- 그사이 다른 화면에서 새로 담은 곳은 저장해도 바구니에 남긴다. 앱에서는 생길 수 없는 경우다.
- 바구니에서 뺀 것과 바꾼 것은 알림에서 되돌릴 수 있다.
- 비로그인은 지금처럼 예시를 보여 주고, 로그인하고 돌아오면 이어서 만든다.
- 담이의 답을 기다리는 동안 다른 화면에서 담기와 조건 바꾸기는 막고 까닭을 알린다. 빼기, 우선순위, 머무는 시간은 막지 않는다.

## Review Focus

설계가 따로 말하지 않았지만 사람이 부딪히기 쉬운 것. 괄호는 테스트를 두는 작업이다.

1. 일정에서 장소 이름을 눌러 상세를 보고 뒤로 가면, 고치던 일정이 그대로 있고 다시 만들지 않는다. (5, 7)
2. 만드는 중에 다른 화면에 갔다 와도 만드는 중이거나 만든 결과가 보인다. 요청은 한 번만 나간다. (5)
3. 지역을 바꿀지 묻는 창이 떠 있을 때 뒤로 가면, 거절로 끝나고 다음 담기가 막히지 않는다. (1)
4. 새 대화를 시작한 뒤 바구니에서 만들어도 앞서 정한 날짜로 만들어지고, 담이에게는 그 날짜가 정한 것으로 보이지 않는다. (4)
5. 뺐다가 다시 담은 장소에 서버 바구니의 옛 머무는 시간이 쓰이지 않는다. (5)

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
- Modify: `types/mapScene.ts`, `types/basket.ts`, `types/content.ts`, `services/contentService.ts`(`defaultStayMinutes`를 읽는 것만), `lib/mapRoutes.ts`(+test), `lib/pendingGenerate.ts`, `lib/dami/snapshot.ts`(+test), `lib/dami/guards.ts`(`isStart`는 없거나 `true`), `stores/basketStore.ts`, `stores/damiStore.ts`(`latestBasket`을 옮긴 만큼만), `components/map/MapStage.tsx`(+test. `MapRegionDialog`를 떼고 그 테스트를 `RegionConfirmHost.test.tsx`로 옮기는 것만), `components/layout/AppShell.tsx`(`RegionConfirmHost`를 두는 것만. 배치는 Task 3), 옮긴 파일을 import하는 곳(`ChatClient.tsx`, `ItineraryClient.tsx`, `PreGenerateView.tsx` 등. import 경로만)
- Modify: `services/damiService.ts`(+test. `item.priority ?? "OPTIONAL"`을 `priorityOf`로)
- Move(+test): `app/chat/_lib/plan.ts` → `lib/dami/plan.ts`, `app/itinerary/_lib/dayStartTime.ts` → `lib/dayStartTime.ts`, `app/chat/_components/parts/DatePart.tsx` → `components/DatePart.tsx`
- Create(+test): `lib/basketEdit.ts`, `lib/basketTimeline.ts`, `lib/itineraryEdit.ts`, `stores/dayStartStore.ts`, `components/layout/RegionConfirmHost.tsx`, `lib/pendingGenerate.test.ts`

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

// stores/dayStartStore.ts — 둘째 날부터의 출발 시각. 메모리에만 둔다
interface DayStartState { tripKey: string; times: (string | null)[]; set(tripKey: string, times: (string | null)[]): void; reset(): void }
export function tripKeyOf(trip: DamiTrip): string; // 지역과 날짜, 박 수

// components/layout/RegionConfirmHost.tsx — AppShell이 모든 화면에 하나 둔다
export function RegionConfirmHost(): React.ReactElement | null;

// lib/basketEdit.ts
export const STAY_MIN = 10, STAY_MAX = 480, STAY_STEP = 10;
export function shownStay(item: BasketItem, defaultMinutes?: number | null): number; // 정한 값 ?? 기본값 ?? 60
export function stepStay(shown: number, dir: 1 | -1): number; // 10분을 더하거나 빼고 범위에서 멈춘다
export function toggleStart(items: BasketItem[], id: string): BasketItem[]; // 하나만 표시. 순서는 그대로
export function swapPlace(items: BasketItem[], id: string, next: Content): BasketItem[]; // 자리와 우선순위는 잇고, 출발 표시와 머무는 시간은 비운다
export function putBack(items: BasketItem[], removed: BasketItem, index: number): BasketItem[]; // 이미 있거나 지역이 다르면 그대로. 그사이 다른 곳을 출발지로 정했으면 출발 표시는 뺀다
export function undoSwap(items: BasketItem[], nextId: string, old: BasketItem): BasketItem[]; // 새 장소 자리에 옛 항목을 되돌린다. 새 장소가 이미 없으면 그대로

// lib/basketTimeline.ts — app/utils/basketTimeline.ts를 옮긴다. 거리는 lib/geo.ts의 haversineKm
export function buildBasketTimeline(startMinutes: number, items: { id: string; stayMinutes: number | null; coordinate: LatLng | null }[]): BasketTimeline;
export function formatClockWithinDay(minutes: number): string | null;

// lib/itineraryEdit.ts — 모두 새 Day[]를 준다. 바뀐 날은 reflowDay를 거친다(고정 토글만 예외)
// app/services/scheduleActions.ts의 recalculateTimes. 시작은 고치기 전 그날 첫 장소의 시각(없으면 09:00),
// 머무는 시간을 모르면 60분, 23:59를 넘기면 23:59에서 멈춘다. 이동 합계와 구간은 비운다
export function reflowDay(before: Day, items: Item[]): Day;
export function swapItems(days: Day[], dayIndex: number, contentIdA: string, contentIdB: string): Day[]; // 혼잡 제안
export function withEmptyDays(days: Day[], nights: number | null): Day[]; // 비어서 저장되지 않은 날을 채워 보인다
export function moveItem(days: Day[], dayId: string, itemId: string, dir: "up" | "down"): Day[];
export function removeItem(days: Day[], dayId: string, itemId: string): Day[];
export function togglePinned(days: Day[], dayId: string, itemId: string): Day[];
export function replaceItem(days: Day[], dayId: string, itemId: string, next: Content): Day[];
export function addItem(days: Day[], dayId: string, content: Content, itemId: string): Day[]; // 그날 맨 뒤
// 끝 시각이 23:59이고 정한 시간보다 짧은 곳. 시작도 23:59면 머무는 시간은 0이다(stayMinutes는 null을 준다)
export function clippedStays(days: Day[], wanted: Record<string, number>): { title: string; lostMinutes: number }[];

// lib/pendingGenerate.ts — 저장소가 막혀 있어도 이 탭 안에서는 동작한다(모듈 변수에도 둔다)
export function savePendingGenerateOptions(options: ItineraryGenerateRequest): void;
export function hasPendingGenerate(): boolean;
// PENDING_GENERATE_OPTIONS_KEY는 Task 7이 끝날 때까지 남긴다
export function takePendingGenerate(): ItineraryGenerateRequest | null; // 읽고 지운다. 깨졌으면 {travelModes: ["CAR"]}

// lib/dami/plan.ts — planOptions가 바구니의 isStart를 startContentId로 싣고, 더 정한 것을 받는다
// 이동수단을 정하지 않았으면 자동차 하나다. mode는 늘 STRICT다
export function planOptions(snapshot: DamiSnapshot, laterStartTimes?: (string | null)[]): ItineraryGenerateRequest; // [0]이 2일차
```

`sameSnapshot`은 `isStart`도 견준다. `diffSnapshots`의 우선순위는 `priorityOf`로 비교한다(우선순위가 `정하지 않음`이던 기존 테스트의 기대값이 `가면 좋음`으로 바뀐다).

`RegionConfirmHost`는 `regionConfirm`을 어느 화면에서든 띄운다. 창을 **연 때의 주소**를 기억해 두고 주소(`pathname`)가 그와 달라지면 거절로 끝낸다. 담이의 답이 지역을 바꾸려는 것(`isMoving`)은 `/chat`과 `/chat/history`가 아니면 지금처럼 바로 거절한다.

- [x] 실패하는 테스트를 쓴다: `/explore`에서도 지역 확인 창이 뜬다, 떠 있는 채로 주소가 바뀌면 `false`로 답한다, 주소가 바뀐 직후 새로 뜬 창은 닫히지 않는다, `/explore`에서 `isMoving`이면 바로 거절한다, `stepStay` 경계(37은 47과 27, 10, 480), `toggleStart`가 하나만 표시하고 순서를 지킴, `swapPlace`가 자리를 지키고 시간을 비움, `putBack`이 다른 지역에는 넣지 않음, `reflowDay`가 앱의 `scheduleActions.test.ts`와 같은 결과를 냄(첫 장소를 뒤로 옮겨도 그날 첫 시각이 그대로, 시각을 말하는 메모만 빠짐, 자정에서 멈춤), 그날의 모든 장소를 빼도 날이 남음, `withEmptyDays`가 가운데 빈 날을 채움, `replaceItem`이 `pinned`를 지킴, `clippedStays`가 21:00~23:59(정한 값 240)와 23:59~23:59(정한 값 60, 60분 줄어듦)는 잡고 09:00~10:00(정한 값 60)은 잡지 않음, `takePendingGenerate`가 두 번째에는 null, `planOptions`가 `dayStartTimes`를 `[첫째 날, ...laterStartTimes]`로 만들고 모두 비었으면 싣지 않음, 이동수단이 비었으면 `["CAR"]`
- [x] 구현한다. `bunx tsc --noEmit`, `bunx vitest run src/lib src/stores src/components src/app/chat src/app/itinerary src/services/contentService.test.ts` 통과

### Task 2: 지도가 길과 일정 핀을 그린다

**Files:**
- Modify: `components/map/MapStage.tsx`, `components/map/pinLayer.ts`, `components/map/map-stage.module.css`와 각 테스트, `app/itinerary/_components/ItineraryMap.tsx`(`lineColor`를 옮긴 만큼만), 필요하면 `test/kakaoMapMock.ts`
- Create: `lib/mapLine.ts`(`lineColor()`를 옮긴다)

**Interfaces:** Consumes Task 1의 `pinKey`, `MapScene.line`. 간단 정보(`PlacePeek`)의 안쪽은 Task 4가 맡는다.

- 길은 핀 아래에 `Polyline` 하나로 그린다. 두께 5, 불투명도 0.9, 색은 `ItineraryMap`의 `lineColor()`와 같은 토큰, `isRoad`면 실선, 아니면 `shortdash`. 경로 내용이 같으면 다시 만들지 않는다. 장면이 바뀌거나 `line`이 없으면 지운다.
- 핀 목록, 강조, 고르기, 포커스의 열쇠를 모두 `pinKey`로 바꾼다.
- 화면 아래에 붙는 간단 정보(`dockedPeek`)와 확대 버튼은 지도 높이가 280px쯤일 때도 서로 가리지 않아야 한다. 지도 높이가 320px보다 낮으면 간단 정보가 떠 있는 동안 확대 버튼을 감춘다.
- 카카오 로고를 안전 영역 위로 올리는 규칙은 지도가 화면 아래 끝에 닿을 때만 적용한다. 위쪽에 붙은 지도에는 적용하지 않는다.
- `status`가 바뀌면 낭독 문구를 다시 쓴다.
- 지도는 길이 생기거나 바뀌어도 움직이지 않는다. `fit.key`가 바뀔 때만 맞춘다.

- [ ] 실패하는 테스트: 같은 `content.id`에 `key`가 다른 핀 둘이 모두 그려진다, 길의 실선/점선, 같은 경로로 장면을 다시 놓아도 `Polyline`을 새로 만들지 않는다, 장면을 바꾸면 앞 길이 지워진다, `status`가 낭독 문구에 쓰인다
- [ ] 구현하고 `bunx vitest run src/components/map` 통과

### Task 3: 틀이 바구니와 일정에 지도를 둔다

**Files:**
- Modify: `lib/mapRoutes.ts`(두 주소를 더한다. 정확히 맞을 때만), `components/layout/AppShell.tsx`, `components/layout/shell.module.css`, `components/layout/Header.tsx`, `components/layout/Footer.tsx`(좁은 열에서 접히게 컨테이너 쿼리로), `app/globals.css`, `lib/memberHint.ts`와 각 테스트
- Create: `hooks/useBasketMapFold.ts`(+test)

**Interfaces (Produces):**

```ts
// hooks/useBasketMapFold.ts — 768px 이상에서 고른 것만 localStorage "pick-trip:basket-map"에 남긴다
export function useBasketMapFold(): { isReady: boolean; isFolded: boolean; toggle(): void };
```

- `/basket`과 `/itinerary`는 **문서 전체가 스크롤된다.** `data-map-route`와 함께 `data-scroll="page"`를 붙이고, 1단계의 겹침 배치(`position: absolute`, `overflow: hidden`)는 `data-scroll="inside"`인 `/chat`, `/chat/history`에만 적용한다. `shell.module.css`에서 `[data-map-route]`에 걸린 규칙(`html[data-talk]`과 묶인 것 포함)을 모두 `[data-scroll="inside"]`로 바꾼다. `globals.css`의 `:has([data-map-route])` 규칙(스크롤바 자리, `--header-h: 0`)도 `inside`로 좁힌다. 로그인한 좁은 화면의 위쪽 줄(`MemberTopBar`)은 두 새 화면에서 지금처럼 보인다. 지금 조건 `!mapRoute`를 `inside`가 아닐 때로 바꾼다.
- 1024px 이상: 왼쪽 열 너비는 `/basket` `clamp(400px, 43vw, 620px)`, `/itinerary` `clamp(380px, 36vw, 520px)`. 지도는 `position: sticky; top: var(--header-h); align-self: flex-start`이고 높이는 `calc(100dvh - var(--header-h))`다. `page`에서는 조상 어디에도 `overflow: hidden`을 두지 않는다. 푸터는 왼쪽 열 끝에 있다.
- 1024px 미만: 지도가 위(보이는 차례만 `order`로 올리고 DOM 순서는 본문이 먼저), `sticky`로 헤더 아래에 붙어 있고 본문이 그 밑으로 지나간다. 지도가 본문보다 위에 그려진다. 지도 높이는 `--map-h` 하나로 두고, 남은 높이(`100svh - --header-h - --tabbar-h`)의 42%, 768px 미만의 일정은 38%다. 주소창이 접힐 때마다 크기가 바뀌지 않게 `svh`를 쓴다. 지도 아랫변에 본문 색의 둥근 띠(14px)를 지도와 함께 붙여, 스크롤해도 시트 모서리처럼 보이게 한다. 지도의 `z-index`는 본문과 아래 버튼 줄(10)보다 높고 헤더와 탭(30)보다 낮은 20이다. 높이가 560px 이하이면 지도를 붙이지 않고 본문과 함께 흘려보낸다. `--map-h`와 아래 여백 값은 스크롤되는 `html`에 둔다(`html:has([data-scroll="page"])`. 접었거나 1024px 이상이거나 낮은 화면이면 `--map-h: 0px`). 포커스와 `scrollIntoView`가 가려지지 않게 `scroll-padding-top`은 `--header-h + --map-h`, `scroll-padding-bottom`은 하단 탭과 아래 버튼 줄만큼 둔다.
- 바구니의 지도 접기: 고른 것이 없으면 1024px 미만은 접힘, 이상은 펼침이다. 768px 미만은 늘 접힌 채 시작하고 `지도 보기`를 누르면 지도가 남은 높이를 모두 쓰고 문서가 스크롤되지 않는다. 본문은 언마운트하지 않고 감추기만 한다. 감추면 브라우저가 스크롤을 0으로 자르므로, 상태를 바꾸기 **직전**의 `window.scrollY`를 기억했다가 본문이 다시 보인 직후(`useLayoutEffect`) 되돌린다. 열어 둔 달력도 그대로다. `목록 보기` 버튼은 감추는 본문 안이 아니라 `AppShell`의 지도 칸에 둔다. 접으면 본문이 가운데 최대 760px이다. 첫 그림이 흔들리지 않게 `PRE_PAINT_SCRIPT`가 `html[data-basket-map]`을 남긴다.
- 접힌 동안 `MapStage`는 `isVisible={false}`다. 접힌 채로 들어온 화면에서는 `MapStage`를 마운트하지 않는다(`hasShownMap`을 지도가 보일 때만 켠다). 접힘은 첫 렌더에서 알 수 없으므로 `useBasketMapFold`는 `isReady`도 주고, 확정되기 전에는 보이지 않는 것으로 친다. 마운트하면 보이지 않아도 SDK를 받는다.
- `data-panel`은 `/chat`에서만 `mapStageStore.panel`을 쓰고 `/chat/history`는 `open`, 두 새 화면은 붙이지 않는다. 대화를 접어 둔 상태가 다른 화면의 알림 자리를 바꾸지 않게 한다.
- 알림은 두 화면의 아래 버튼 줄(`data-slot="action-bar"`)을 비킨다.
- `Header`의 "폭을 다 쓰고 고정하지 않는다"는 `inside`에만 적용한다.

- [ ] 실패하는 테스트: `/chat → /basket → /itinerary → /contents/1 → /itinerary`를 오가도 `children`이 한 번만 마운트되고 `MapStage`도 하나다, 두 새 주소에 푸터가 있다, `/basket`에서 접으면 `MapStage`가 감춰지고 다시 열면 같은 지도다, 접힌 채로 들어오면 `MapStage`가 마운트되지 않는다, 저장된 접힘이 첫 그림의 속성에 나온다, 로그인한 좁은 화면의 `/basket`에 위쪽 줄이 있고 `/chat`에는 없다, `mapRouteOf("/basket/x") === null`
- [ ] 구현하고 `bunx vitest run src/components/layout src/hooks/useBasketMapFold.test.ts src/lib` 통과

### Task 4: 어디서나 한 지역만 담는다

**Files:**
- Modify: `stores/damiStore.ts`, `lib/dami/tripStorage.ts`(+test), `types/dami.ts`, `lib/dami/guards.ts`(+test), `components/map/RegionDialog.tsx`, `components/map/PlacePeek.tsx`, `components/layout/RegionConfirmHost.test.tsx`(`keepCount`를 더하는 것만), `components/ContentCardActions.tsx`, `app/contents/[id]/_components/ContentDetailView.tsx`, `app/contents/[id]/_components/NearbyContents.tsx`와 각 테스트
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
//   basketTrip: DamiTrip — 여행 값 전체. 바구니가 보고 일정을 만드는 값이다
//   trip은 그대로 담이가 보는 값, 곧 이 대화에서 정한 것이다
//   newTalk(options?: { isForced?: boolean }): boolean
```

- 확인 창 문구: 남는 곳이 없으면 제목 `바구니를 비우고 {지역}로 바꿀까요?`, 버튼 `비우고 바꾸기`. 남는 곳이 있으면 제목 `{지역}만 남길까요?`, 버튼 `{지역}만 남기기`. 본문은 `한 여행에는 한 지역만 담을 수 있어요. 다른 지역에서 담은 {n}곳은 바구니에서 빠져요.`, 그만두기는 `그대로 두기`다. 조사(로/으로)는 `withRo`를 쓴다.
- **여행 값은 둘이다**(앱의 여행 상태와 `visibleTrip`에 해당한다). 여행을 바꾸는 모든 단계를 `trip`과 `basketTrip`에 **똑같이** 적용하고(`applyStep`), `commit`에서 함께 저장한다. 그래서 칸마다 지우는 규칙이 따로 없다. 단, `basketTrip`의 지역이나 날짜가 이미 같은 값이면 출발 시각을 비우지 않는다. 단계를 거치지 않고 `trip.region`을 직접 바꾸는 곳(`addInRegion`, `stepsToAdd`)도 `region` 단계로 바꿔 두 값에 적용한다. 빈 바구니에 다른 지역을 담으면 `basketTrip`의 지역도 따라간다. `trip`은 그대로이고 `basketTrip`만 바뀌는 경우(새 대화에서 날짜를 뺄 때)도 저장한다. `prepareRegion`은 두 값에 각각 적용하고, 바구니의 이전 지역은 `basketTrip.region ?? 바구니 첫 장소의 지역`으로 본다.
- `newTalk()`은 `trip`에서 스타일과 이동수단만 남기고 `basketTrip`은 그대로 둔다. 대화 지우기(`removeTalk`, `removeAllTalks`)도 같다. 지우기를 되돌리면 지우기 직전의 `trip`을 돌려놓는다(그사이 `trip`이 바뀌지 않았을 때만). 로그아웃과 탈퇴는 둘 다 지운다.
- `tripStorage`는 둘을 한 묶음으로 읽고 쓴다(`unsaved`, 주인 규칙, 지난 날짜 버리기 포함). 예전에 저장한 값에는 `trip`만 있으므로 `basketTrip`을 그것으로 채운다. 저장소는 둘 다 비었을 때만 지운다.
- 변경 카드의 되돌리기는 `basketTrip`도 그 답 이전으로 돌린다. `DamiChange`에 선택 필드 `basketTripBefore`를 두고, 없는 옛 기록이면 `trip`과 같은 값으로 돌린다.
- `commit`에서 `tripKeyOf(basketTrip)`이 바뀌었으면 `dayStartStore.reset()`을 부른다. 확인 창에서 거절한 변경은 `commit`에 오지 않으므로 지워지지 않는다.
- 바구니에서 고친 조건도 두 값에 들어간다. 그때부터 담이도 정한 것으로 본다.
- `newTalk({ isForced: true })`는 답을 기다리는 중이어도 새로 시작한다. 늦게 온 답은 지금의 세대 번호(`epoch`)로 버려진다. 일정 만들기만 쓴다.
- 빼기는 `pending`이어도 바로 된다. `damiStore.toggleBasket`에서 빼는 경우를 `begin()` 앞으로 옮긴다. 저장이 실패하면 지금처럼 `BASKET_FAILED`를 돌려준다. `changeTrip`은 기다린 뒤마다 바구니를 다시 읽지만, 담이의 답이 이미 담겨 있던 곳을 또 담으라고 했으면 그사이 뺀 곳이 다시 담긴다. 담이에게 요청을 보낸 때의 바구니 id를 `converse` 안에서 기억해(다시 보내기도 거친다), 그때 있었는데 적용할 때 없는 곳은 `addPlaces`에서 뺀다. 지역 확인 창이 뜨지 않는 답에도 적용한다.
- `PlacePeek`도 이 훅을 쓴다. `isViewOnly`인 핀에는 `자세히 보기`만 둔다.
- 바구니가 준비되기 전(`hydrated === false`)이거나 `damiStore`가 아직 누구의 것인지 모를 때 누르면, 담지 않고 `BASKET_BUSY`를 알린다. 주인이 정해지기 전에 여행 지역을 저장하면 다른 회원의 여행에 섞인다.
- 담기 버튼은 막혀도 `disabled`로 끄지 않고 `aria-disabled`로 흐리게만 한다.

- [ ] 실패하는 테스트: 하동을 담은 채 탐색 카드에서 영주를 담으면 묻고, 거절하면 바구니와 여행 지역이 그대로다. 받아들이면 영주 한 곳만 남는다. 같은 지역은 묻지 않는다. 답을 기다리는 동안 담기는 막히고 빼기는 된다. 답을 기다리는 동안 뺀 곳은 그 답이 담으라고 해도 돌아오지 않는다. `isViewOnly`면 담기 버튼이 없다. 상세와 근처 장소에서도 같다. 두 가지 확인 창 문구. 날짜를 정하고 새 대화를 시작하면 `trip.tripDate`는 null이고 `basketTrip`에는 남는다. 새로고침해도 같고, 로그아웃하면 둘 다 비워진다. 새 대화에서 담이가 날짜를 빼거나 바꾸면 옛 날짜와 옛 출발 시각이 바구니에 다시 나오지 않는다. 기다리는 중에 `newTalk({ isForced: true })`를 부르면 늦은 답이 바구니를 바꾸지 않는다. 새 대화에도 스타일과 이동수단은 남는다
- [ ] 구현하고 `bunx vitest run src/stores/damiStore.test.ts src/hooks/useBasketToggle.test.tsx src/lib/dami src/components "src/app/contents"` 통과

### Task 5: 서버 바구니 맞추기와 일정 상태

**Files:**
- Modify: `services/basketService.ts`(+test), `lib/itinerary.ts`(+test. `toSaveDays`만), `hooks/useAuth.tsx`(+test. 초기화 호출만), `app/itinerary/_components/ItineraryClient.tsx`(옮긴 함수의 import만)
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
  variantIndex: number;                 // 처음은 0. 안을 바꿔도 안마다 고친 것은 남는다
  edited: Record<number, Day[]>;        // 안마다 고친 일정
  savedEdit: Day[] | null;              // 저장한 뒤 고치고 아직 저장하지 않은 일정
  closedSuggestions: string[];          // 받아들였거나 괜찮다고 한 제안
  selectedDay: number;
  start(request: DraftRequest): number; // 앞서 고른 안과 고친 것을 모두 비우고 loading으로 바꾼 뒤 차례 번호를 준다
  finish(turn: number, phase: DraftPhase): boolean; // 그사이 새로 시작했거나 비웠으면 버리고 false. false면 바구니도 건드리지 않는다
  chooseVariant(index: number): void; selectDay(index: number): void;
  edit(change: (days: Day[]) => Day[]): void; // 저장 전에는 edited, 저장 뒤에는 savedEdit을 고친다
  acceptSuggestion(s: ItinerarySuggestion): void; // 지금 draftDays에 swapItems. 그날에 두 곳이 모두 있는 제안만 보인다
  rejectSuggestion(s: ItinerarySuggestion): void;
  // preview일 때만 saving으로 바꾼다. 그래서 두 번 눌러도 한 번만 저장한다. 실패하면 finish(turn, preview + error)
  beginSave(): { turn: number; data: ItineraryGenerateResponse } | null;
  beginSaveChanges(): number | null;    // 이미 저장하는 중이면 null. 그동안 고치는 버튼도 막는다
  isSavingChanges: boolean;
  failSaveChanges(turn: number): void;  // 잠금만 푼다. start와 reset도 푼다
  replaceSaved(turn: number, data: ItineraryResponse): boolean; // 차례가 지났으면 false
  reset(): void;
}
export function draftDays(state: ItineraryDraftState): Day[]; // 고친 것 ?? 고른 안이나 저장한 일정의 days

// hooks/useGenerateItinerary.ts
export function useGenerateItinerary(): {
  generate(request: DraftRequest): void; // 비로그인이면 서버를 부르지 않고 loginPreview
  save(title: string): Promise<ItineraryResponse | null>;       // POST
  saveChanges(): Promise<ItineraryResponse | null>;             // PATCH. 성공하면 replaceSaved로 맞춘다
  saveError: ParsedApiError | null;
};
// useItineraryEditor를 대신한다. 옛 훅은 Task 7이 지운다
```

`syncBasket`의 규칙: ① 조건 PUT ② GET ③ 바구니에 없는 항목 DELETE ④ **서버에는 머무는 시간이 있고 바구니에는 없으면** DELETE 뒤 POST(서버는 null을 "그대로 둠"으로 읽는다) ⑤ 그 밖에 있는 항목은 우선순위와 머무는 시간을 `?? null`로 맞춰 견주고 바뀐 것만 한 번의 PATCH ⑥ 없는 항목 POST. `BASKET_ITEM_DUPLICATE`는 지금처럼 넘어간다.

- 요청의 성공·실패는 React Query의 콜백에 맡기지 않고, 보통의 `async` 함수에서 `await` 뒤에 `useItineraryDraftStore.getState().finish(turn, …)`로 적는다. 화면이 사라져도 결과가 남아야 한다.
- 생성에 성공해도 바구니를 비우지 않는다. 저장에 성공하면 `latestBasketItems()`에서 `request.items`의 장소만 빼고 한 번에 저장한다. 그사이 새로 담은 곳은 다른 탭에서 담았더라도 남긴다.
- 처음부터 비로그인이었든 중간에 로그인이 풀렸든(`AUTH_REQUIRED`) 예시(`loginPreview`)를 보인다. 이때 요청을 다시 남기지 않는다. 남기면 상세에 다녀오기만 해도 다시 만든다. `로그인하고 일정 만들기`를 누를 때 `savePendingGenerateOptions(request.options)`를 부른다(Task 7).
- 저장과 고친 것 저장도 만들기와 같은 차례 번호를 쓴다. 그사이 로그아웃했거나 새로 만들었으면 늦게 온 응답은 화면에도 바구니에도 반영하지 않는다.
- 로그아웃, 다른 탭의 로그아웃, 탈퇴, 다른 회원 로그인에서 일정 상태와 `dayStartStore`를 함께 비운다. 자리는 `releaseMember`, `handleStorage`의 다른 탭 로그아웃, 그리고 앞뒤 회원이 모두 있고 서로 다를 때다. `dropPreviousMember` 안에는 넣지 않는다. 로그아웃하지 않고 세션만 끝난 것(회원이 있다가 없어짐)은 비우지 않는다. 비우면 만들던 중의 만료가 예시로 이어지지 못하고, 저장하던 일정도 사라진다. 비로그인에서 로그인할 때는 부르지 않는다.
- 저장할 때 `order`는 배열 순서로 다시 매기고, 장소가 없는 날은 보내지 않는다. `lib/itinerary.ts`의 `toSaveDays`를 고친다.

- [ ] 실패하는 테스트: 서버에 있는 항목의 우선순위를 바꾸면 PATCH가 바뀐 필드만 담아 한 번 나간다(#414의 버그), 바뀐 것이 없으면 나가지 않는다, 서버에만 머무는 시간이 있는 항목은 우선순위까지 바뀌었어도 PATCH 없이 DELETE 다음 POST(`desiredStayMinutes` 없음)다, 순서를 고친 뒤 혼잡 제안을 받아들이면 둘 다 남는다, 중간에 실패하면 생성을 부르지 않는다, 만드는 동안 화면이 사라져도 결과가 남는다, `reset` 뒤에 온 늦은 결과는 버린다, 저장하면 쓴 장소만 바구니에서 빠진다, 비로그인은 요청이 0건이다, 로그아웃하면 비워지고 세션이 끝나기만 하면 남는다, 만드는 중에 세션이 끝나면 예시가 보인다, 고친 것을 저장하는 중에 또 눌러도 요청은 한 번이다
- [ ] 구현하고 자기 테스트와 `src/hooks/useAuth.test.tsx`, `src/app/itinerary` 통과

### Task 6: 바구니 화면

**Files:**
- Modify: `app/basket/page.tsx`, `app/basket/_components/BasketPageClient.tsx`, `BasketRow.tsx`(+test), `app/select/conditions/page.tsx`, `app/contents/(list)/page.tsx`, `app/contents/_components/ContentGrid.tsx`, `app/dashboard/for-you/_components/ForYouGrid.tsx`, `app/favorites/_components/FavoritesClient.tsx`, `components/{BasketLayout,BasketPanel,BasketDrawer,BasketItems,ContentBrowser}.tsx`(`generateHref`를 없애는 것만), `components/layout/Footer.tsx`와 링크를 확인하던 테스트
- Create: `app/basket/_components/{TripConditions,StartCard,StayStepper,MixedRegions}.tsx`, `app/basket/_lib/{basketScene,similarPlace}.ts`, `hooks/useStayDefaults.ts`, `services/recommendationService.ts`와 각 테스트
- Delete: `app/select/conditions/_components/*`(테스트 포함)

**화면(위에서 아래로):**
1. 머리: `{지역} 바구니`와 담은 수, `지도 접기`/`지도 보기`, `전체 비우기`(되돌리기 알림)
2. 저장하지 않은 일정이 있으면 `저장하지 않은 일정이 있어요`와 `이어 보기`(`/itinerary`)
3. 여러 지역이 담겨 있으면 `MixedRegions`: 어느 지역으로 갈지 지역마다 버튼 하나(담은 수 포함). 누르면 `prepareRegion(region, { isQuiet: true })`
4. 여행 조건(`basketTrip`의 값): 날짜(누르면 그 자리에서 `DatePart`가 열린다), 누구와(하나만, 다시 누르면 해제. 담이에게 말로 전한 동행이 있으면 그 말을 칩으로 보이고 누르면 뺀다), 여행 스타일(여러 개). 고칠 때마다 `changeConditions(steps, { isQuiet: true })`
5. 출발 카드(`BasketStartCard`와 같다): 날마다 `n일차 출발`과 날짜, 30분 앞당기기·늦추기, 시각을 누르면 목록에서 고르기. 그 아래 이동수단 `자동차`·`대중교통`(여러 개 켤 수 있다). 마지막 하나를 끄려 하면 `이동 수단은 하나 이상 골라야 해요`를 알린다. 첫째 날은 지금 여행의 `departTime`, 둘째 날부터는 `dayStartStore`에 둔다. 읽을 때 `tripKey`가 지금 여행과 다르면 없는 것으로 친다
6. 예상 시간표: 제목과 `담은 순서대로 머무는 시간만 이어 본 시간이에요. 동선·식사·쉬는 시간은 AI가 다시 짜요.` 줄마다 예상 시각, 번호, 사진, 이름, 머무는 시간과 우선순위·`출발` 표시, 빼기. 줄 사이에 `직선 약 n.nkm`. 누르면 펼쳐져(한 번에 하나) 우선순위 셋, 머무는 시간 ±10분(정하지 않았으면 `장소 기본값이에요`), `자세히`, `찜`, `비슷한 곳으로 바꾸기`(축제에는 없다), `여기서 출발`/`출발 장소 해제`가 나온다. 끝에 `모두 돌면 끝나는 시간`과 `이동·식사 시간은 빠져 있어요`, 하루를 넘기면 `머무는 시간만 더해도 하루를 넘겨요`
7. `탐색에서 더 담기`, 아래에 붙은 `일정 만들기`(`n곳 · 꼭 가기 n`)

- 담이의 답을 기다리는 동안 조건, 첫째 날 출발, 이동수단, `MixedRegions`는 `aria-disabled`로 흐리게 하고, 누르면 `BASKET_WAITING`이나 `BASKET_BUSY`를 알린다.
- 우선순위는 셋 중 하나가 늘 골라져 있다(`priorityOf`). 다시 눌러도 풀리지 않는다.
- 두 곳이 안 되면 버튼을 끄고 위에 `2곳 이상 담으면 일정을 만들 수 있어요`를 늘 보인다. 여러 지역이 담겨 있으면 끄고 `어느 지역으로 갈지 먼저 골라 주세요`를 보인다. 날짜가 없거나 지났으면 눌렀을 때 `날짜를 선택해 주세요 / 언제 떠나는지 알려주시면 일정을 만들 수 있어요.` 창을 띄우고, `날짜 선택하기`를 누르면 달력을 열어 포커스를 옮긴다. 갖췄으면 `savePendingGenerateOptions(planOptions(...))`, 일정 상태 `reset()`, `planHref`로 이동한다. 스냅숏은 `{ trip: basketTrip, basket }`이다.
- 비었으면 여행 조건 아래에 `바구니가 비어 있어요`, `담이에게 묻기`, `탐색에서 고르기`를 둔다.
- `비슷한 곳으로 바꾸기`: `POST /api/v1/recommendations`에 `region`, `duration`(일수), `travelDate`, `conditions`(동행과 스타일), `category`, `size: 1`, `excludeContentIds`(바구니와 이번에 뺀 곳)를 보낸다. 요청 모양은 `app/services/recommendationService.ts`와 같고 토큰은 붙이지 않는다. 바꾸면 `비슷한 곳으로 바꿨어요`와 `되돌리기`, 없으면 `바꿀 만한 장소가 없어요`, 실패하면 `잠시 후 다시 시도해 주세요`. 하나를 찾는 동안 다른 줄의 바꾸기도 막는다. 결과가 오면 `latestBasketItems()`에서 다시 본다: 그 장소가 이미 없거나 새 장소가 그사이 담겼으면 버린다. 이번에 뺀 곳의 기록은 바구니가 비거나 지역이 바뀌면 지운다.
- 기본 머무는 시간은 상세나 주변에서 담은 장소에는 없다. `useStayDefaults(items)`가 없는 것만 `getContentSummaries`로 한 번에 묻는다. 받기 전이나 실패하면 60분으로 보인다.
- 아래 버튼 줄은 `data-slot="action-bar"`를 쓴다.
- 장면: 담은 순서의 번호 핀(좌표 없는 곳도 번호는 차지한다), `fit.key`는 담은 장소의 id 목록이다. 우선순위나 시간을 바꿔도 지도가 움직이지 않는다. 카드와 핀의 강조가 서로 이어진다.
- `/select/conditions`는 `redirect("/basket")`이다. 이 주소로 가던 링크는 모두 `/basket`으로 바꾼다. 탐색 화면의 `조건 바꾸기`는 `여행 조건 정하기`로 적는다. 탐색 옆 바구니 칸은 `generateHref`가 없을 때의 지금 동작(바구니 화면으로 보내기) 하나만 남긴다.
- 페이지에 `KakaoMapsPreload`를 두지 않는다. 서버는 폭과 접은 상태를 몰라 필요 없는 화면에서도 받게 된다.

- [ ] 실패하는 테스트: 두 곳이 안 되면 꺼지고 까닭이 보인다, 날짜가 없으면 창을 거쳐 달력으로 포커스가 간다, 갖췄을 때 넘기는 주소와 옵션(출발지, 날마다의 출발 시각, 이동수단, `STRICT`), 새 대화를 시작한 뒤에도 앞서 정한 날짜가 보이고 그 날짜로 만든다, 담이와 정한 조건이 그대로 보인다, 이동수단의 마지막 하나는 꺼지지 않는다, 예상 시각과 끝나는 시각, 하루를 넘길 때의 문구, 여러 지역에서 하나를 고르면 나머지만 빠진다, `여기서 출발`이 순서를 바꾸지 않는다, 비슷한 곳의 요청 내용과 세 문구, 찾는 사이 바구니를 비우면 아무것도 담기지 않는다, 상세에서 담은 관광지의 기본 시간이 120분이고 `+`를 누르면 130분이다, 날짜를 바꾸면 모든 날의 출발 시각이 비워진다, 우선순위를 바꿔도 `fit.key`가 같다, `/select/conditions`가 `/basket`으로 간다
- [ ] 구현하고 자기 테스트 통과

### Task 7: 일정 화면

**Files:**
- Modify: `app/itinerary/page.tsx`, `app/itinerary/loading.tsx`, `app/itinerary/_components/{ItineraryClient,ItineraryResult,DayCard,PlaceItem,AdjustmentsNotice}.tsx`와 테스트, `hooks/useItineraryMapData.ts`(+test. 길찾기를 늦추는 것만), `app/chat/_components/ChatClient.tsx`(`tripKey`가 같을 때만 `planOptions`에 `dayStartStore`의 시각을 넘기고, `savePendingGenerateOptions`와 `reset()`을 일정이나 로그인 화면으로 옮기기 직전에만 부른다. 로그인 안내 말풍선만 띄울 때는 둘 다 부르지 않는다), `lib/pendingGenerate.ts`(쓰지 않게 된 export 정리)
- Create: `app/itinerary/_components/{DraftView,SavedView,PlacePicker,GenerateFailed}.tsx`, `app/itinerary/_lib/itineraryScene.ts`와 각 테스트
- Delete: `PreGenerateView.tsx`, `VariantSelector.tsx`, `AlternativePlacePicker.tsx`(`PlacePicker`가 대신한다), `hooks/useItineraryEditor.ts`와 각 테스트

**들어왔을 때의 차례:** ① `hasPendingGenerate()`이고 로그인 확인과 바구니 읽기가 끝났으면 먼저 `takePendingGenerate()`로 꺼내 지운다. 그다음 바구니가 두 곳 미만이거나 주소에 지역·날짜가 없으면 `/basket`으로 보내고, 아니면 한 번만 만든다. 확인이 끝나기 전에는 기다리는 화면을 보인다. ② 아니면 `itineraryDraftStore`에 있는 것을 보여 준다. ③ 둘 다 아니면 `router.replace("/basket")`. 로그인했고 `damiStore`도 준비됐을 때(`hydrated`) 서버에 만들기를 요청하면서 `newTalk({ isForced: true })`로 담이 대화를 새로 시작한다. 준비되기 전에 부르면 저장된 여행을 빈 값으로 덮는다. `resume=1`은 주소에 남아도 만드는 까닭이 되지 않는다. 그래서 새로고침이나 뒤로 가기로 다시 만들지 않는다.

- **저장 전(`DraftView`):** 순서 바꾸기, 빼기, 고정, 다른 곳으로 바꾸기, `이 날에 장소 더하기`를 저장한 뒤와 똑같이 쓴다. 안이 둘이면 첫 안을 바로 보이고 위의 단추로 바꾼다. 안마다 이동·도보·교통비를 함께 적는다. 아래 버튼은 `저장하기`(지금의 일정명 입력을 거친다)와 `다시 만들기`다. `다시 만들기`는 `일정을 다시 만들까요? / 지금 일정과 바꾼 순서는 사라지고, 담은 곳과 같은 조건으로 새로 만들어요.`를 묻고 `request` 그대로 다시 만든다. 저장하기 전에 `공유`를 누르면 `공유하려면 먼저 일정을 저장해 주세요`를 알리고 알림에 `저장` 버튼을 둔다.
- **저장 후(`SavedView`):** 지금 기능에 `이 날에 장소 더하기`를 더한다. 고치던 것은 `savedEdit`에 있어 상세에 다녀와도 남는다.
- **장소 이름은 상세로 가는 링크다.** 지금은 글자뿐이다. 두 화면과 저장한 일정, 공유 화면이 같은 줄을 쓰므로 모두 링크가 된다.
- **빼기:** 지금처럼 한 번 확인한다. 그날의 마지막 곳도 뺄 수 있고, 빈 날에는 `이 날은 아직 비어 있어요`와 `이 날에 장소 더하기`를 보인다. 날 단추는 여행 일수만큼 늘 있다(`withEmptyDays`). 모두 빼면 저장을 끄고 `저장할 장소가 없어요`라고 적는다.
- **시각:** 고친 날의 시각은 `reflowDay`의 값이다. 그 날 제목 아래에 `머무는 시간만 이어 본 시각이에요`라고 한 번 적는다.
- **못 넣은 장소:** 직접 더한 곳은 `일정에 넣지 못한 장소`에서 뺀다.
- **잘린 시간:** 서버가 만든 일정에 `clippedStays`가 있으면 `AdjustmentsNotice`에 `밤 12시를 넘겨서 {이름}에 머무는 시간이 {n}분 줄었어요`를 더한다.
- **`PlacePicker`:** `{ title, actionLabel, region, near: string | null, category?, excludeIds, onSelect, onClose }`. 처음에는 `near` 주변 20km의 같은 지역 장소(바꾸기면 같은 분류가 먼저), 없으면 그 지역 목록. 검색창에 쓰면 `useRegionPlaces(region)`로 받은 그 지역의 모든 장소에서 이름과 주소로 찾는다. 다 받기 전이면 `더 찾는 중이에요`를 함께 보인다. 이미 일정에 있는 곳은 뺀다. 불러오는 중·실패(`다시 시도`)·없음을 나눠 보이고, 닫으면 연 버튼으로 포커스를 돌린다.
- **장면:** 고른 날의 번호 핀(목록과 같은 `toRoutePoints`의 번호, `key`는 `itemId`, `isViewOnly`)과 그날의 길. `fit.key`는 날과 그날 장소의 id 묶음(순서와 무관)이라 순서만 바꿀 때는 지도가 움직이지 않는다. 만드는 중에는 바구니의 핀을 그대로 보여 준다. 핀을 고르면 그 줄이 보이는 곳까지 스크롤되고, 줄에 마우스를 올리거나 포커스를 두면 핀이 강조된다.
- `ItineraryClient`의 자기 지도(`DayMapPanel`)는 없앤다. `/share/[id]`와 `/itineraries`가 쓰는 `ItineraryResult`의 단독 지도는 그대로다.
- 길찾기(`/api/directions`)는 편집을 멈추고 600ms 뒤에 부른다. 그동안은 점선이다. 처음 열 때는 늦추지 않는다.

- [ ] 실패하는 테스트: 들어왔을 때의 세 차례, 조건이 모자라 바구니로 보낸 뒤 다시 들어와도 만들지 않음, 비로그인 예시에서 로그인하고 돌아오면 같은 옵션으로 만듦, 예시에서 상세에 다녀오면 다시 만들지 않음, `resume=1`만 있을 때 만들지 않음, 상세에 다녀와도 저장 전과 후 모두 고친 순서가 남고 생성 요청이 1건, 저장 전 순서 바꾸기·빼기·더하기가 저장 요청의 `days`에 그대로 실림(`pinned`와 다시 흘려 보낸 시각 포함), 고치지 않은 날의 시각은 그대로임, 빼기는 확인 뒤에만 빠짐, 빈 날은 저장 요청에 없고 저장한 뒤에도 빈 날로 보임, 모두 빼면 저장이 꺼짐, 안이 둘이면 첫 안이 바로 보이고 바꿔 봐도 고친 것이 남음, `다시 만들기`는 확인 뒤에 같은 요청을 한 번 더 보냄, 만들기 시작하면 담이 대화가 새로 시작되고 앞 대화는 지난 대화에 있음, 비로그인 예시에서는 대화가 그대로임, 저장 전 공유 안내, 카드와 핀의 번호가 같음(서버의 `order`가 1부터일 때도), 순서만 바꾸면 `fit.key`가 같음, 비로그인 예시, 만들기 실패 뒤 `다시 시도`와 `바구니로 돌아가기`
- [ ] 구현하고 `bunx vitest run src/app/itinerary src/app/itineraries src/app/share src/app/chat` 통과

### Task 8: 통합과 문서

**Files:**
- Modify: `docs/adr/client/0002-one-map-in-app-shell.md`(지도를 쓰는 주소, 문서 스크롤, 길), `.agents/rules/client/file-structure.md`, `.agents/docs/product/key-usage-flow.md`, 설계 문서의 2단계 절과 `앱에서 옮기지 않는다`, `새 대화`를 `정한 것`에 맞게
- Test: 전체

- [ ] `bunx tsc --noEmit`, `bun run lint`, `bun run test`, `bun run build` 통과. 쓰는 곳이 없어진 코드(`STAY_MINUTES_OPTIONS`, `RegionSelect`의 바구니 사용 등)를 지운다
- [ ] 시험용 API와 실제 카카오 지도로 1440·1180·820·390px에서 누를 수 있는 모든 요소를 확인한다: 넘침, 가림, 알림 위치, 카드와 핀 번호. 지도를 만드는 호출은 `/chat → /basket → /itinerary` 동안 한 번이다
- [ ] 상황: 비로그인, 만들기 실패·느린 응답, 지도 실패, 여러 지역이 담긴 옛 바구니, 좌표 없는 장소, 저장소가 막힌 브라우저, 큰 글자, 동작 줄이기, 키보드만 쓰기
- [ ] 갤럭시 실기기의 Chrome에서 바구니 → 만들기 → 고치기 → 저장 → 공유를 확인한다

## 이 단계에서 하지 않는 것

- 이동 시간까지 넣어 시각을 다시 계산하는 서버 API.
- 일정의 장소를 다른 날로 옮기기, 바구니 끌어서 순서 바꾸기. 앱에도 없다.
- 비로그인으로 일정 화면의 헤더에서 로그인하면 홈으로 가는 지금 동작. 담은 곳과 조건은 남는다.
- 저장소가 막힌 브라우저에서 로그인하고 돌아왔을 때 이어 만들기. 바구니도 남지 않아 만들 것이 없다. 바구니 화면으로 보낸다.
- `/explore`, `/contents`의 바구니 칸과 자기 지도(4단계), 저장한 일정 목록(3단계).
