# 웹 개편 1단계(공통 틀, 지도, 담이 대화) 구현 계획

> **구현하는 에이전트에게:** 자기 작업과 `공통 제약`, 작업이 쓰는 앞 작업의 `Interfaces`를 읽고 시작한다. 단계는 체크박스로 표시한다. 실행은 Workflow로 하며, 같은 물결의 작업은 병렬로 돈다.

**Goal:** 웹에서 지도를 보며 담이와 대화하고, 핀에서 바로 담고, 조건을 고치고, 지난 대화를 이어 간다.

**Architecture:** `AppShell`이 지도 하나(`MapStage`)를 본문 열과 나란히 들고, 화면은 `mapStageStore`에 장면을 놓는다. 대화는 `localStorage`에 대화마다 한 칸씩 저장하고, 지금 여행은 대화에서 떼어 따로 저장한다. `damiStore`가 둘을 묶는다.

**Tech Stack:** Next.js 16 App Router, React 19(React Compiler), Tailwind 4 + CSS Modules, Zustand, React Query, Kakao Maps JS SDK, Vitest + Testing Library, Biome, Bun

**Spec:** `docs/superpowers/specs/2026-12-26-web-map-shell-redesign-design.md`

## 공통 제약

- 워크트리 `/Users/choehyeonjun/Project/picktrip-feat-389`에서만 일한다. 경로는 따로 적지 않으면 `client/src/` 기준이다.
- **커밋, 스태시, 브랜치 전환, push를 하지 않는다.** 여러 에이전트가 같은 폴더에서 일하므로 자기 작업의 `Files`에 없는 파일은 고치지 않는다. 꼭 고쳐야 하면 고치지 말고 보고한다.
- 패키지를 더하지 않는다. `next.config.ts`, `tsconfig.json`, `biome.json`, `package.json`, `.env*`, 서버와 앱 코드는 고치지 않는다.
- 코드를 쓰기 전에 `client/node_modules/next/dist/docs/`의 관련 안내와 `.agents/rules/client/*.md`를 읽는다.
- `REGIONS`를 읽어 쓰고 지역 수를 셋으로 고정하지 않는다. 새 색을 들이지 않는다. 강조는 `--primary`의 선·점·글자와 움직임으로 하고, 큰 면을 칠하지 않는다(내 말풍선은 예외).
- 폭 경계는 768px, 1024px, 1280px이다. 움직임은 `prefers-reduced-motion`을 지킨다. 누르는 것은 좁은 화면에서 44px 이상이다.
- 문구는 해요체다. 주석은 한국어로, 코드에서 읽을 수 없는 까닭만 적는다. 이슈·작업 번호나 "이번에 바꿈" 같은 말은 적지 않는다.
- `useMemo`, `useCallback`, `memo`를 쓰지 않는다. React Compiler가 맡는다.
- 테스트를 먼저 쓴다. 자기 파일만 돌린다: `cd client && bunx vitest run <파일들>`. 전체 테스트는 통합(Task 8)에서만 돌린다.
- 이 설계가 바꾸는 동작을 확인하던 테스트만 고치고, 고친 테스트의 이름과 까닭을 보고한다.

## Review Focus

설계가 따로 말하지 않았지만 사람이 부딪히기 쉬운 것. 괄호는 테스트를 두는 작업이다.

1. 답을 기다리다 새로고침하면, 내 말이 남고 `다시 보내기`가 나온다. 처음 보낸 지도 범위도 그대로 쓴다. (5)
2. `localStorage`를 막아 두었거나 가득 찼을 때, 대화는 계속되고 저장하지 못했다는 알림은 한 번만 뜬다. (2, 5)
3. 저장된 대화 하나가 깨져 있어도 나머지 목록은 보인다. (2)
4. 세션 확인이 실패해 비로그인으로 시작했다가 나중에 로그인이 확인되면, 그사이의 대화가 그 회원의 것으로 이어진다. (5)
5. 지도 SDK가 늦게 준비되면, 그 전에 놓인 장면이 그대로 그려진다. (3)

## 물결

| 물결 | 작업 | 병렬 |
|---|---|---|
| 1 | Task 1 약속(타입·저장소의 틀) | 혼자 |
| 2 | Task 2 저장, Task 3 지도, Task 4 틀·메뉴, Task 6 요청·조건 | 4개 |
| 3 | Task 5 대화 저장소 | 혼자 |
| 4 | Task 7a 대화 화면, Task 7b 지난 대화 화면 | 2개 |
| 5 | Task 8 통합·문서 | 혼자 |

---

### Task 1: 약속

**Files:**
- Modify: `types/dami.ts`, `types/kakao.d.ts`, `lib/dami/snapshot.ts`, `lib/dami/snapshot.test.ts`, `services/damiService.ts`(타입이 맞을 만큼만), `stores/damiStore.ts`(`newTalk`만), 새 필드 때문에 타입이 어긋나는 테스트의 fixture
- Move: `app/chat/_components/RegionDialog.tsx`와 테스트 → `components/map/RegionDialog.tsx`(`ChatClient`의 import도 고친다). `chat.module.css`에 기대던 `styles.theme`은 떼고 전역 토큰을 쓴다
- Create: `types/talk.ts`, `types/mapScene.ts`, `lib/mapRoutes.ts`, `lib/mapRoutes.test.ts`, `stores/mapStageStore.ts`, `stores/mapStageStore.test.ts`, `stores/noticeStore.ts`, `components/map/MapStage.tsx`(빈 `section`만 그리는 틀)

**Interfaces (Produces):**

```ts
// types/dami.ts에 더한다
export type DamiCondition =
  | "MAP_AREA" | "REGION" | "TRIP_DATE" | "COMPANION" | "TRAVEL_MODES" | "STYLES";
export interface DamiMapView { south: number; west: number; north: number; east: number }
// DamiAction:       reason?: string | null
// DamiReply:        conditions: DamiCondition[] | null;  companionNote: string | null
// DamiTrip:         companionNote: string | null        (EMPTY_TRIP에서는 null)
// DamiChangeRow:    reason?: string
// user 메시지:      sentFrom?: { mapView: DamiMapView; region: Region | null }
// dami 메시지:      tripRegion?: Region | null   (답을 적용한 뒤의 여행 지역)
//                   declined?: true              (지역을 바꾸지 않기로 한 답)
// DamiChange:       undo에 "expired"를 더한다 (되돌릴 때가 지남. 카드에 아무 말도 나오지 않는다)
// DamiStep:         | { kind: "clearRegion" } | { kind: "clearTripDate" }
//                   | { kind: "companionNote"; note: string | null }

// types/talk.ts
export interface TalkSummary {
  id: string; title: string; region: Region | null; placeCount: number;
  thumb: Pick<Content, "imageUrl" | "category"> | null;
  createdAt: number; updatedAt: number; // epoch ms
}
export interface TalkRecord extends TalkSummary {
  messages: DamiMessage[]; turns: DamiHistoryTurn[];
  snapshot: DamiSnapshot; // 마지막으로 저장할 때의 여행과 바구니
}
export type TalkOwner = string | null; // 회원 uid, 비로그인은 null

// types/mapScene.ts
export interface ScenePin extends LatLng {
  content: Content; number: number | null; isInBasket: boolean; reason?: string;
}
export interface MapScene {
  owner: "chat" | "history";
  pins: ScenePin[];
  // key가 달라질 때만 지도를 새로 맞춘다. null이면 보던 곳을 지킨다.
  fit: { key: string; points: LatLng[] } | null;
}

// lib/mapRoutes.ts
export type MapRoute = "chat" | "history";
export function mapRouteOf(pathname: string): MapRoute | null; // "/chat", "/chat/history"만

// stores/mapStageStore.ts — useMapStageStore
interface MapStageState {
  scene: MapScene | null; bounds: DamiMapView | null;
  selectedId: string | null; hotId: string | null;
  // 대화 화면의 패널. 아직 모르면 null이고 그때는 html[data-talk]을 본다.
  panel: "open" | "floating" | null;
  setScene(scene: MapScene): void;                  // 주인이 바뀌면 selectedId와 hotId를 비운다
  clearScene(owner: MapScene["owner"]): void;       // 지금 장면의 주인일 때만 지운다
  setBounds(bounds: DamiMapView | null): void;
  select(id: string | null): void; hover(id: string | null): void;
  setPanel(panel: MapStageState["panel"]): void;
}

// stores/noticeStore.ts — useNoticeStore, showNotice
export interface Notice { id: number; text: string; action?: { label: string; onAction(): void } }
export function showNotice(text: string, action?: Notice["action"]): void; // 앞 알림을 바꾼다. 4500ms 뒤 사라진다
export function dismissNotice(): void;

// components/map/MapStage.tsx
export function MapStage(props: { isVisible: boolean }): React.ReactElement;

// stores/damiStore.ts
newTalk(): boolean; // 답을 기다리는 중(pending)이면 아무것도 하지 않고 false. 아니면 reset() 뒤 true
```

`types/kakao.d.ts`에는 `Map.getBounds()`, `LatLngBounds.getSouthWest()/getNorthEast()`, `Map.panTo()`, `event`의 `"click"`을 더한다.

`applyStep`의 새 규칙: `clearRegion`은 `region`과 `departTime`을, `clearTripDate`는 `tripDate`와 `departTime`을 비운다. `companion`은 `companionNote`도 비운다. `companionNote`는 `companion`이 있으면 아무것도 하지 않는다. `diffSnapshots`의 동행 줄은 `companion`이 없으면 `companionNote`를 값으로 쓴다. `sameSnapshot`은 `companionNote`도 견준다.

- [ ] 실패하는 테스트를 쓴다: `mapRouteOf("/chat/history") === "history"`, `mapRouteOf("/chat/x") === null`, `clearScene("chat")`이 `history`의 장면을 지우지 않는다, 위 `applyStep` 규칙 다섯 가지
- [ ] 구현하고 fixture를 맞춘다. `bunx tsc --noEmit`, `bunx vitest run src/lib/dami src/lib/mapRoutes.test.ts src/stores src/services/damiService.test.ts src/app/chat`이 통과한다

---

### Task 2: 지난 대화와 지금 여행의 저장

**Files:**
- Create: `lib/dami/guards.ts`(`chatStorage.ts`의 모양 검사를 옮김), `lib/dami/talks.ts`, `lib/dami/talkStorage.ts`, `lib/dami/tripStorage.ts`, 각각의 `*.test.ts`
- Modify: `lib/dami/chatStorage.ts`(검사를 `guards.ts`에서 가져오게)
- 참고(읽기만): `/Users/choehyeonjun/Project/picktrip-feat-383/app/utils/talks.ts`와 `services/talkBook.ts`

**Interfaces (Produces):**

```ts
// lib/dami/talks.ts — 순수 함수
export const MAX_TALKS = 30;
export function summarizeTalk(messages: DamiMessage[]):
  Omit<TalkSummary, "id" | "createdAt" | "updatedAt"> | null; // 내 말이 없으면 null
export function talkRegion(messages: DamiMessage[]): Region | null; // 한 지역만 추천한 가장 최근 답
export function groupTalks(talks: TalkSummary[], now: number):
  { title: "오늘" | "어제" | "이전"; talks: TalkSummary[] }[];
export function talkMeta(talk: TalkSummary, now: number): string; // "하동 · 추천 6곳 · 오후 3:10"
// 다시 연 대화: 답의 tripRegion을 지금 여행 지역으로 맞추고, 되돌리기를 닫고,
// 마지막이 내 말이면 다시 보내기 안내를 붙인다.
export function restoreMessages(messages: DamiMessage[], tripRegion: Region | null,
  makeId: () => string): DamiMessage[];
export const INTERRUPTED = "답을 받기 전에 화면이 닫혔어요.";

// lib/dami/talkStorage.ts — localStorage "pick-trip-talk:<uid 또는 guest>:<id>" 한 칸에 대화 하나
export function listTalks(owner: TalkOwner): TalkSummary[];             // updatedAt 내림차순
export function loadTalk(owner: TalkOwner, id: string): TalkRecord | null;
export function saveTalk(owner: TalkOwner, talk: TalkRecord): boolean;  // 못 남기면 false
export function removeTalk(owner: TalkOwner, id: string): TalkRecord | null; // 되돌릴 때 saveTalk으로 넣는다
export function clearTalks(owner: TalkOwner): void;
export function moveGuestTalks(uid: string): void;
export interface CurrentTalk { owner: TalkOwner; id: string; isReopened: boolean }
export function readCurrentTalk(): CurrentTalk | null;                  // sessionStorage "pick-trip-talk-current"
export function writeCurrentTalk(value: CurrentTalk | null): void;
// sessionStorage "pick-trip-dami"를 읽고 지운다. 모양은 여기서 정의하고 주인(owner)을 함께 준다.
export interface LegacyChat { owner: TalkOwner; messages: DamiMessage[]; turns: DamiHistoryTurn[]; trip: DamiTrip }
export function takeLegacyChat(): LegacyChat | null;

// lib/dami/tripStorage.ts — localStorage "pick-trip-trip", 주인은 "pick-trip-trip-owner"
export function loadTrip(today: string): DamiTrip;                      // 지난 출발일은 버린다. 없거나 깨졌으면 EMPTY_TRIP
export function saveTrip(trip: DamiTrip, owner: TalkOwner): void;       // 빈 여행이면 주인도 지운다. owner가 null이면 주인 표시를 바꾸지 않는다
export function claimTrip(uid: string): void;                           // 다른 회원의 것이면 비우고, 아니면 uid를 주인으로 적는다. 빈 여행에는 주인을 적지 않는다
export function clearTrip(): void;
```

규칙: 되돌리기의 `undo: "available"`은 `restoreMessages`에서 `"changed"`가 아니라 `"expired"`로 바꾼다. `guards.ts`도 이 값을 받아들인다. 한 대화는 메시지 40개까지 남긴다. `saveTalk`은 30개를 넘으면 오래된 것부터 지우고, 저장 공간이 모자라면 자기를 뺀 가장 오래된 것부터 하나씩 지워 다시 시도한 뒤 마지막에는 메시지를 10개로 줄여 한 번 더 시도한다. `companionNote`, `conditions`가 없는 예전 모양은 `null`로 채워 받아들인다.

- [ ] 테스트: 31번째를 저장하면 가장 오래된 것이 사라진다 / 깨진 칸 하나가 있어도 나머지가 나온다 / `setItem`이 던지면 오래된 것을 지우고 다시 저장한다 / 끝내 안 되면 `false`이고 던지지 않는다 / 저장소 접근 자체가 던져도 목록은 `[]` / `moveGuestTalks` 뒤 비로그인 목록이 비고 회원 목록에 있다 / 다른 회원의 목록이 섞이지 않는다 / `claimTrip`의 네 경우(빈 여행 포함) / 예전 대화를 읽으면 `sessionStorage`에서 사라지고 주인이 함께 온다 / 어제 출발인 여행은 날짜만 비워 읽는다 / 예전 대화를 읽으면 `companionNote`가 `null`이다
- [ ] 구현하고 `bunx vitest run src/lib/dami`가 통과한다

---

### Task 3: 이어지는 지도

**Files:**
- Modify: `components/map/MapStage.tsx`, `hooks/useKakaoMap.ts`(`retry()`를 더함), `hooks/useKakaoMap.test.ts`
- Create: `components/map/MapStage.test.tsx`, `components/map/map-stage.module.css`, `components/map/pinLayer.ts`(카카오 핀을 고쳐 쓰는 일), `components/map/PlacePeek.tsx`, `components/map/PlacePeek.test.tsx`, `hooks/useRegionPlaces.ts`, `hooks/useRegionPlaces.test.tsx`
- 참고(읽기만): `app/chat/_components/ChatMap.tsx`와 그 테스트, `components/BrowseMap.tsx`

**Interfaces:**
- Consumes: Task 1의 `useMapStageStore`, `MapScene`, `showNotice`; `useDamiStore`의 `toggleBasket(content): Promise<string | null>`
- Produces:

```ts
export function useKakaoMap(): { status: "loading" | "ready" | "error"; retry(): void };
// hooks/useRegionPlaces.ts — getContents를 40개씩 끝까지 받는다. queryKey ["region-places", region]
export function useRegionPlaces(region: Region): {
  places: Content[]; isComplete: boolean; isError: boolean; retry(): void;
};
```

동작:
- 처음 `isVisible`이 될 때 지도를 만들고 다시 만들지 않는다. 감춘 동안(`hidden`)과 상자 크기가 0일 때는 중심, 확대, 맞추기, `bounds` 알림을 모두 건너뛴다. 다시 보이면 `relayout()` 뒤 감추기 전 중심과 확대로 돌린다.
- 장면의 주인마다 마지막 `{ key, center, level }`을 기억한다. 새 장면의 `fit.key`가 그 주인의 기억과 같으면 새로 맞추지 않고 기억한 곳으로 돌린다. 다르면 `points`에 맞춘다. 한 곳이면 level 5, 여러 곳이면 여백을 둔 `setBounds`다.
- 핀은 바뀐 것만 고친다. 번호 핀은 `button`(이름은 `"2 악양면, 바구니에 담음"`처럼), 작은 핀은 `tabIndex=-1`과 `aria-hidden`. 담은 곳은 채운 모양. `hotId`와 `selectedId`는 크기와 테두리로 강조하고 맨 위로 올린다. 이름표 겹침 규칙은 `ChatMap`의 것을 쓴다.
- `idle`마다 `getBounds()`로 `setBounds`를 부른다. 실패하면 `null`로 둔다.
- 고른 핀에는 `PlacePeek`이 뜬다. 768px 이상에서는 핀 위에 붙고(카카오 `CustomOverlay`에 React portal), 지도 밖으로 나가면 지도를 그만큼 옮긴다. 768px 미만에서는 지도 아래쪽에 고정한다. 내용: 사진(`ContentImage`), 이름, 분류와 지역, 있으면 `reason`, `담기`/`빼기`, `자세히 보기`(`/contents/[id]` 링크), 닫기. `Esc`, 빈 지도 누르기, 닫기로 닫고 핀에 포커스를 돌려준다. `담기`의 결과 문구는 `showNotice`로 알린다.
- `RegionDialog`를 늘 그린다(묻는 것이 없으면 아무것도 그리지 않는다. `damiStore`의 지역 확인 상태와 답하기를 바로 잇는다). 대화와 지난 대화 화면 어디서 담아도 물을 수 있고, 지도 화면을 벗어나면 `answerRegionConfirm(false)`로 끝낸다.
- 확대, 축소, `표시한 곳 모두 보기` 버튼을 둔다. 범례는 두지 않는다.
- 실패하면 "지도를 불러오지 못했어요"와 `다시 시도`(`retry`)를 보여 준다. 준비가 늦으면 그때의 장면을 그린다.

- [ ] 테스트(카카오는 `ChatMap.test.tsx`의 가짜를 쓴다): 숨겼다 보여도 `maps.Map`이 한 번만 만들어지고 중심이 그대로 / 크기 0에서 `setCenter`와 `setBounds`를 부르지 않는다 / `chat` → `history` → 같은 key의 `chat`으로 오면 맞추지 않고 전 중심으로 돌아간다 / 담기만 바뀌면 지도가 움직이지 않고 같은 핀 요소를 쓴다 / 핀을 누르면 `PlacePeek`이 뜨고 `Esc` 뒤 핀에 포커스 / SDK가 늦게 준비돼도 장면이 그려진다 / 실패 화면의 `다시 시도`
- [ ] 구현하고 `bunx vitest run src/components/map src/hooks/useKakaoMap.test.ts src/hooks/useRegionPlaces.test.tsx`가 통과한다

---

### Task 4: 공통 틀과 메뉴

**Files:**
- Modify: `components/layout/{AppShell,AppSidebar,MemberTopBar,Header}.tsx`와 그 테스트, `app/globals.css`, `lib/memberHint.ts`와 테스트, `app/dashboard/_components/HomeLayout.tsx`, `components/BasketFab.tsx`, `app/itinerary/_components/ActionBar.tsx`, `app/itinerary/_components/ItineraryClient.tsx`(높이 class만), `100dvh`를 쓰는 다른 화면의 높이 class
- Create: `components/layout/{BottomTabBar,HomeViewToggle,NoticeHost}.tsx`와 테스트, `components/layout/shell.module.css`

**Interfaces:**
- Consumes: Task 1의 `mapRouteOf`, `useMapStageStore`의 `panel`, `MapStage`, `useNoticeStore`, `damiStore.newTalk()`
- Produces: `HomeViewToggle(props: { current: "dashboard" | "map"; className?: string })`, CSS 값 `--tabbar-h`, `--bottom-inset`, 지도 화면 틀의 `data-map-route`, `data-panel`

구조(바뀌지 않는 자리에 둔다. 켜고 끄는 것은 `조건 && 요소`로만 한다):

```tsx
<div className="flex min-w-0 flex-1 flex-col">
  {guest header}{member top bar — 지도 화면에서는 그리지 않는다}
  <div data-slot="app-stage" data-map-route={route ?? undefined} data-panel={panel ?? undefined}>
    <div data-slot="app-column">{app-body(children)}{footers}</div>
    {hasShownMap && <MapStage isVisible={route !== null} />}
  </div>
  {member && <BottomTabBar />}
  <NoticeHost />
</div>
```

- `data-panel`: `history`는 늘 `open`, `chat`은 `mapStageStore.panel`. `null`이면 붙이지 않고, CSS는 `html[data-talk]`이 있으면 열린 것으로 그린다. `PRE_PAINT_SCRIPT`가 `sessionStorage["pick-trip-talk-current"]`의 `owner`와 `MEMBER_HINT_KEY`의 값이 같을 때(둘 다 없으면 비로그인으로 같다) `html[data-talk]`을 붙인다.
- 지도 화면의 배치: `app-stage` 높이 `calc(100dvh - var(--header-h) - var(--tabbar-h))`, 넘침 숨김. 열렸을 때 1024px 이상은 왼쪽 420px 열과 나머지 지도, 768~1023px은 위 지도 42%와 아래 열 58%, 768px 미만은 아래 시트 62%(높이 560px 이하 화면은 100%)이고 지도는 시트 위까지다. 떠 있을 때는 지도가 전체, 열은 지도 위에 투명하게 겹치고 `pointer-events: none`이다(안의 요소가 스스로 켠다). `scrollbar-gutter: auto`는 `html:has([data-map-route])`에만 건다.
- `--tabbar-h`는 기본 `0px`, `html[data-member]`의 768px 미만에서 `calc(56px + env(safe-area-inset-bottom))`. `--bottom-inset`은 기본 `env(safe-area-inset-bottom)`, 탭이 있을 때 `0px`. 틀이 없는 화면(`BARE_STYLE`)은 탭이 없는 값으로 되돌린다. 아래에 붙는 것과 `100dvh` 높이는 이 값을 쓴다. `html[data-member]`의 좁은 지도 화면에서는 `--header-h`를 0으로 둔다.
- 사이드바: `새 대화` / `홈`(`/dashboard` 아래이거나 주소가 정확히 `/chat`일 때 현재) `탐색` `대화`(`/chat/history`) `바구니` / 작은 제목 `모아 둔 것` 아래 `모아보기` `저장한 일정` / `내 정보`, 로그아웃. "지금 대화"는 없앤다. `새 대화`가 `false`를 받으면 옮기지 않고 `showNotice("답을 기다리는 중이에요. 답이 오면 새로 시작할 수 있어요.")`.
- 하단 탭: `홈` `탐색` `대화` `바구니` `내 정보`, `nav`의 이름은 "하단 메뉴", 현재 탭은 사이드바와 같은 규칙의 `aria-current="page"`. 화면 아래에 고정하고(`fixed inset-x-0 bottom-0 md:hidden`), 지도 화면이 아닌 곳은 본문 열 아래에 `--tabbar-h`만큼 여백을 둔다. 붙어 있는 `ActionBar`와 `HomeLayout`의 `dock`은 `bottom: var(--tabbar-h)`로 올린다. 바구니에는 담은 수. 폭 320px에서 넘치지 않는다.
- `HomeViewToggle`: `대시보드`(`/dashboard`)와 `지도`(`/chat`) 두 링크, 현재 것은 `aria-current="page"`. `HomeLayout`의 제목 오른쪽에 둔다. 자리표시로 그릴 때는 링크 대신 같은 크기의 빈 상자를 둔다.
- `Header`는 `/chat/history`에서도 `/chat`과 같은 모양이다. `FOOTERLESS_PATHS`에 `/chat/history`를 더한다.
- `NoticeHost`: `role="status"`, 오른쪽 아래. 768px 미만에서는 하단 탭과 입력창 위.

- [ ] 테스트: 지도 화면과 아닌 화면을 오가도 `children`이 다시 마운트되지 않는다 / 한 번 지도 화면에 간 뒤 `/dashboard`에서도 `MapStage`가 남고 `isVisible`이 `false` / 메뉴 순서와 현재 표시 / 기다리는 중의 `새 대화` / `data-talk`의 주인 견주기 세 경우 / 비로그인에는 탭과 전환이 없다
- [ ] 구현하고 `bunx vitest run src/components/layout src/lib/memberHint.test.ts src/app/dashboard src/app/itinerary`가 통과한다

---

### Task 5: 대화 저장소

**Files:**
- Modify: `stores/damiStore.ts`와 테스트, `hooks/useDamiChat.ts`와 테스트, `hooks/useAuth.tsx`와 테스트, `lib/dami/chat.ts`와 테스트, `lib/dami/actions.ts`(이유 짝짓기에 필요할 때만)
- Delete: `lib/dami/chatStorage.ts`와 테스트

**Interfaces:**
- Consumes: Task 2의 저장 함수 전부, Task 6의 `DamiSendInput`(`mapView?: DamiMapView | null`)과 `ConditionChange`, `showNotice`
- Produces:

```ts
// damiStore에 더하거나 바꾼다. hydrate()는 없앤다.
talkId: string | null; isReopened: boolean; frozenSnapshot: DamiSnapshot | null; talks: TalkSummary[];
hydrated: boolean;                       // 불러오기를 마쳤는지. false이면 목록과 대화가 아직 없다
startGuest(): void;                      // 아직 불러오지 않았을 때만 비로그인 대화를 불러온다
claim(uid: string): void;                // 비로그인 대화·여행을 옮기고 그 회원의 것을 불러온다
release(): void;                         // 로그아웃: 화면과 지금 여행만 비운다. 저장된 대화는 남긴다
forget(): void;                          // 탈퇴: 저장된 대화까지 지운 뒤 release()
openTalk(id: string): boolean;           // 기다리는 중이거나 없으면 false
removeTalk(id: string): (() => void) | null; // 되돌리는 함수. 기다리는 중인 지금 대화면 null
removeAllTalks(): boolean;
send(text: string, requester: DamiRequester, options?: { mapView?: DamiMapView | null }): Promise<void>;
changeConditions(steps: DamiStep[]): Promise<boolean>; // 그만두거나 실패하면 false. 변경 카드를 붙이지 않는다

// lib/dami/chat.ts
export function numberedPlaces(messages: DamiMessage[],
  options?: { tripRegion: Region | null; isMoving: boolean }):
  { messageId: string; places: DamiPlace[] } | null;

// hooks/useDamiChat.ts가 돌려주는 것에 더한다
isReopened: boolean; frozenSnapshot: DamiSnapshot | null; tripRegion: Region | null;
send(text: string, options?: { mapView?: DamiMapView | null }): void;
applyCondition(change: ConditionChange, mapView: DamiMapView | null): Promise<void>;
changeConditions(steps: DamiStep[]): Promise<boolean>;
talkId: string | null; talks: TalkSummary[]; newTalk(): boolean;
// 이미 돌려주는 값은 그대로 둔다
```

규칙:
- 저장은 늘 상태의 `owner`로 한다. 세션이 끝나도 `owner`는 바뀌지 않으므로 회원의 목록에 남는다. `useAuth`는 회원이면 `claim`, 로그아웃과 다른 탭의 로그아웃이면 `release`, 탈퇴면 `forget`을 부른다. 세션 확인이 끝났는데 회원이 아니면(실패 포함) `useAuth`가 `startGuest`를 부른다. 그래서 어느 화면을 먼저 열어도 목록이 준비된다.
- `claim`: `hydrated`이고 메시지가 있는 비로그인 대화면 그대로 이어 간다. 이미 이 회원의 것이면 아무것도 하지 않는다. 그 밖에는(아직 불러오지 않음, 비로그인의 빈 화면, 다른 회원의 것) 화면을 비우고 `readCurrentTalk()`이 이 회원의 것일 때만 불러온다. 로그인하러 다녀온 경우도 있으므로 `readCurrentTalk()`의 주인이 비로그인이면 `moveGuestTalks` 뒤 주인을 `uid`로 고쳐 불러온다. 화면을 비울 때 저장된 여행을 지우지 않는다. 여행은 `claimTrip(uid)` 뒤 `loadTrip`으로 읽는다.
- 예전 `sessionStorage` 대화는 `startGuest`와 `claim`에서 한 번 `takeLegacyChat`으로 꺼내 그 주인의 목록에 저장한다. 주인이 지금 사람과 같거나 없으면 이어서 열고 조건도 지금 여행으로 옮긴다. 다른 사람의 것이면 조건은 버리고 화면에 열지 않는다.
- 지금 여행을 읽을 때는 `latestBasket()`처럼 저장소와 먼저 맞춘다. 여행이 바뀌면 `saveTrip`을 부른다. `reset()`은 여행을 비우고 새 `talkId`로 시작하며, 앞 대화는 이미 저장돼 있다.
- `openTalk`은 `restoreMessages`를 거치고 `frozenSnapshot`에 저장된 값을 둔다. `send`, `retry`를 하면 `isReopened`를 끄고 `frozenSnapshot`으로 직전 답을 굳힌다. `undo`, `applyAction`은 다시 연 동안 아무것도 하지 않는다. 새로고침으로 불러온 대화는 `CurrentTalk.isReopened`를 따른다.
- `send`는 `options.mapView`가 있을 때만 `sentFrom`을 남긴다. `retry`는 마지막 내 말의 `sentFrom`을 쓰되 지금 여행 지역이 `sentFrom.region`과 다르면 뺀다. `sendDraft`는 범위를 넘기지 않는다.
- 답을 적용한 뒤 그 메시지에 `tripRegion`을 남긴다. 지역 확인에서 그만두면 `declined: true`를 남긴다. `reply.companionNote`는 `companionNote` 단계로 마지막에 적용한다. `action.reason`은 그 action이 만든 변경 줄의 `reason`으로 넣는다.
- `numberedPlaces`: `declined`인 답과 `isMoving`일 때의 마지막 답을 건너뛴다. `tripRegion`이 저장돼 있고 지금과 다르며 추천한 곳이 지금 지역에 하나도 없으면 건너뛴다. `options`가 없으면 지금과 같다.
- 저장에 실패하면 `showNotice("이 브라우저에 대화를 저장하지 못했어요. 지금 대화는 계속할 수 있어요.")`를 대화마다 한 번만 띄운다.

- [ ] 테스트: Review Focus 1, 2, 4 / 로그아웃 뒤 같은 회원이 돌아오면 목록이 있고 다른 회원에게는 없다 / 세션이 끝난 뒤 보낸 말이 회원 목록에 저장되고 비로그인 목록은 비어 있다 / 기다리는 중 `newTalk`과 `openTalk`은 `false` / 다시 연 대화에서 `undo`가 아무것도 바꾸지 않는다 / 하동 여행 중 영주 대화를 열어도 여행과 바구니가 그대로 / `retry`의 범위 두 경우 / `sendDraft`에 범위가 없다 / 지역 변경을 그만두면 `changeConditions`가 `false` / 핀을 걷는 네 경우
- [ ] 구현하고 `bunx vitest run src/stores src/hooks src/lib/dami`가 통과한다

---

### Task 6: 요청과 조건 고치기의 규칙

**Files:**
- Modify: `services/damiService.ts`와 테스트
- Create: `lib/dami/conditions.ts`, `lib/dami/conditionEdit.ts`와 각각의 테스트
- 참고(읽기만): 저장소 루트의 `app/utils/{damiConditions,mapConditionEdit}.ts`와 테스트, `app/services/damiService.ts`

**Interfaces (Produces):**

```ts
// DamiSendInput: mapView?: DamiMapView | null
// 요청 본문: mapView는 값이 있을 때만 싣는다. trip.companionNote는 companion이 없고 값이 있을 때만 싣는다(20자까지).
// lib/dami/conditions.ts
export interface ConditionChip { key: DamiCondition; label: string }
export function conditionChips(reply: Pick<DamiReply, "conditions" | "actions" | "companionNote">,
  trip: DamiTrip, region: Region | null): ConditionChip[];
// lib/dami/conditionEdit.ts
export interface ConditionChange { steps: DamiStep[]; prompt: string; withMapView: boolean }
export interface ConditionOption { key: string; label: string; isSelected: boolean; change: ConditionChange | null }
export interface ConditionEditState { trip: DamiTrip; region: Region | null; hasBasketItems: boolean; isMapAvailable: boolean }
export const CONDITION_TITLES: Record<DamiCondition, string>;
export function conditionOptions(c: "MAP_AREA" | "REGION" | "COMPANION" | "TRAVEL_MODES", s: ConditionEditState): ConditionOption[];
export function dateChange(next: TripDate, current: TripDate | null, hasPlaces: boolean): ConditionChange | null;
export function styleChange(picked: DamiStyle[], current: DamiStyle[]): ConditionChange | null;
export function conditionRemoval(c: DamiCondition, s: ConditionEditState): ConditionChange | null;
```

칩의 글, 선택지의 순서, 보낼 말, 뺄 수 없는 조건은 앱과 글자까지 같게 한다. `MAP_AREA` 칩만 시안대로 "지도에 보이는 곳"이라고 쓴다. 받은 `conditions`에서 모르는 값은 버리고, 필드가 없으면 `null`이다. `reason`은 문자열일 때만 받는다.

- [ ] 테스트: 앱의 두 테스트 파일에 있는 경우를 웹 타입으로 옮긴다 / 본문에 `mapView`와 `companionNote`가 없을 때 지금 본문과 똑같다 / 동행이 있으면 `companionNote`를 싣지 않는다 / 바구니에 담은 곳이 있으면 지역 빼기는 `null`
- [ ] 구현하고 `bunx vitest run src/services/damiService.test.ts src/lib/dami/conditions.test.ts src/lib/dami/conditionEdit.test.ts`가 통과한다

---

### Task 7a: 대화 화면

**Files:**
- Modify: `app/chat/_components/{ChatClient,ChatHeader,MessageList,Composer,ChangeCard}.tsx`와 테스트, `chat.module.css`, `parts/{PlaceList,ComparePart,DamiSurfaceView}.tsx`와 테스트, `app/chat/_lib/mapPins.ts`와 테스트
- Create: `app/chat/_components/{ChatStart,FoldedBar,ConditionChips,ConditionEditor,ReopenedNote}.tsx`와 테스트
- `ChatClient`에서 그리던 `RegionDialog`는 뺀다(`MapStage`가 그린다). 이 대화상자가 필요한 테스트는 함께 그려 확인한다
- Delete: `ChatMap.tsx`, `ChatMap.test.tsx`, `chat-map.module.css`

**Interfaces:**
- Consumes: Task 3 `useRegionPlaces`, Task 1 `useMapStageStore`, Task 4 `HomeViewToggle`, Task 5 `useDamiChat`, Task 6의 조건 함수
- Produces: `app/chat/_lib/mapPins.ts`의 `buildScenePins(input: { numbered: DamiPlace[]; basket: BasketItem[]; places: Content[]; coords: Map<string, LatLng | null> }): ScenePin[]`(Task 7b도 쓴다)

동작:
- 장면(`owner: "chat"`)은 번호 핀(추천), 담은 곳의 작은 핀, 지역 장소의 작은 핀을 겹치지 않게 넣는다. 번호는 카드와 같고, 좌표 없는 추천도 번호를 차지한다. `fit.key`는 추천이 있으면 그 대화와 추천 장소 id, 없으면 지역이다. 지역 장소를 더 받을 때마다 다시 맞추지 않는다. 작은 핀의 지역은 다시 연 대화면 그 대화의 지역, 아니면 여행 지역, 없으면 `REGIONS[0]`이다.
- 묻기 전(`panel: "floating"`): `ChatStart`가 요약("지금 지도에 보이는 곳은 24곳이에요", 다 받기 전과 지도 실패에는 수를 말하지 않는다. 장소를 받지 못했으면 "장소를 불러오지 못했어요"와 `다시 시도`), 지역 바꾸기(`changeConditions([{ kind: "region", … }])`), 예시 칩(누르면 입력창에 채우고 포커스), 입력창을 그린다. 비로그인이고 저장된 대화가 있으면 `지난 대화` 링크를 둔다.
- 물은 뒤(`panel: "open"`): 머리글, 대화, 입력창. 머리글에는 `새 대화`(기다리는 중이면 알림), `지난 대화` 링크, `대화 접기`. 접으면 `FoldedBar`에 "추천한 4곳을 지도에 표시했어요"(추천이 없으면 "담이와 나눈 대화가 있어요")와 `이어 보기`, 입력창이 남고 쓰던 글과 스크롤을 잃지 않는다. 접은 채 물으면 다시 열린다. 기다리는 중임도 보인다.
- 회원이면 지도 위 왼쪽 위(좁은 화면은 가운데 위)에 `HomeViewToggle current="map"`.
- 카드에 마우스나 포커스를 두면 `hover(id)`, 핀을 고르면 짝이 되는 카드가 강조되고 `scrollIntoView({ block: "nearest" })`. 카드의 이름 링크는 지금처럼 상세로 간다.
- 보내기: 입력창, 제안 칩, 부품의 질문은 지도가 보이고 `bounds`가 있으면 넘긴다. 조건 칩은 `ConditionChange.withMapView`를 따른다.
- 조건 칩은 마지막 답에만, 다시 연 대화가 아닐 때, 기다리는 중이 아닐 때 누를 수 있다. 누르면 그 자리에 `ConditionEditor`가 열린다(날짜는 지금의 `DatePart`를 쓴다). 고르면 닫히고 포커스는 입력창으로 간다. `Esc`로 닫으면 칩으로 돌아간다.
- 다시 연 대화: 날짜·동행·미리보기는 `frozenSnapshot`으로 그리고 누를 수 없다. `이대로 일정 만들기`와 `이 일정으로 만들기`, 되돌리기, 조건 칩은 그리지 않는다. 담기는 된다(부품의 `disabled`를 조건용과 담기용으로 나눈다). 지역이 다르면 `ReopenedNote`: "지금 여행은 하동이에요. 이 대화는 영주 이야기예요. 이어서 물으면 하동 여행으로 답해요."와 `영주로 바꾸기`. 여행 지역이 없으면 그리지 않는다.
- 대화를 바꿔도 지난 답이 새로 온 것처럼 움직이지 않게 `MessageList`를 `talkId`로 나눈다.
- 알림은 `showNotice`로 옮기고 화면 안의 알림 줄은 없앤다. 변경 카드의 줄에 `reason`이 있으면 아래에 작게 적는다. 내 말풍선은 `bg-primary text-primary-foreground`.
- `/chat`을 떠나도 장면을 지운다(`clearScene("chat")`). 새 장면이 이미 있으면 그대로다.

- [ ] 테스트: 예시를 누르면 보내지 않고 입력창에 들어간다 / 카드 번호와 장면의 번호가 같다(좌표 없는 추천을 하나 낀 경우 포함) / 보낼 때 범위를 넘기고 지도 실패면 넘기지 않는다 / 조건 칩에서 부모님을 고르면 "부모님과 함께 갈 만한 곳으로 다시 골라 줘"를 보낸다 / 다시 연 대화에서 날짜는 못 누르고 담기는 된다 / 지역이 다른 대화의 안내와 바꾸기 / 접었다 펴도 쓰던 글이 남는다 / 날짜 없이 `이대로 일정 만들기`를 누르면 대화에서 날짜를 묻는다
- [ ] 구현하고 `bunx vitest run src/app/chat`가 통과한다

---

### Task 7b: 지난 대화 화면

**Files:**
- Create: `app/chat/history/page.tsx`(제목 "지난 대화", `robots: { index: false }`, `KakaoMapsPreload`), `app/chat/history/_components/{HistoryClient,TalkRow}.tsx`와 테스트
- 읽기만: Task 7a의 `buildScenePins`가 아직 없으면 `ScenePin[]`을 직접 만든다(번호는 1부터, 좌표 없는 곳은 빼되 번호는 차지한다)

**Interfaces:** Consumes: Task 5의 `talks`, `openTalk`, `removeTalk`, `removeAllTalks`, `newTalk`, `talkId`, Task 2의 `loadTalk`, `groupTalks`, `talkMeta`, `numberedPlaces`

동작:
- 머리글 `대화`, `새 대화`(되면 `/chat`으로), 오늘·어제·이전 묶음, 한 줄에 제목·메타·사진·지우기. 지금 대화는 `aria-current="true"`. 아래에 "이 브라우저에만 저장돼요. 최근 30개까지 남아요."와 `모두 지우기`(`AlertDialog`로 먼저 묻는다).
- 마우스를 올리거나 포커스를 두면 그 대화의 추천을 장면(`owner: "history"`, `fit.key`는 대화 id)으로 놓는다. 처음에는 맨 위 대화다. 추천이 없으면 핀 없이 보던 곳을 지킨다.
- 줄을 누르면 `openTalk` 뒤 `/chat`. 지금 대화면 다시 연 것으로 바꾸지 않고 `/chat`으로만 간다. 기다리는 중이면 `showNotice("답을 기다리는 중이에요. 답이 오면 다른 대화를 열 수 있어요.")`.
- 지우면 `showNotice("대화를 지웠어요", { label: "되돌리기", … })`, 포커스는 다음 줄로 간다. 지금 대화를 지우면 화면도 새 대화가 된다.
- 비었으면 "아직 나눈 대화가 없어요"와 `담이에게 물어보기`(`/chat`). 불러오기 전에는 자리표시를 그린다. 비로그인도 쓴다.

- [ ] 테스트: 묶음과 메타 / 포커스에 장면이 바뀐다 / 열기, 지금 대화 열기, 기다리는 중 열기 / 지우고 되돌리기 / 모두 지우기 확인 / 빈 목록 / `searchIndexing.test.ts`가 통과한다
- [ ] 구현하고 `bunx vitest run src/app/chat/history src/app/searchIndexing.test.ts`가 통과한다

---

### Task 8: 통합과 문서

**Files:** 앞 작업의 모든 파일, `docs/adr/client/0002-one-map-in-app-shell.md`, `docs/adr/README.md`, `.agents/rules/client/file-structure.md`(구조가 달라진 곳만), `.agents/docs/client/`에서 달라진 동작

- [ ] `bunx tsc --noEmit`, `bun run lint`, `bun run test`, `bun run build`를 함께 돌리고 모두 통과시킨다
- [ ] 쓰이지 않는 파일과 export를 지운다(`ChatMap`, `chatStorage`, 쓰지 않는 CSS class)
- [ ] ADR 0002를 쓴다: 지도를 라우트 그룹이 아니라 `AppShell`에 둔 까닭, 버린 두 방법, 장면의 주인 규칙. 형식은 `docs/adr/README.md`를 따른다
- [ ] 고친 기존 테스트의 목록을 보고한다

### 끝난 뒤의 확인 (메인 세션)

- 여러 관점의 코드 검토와 agy 교차검증, 지적 수정, 수정분 재검토
- 실제 브라우저 1440·1180·820·390px: 로그인·비로그인, 기다리는 중, 지도 실패, 지난 대화, 화면 이동 뒤 지도 유지
