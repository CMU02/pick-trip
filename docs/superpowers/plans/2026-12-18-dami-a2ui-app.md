# 담이 A2UI 부품 조합 — 앱 구현 계획 (이슈 #267)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 서버(#265)가 담이 응답 `a2ui`에 싣는 A2UI v1.0 surface를 앱이 해석해 담이 답 아래에 여행 부품 7종으로 그리고, 부품 조작을 기존 적용 경로로 처리한다.

**Architecture:** `damiService`가 응답의 `a2ui`를 순수 해석기(`parseDamiSurface`)로 `DamiSurface`(검증된 부품 목록 + 장소·비교 데이터 + 초기 여행값)로 바꿔 `DamiReply.surface`에 싣는다. 화면 판단(고정 블록 숨김, 활성·동결 값, 달력 탭)은 순수 함수로 두고 Vitest로 검증한다. 부품 컴포넌트는 그 결과를 그리기만 한다. 날짜·동행 조작은 `DamiAction`으로 바꿔 `applyDamiReply` 경로를 타고, 변경 카드는 그 답의 `changes` 배열에 붙는다.

**Tech Stack:** Expo SDK 54 / React Native 0.81 / React 19, TypeScript 5, styled-components 6, react-native-reanimated ~4.1.1, expo-linear-gradient ~15.0.8, Vitest(node 환경), Biome 2, Bun.

**Spec:** `docs/superpowers/specs/2026-12-18-dami-a2ui-design.md` ("앱 렌더러", "부품 조작 처리", "스켈레톤과 애니메이션", "테스트 — app"). 서버 출력 모양은 `server/src/main/java/travel_agency/pick_trip/domain/dami/ui/DamiUiAssembler.java`의 `message()`·`component()`가 기준이다.

## Global Constraints

- catalogId는 `pick-trip:dami-travel/1`, 메시지 `version`은 `"1.0"`만 받는다. 그 밖의 메시지 종류(`updateComponents`, `updateDataModel`, `deleteSurface`, 함수 호출)는 무시한다.
- 부품 이름은 서버 카탈로그 `server/src/main/resources/a2ui/dami-travel-catalog.json`의 `components` 키(7종 + `Stack`)와 같아야 한다.
- `@path`는 JSON Pointer(RFC 6901) 읽기만 지원한다. 부품은 surface 데이터에 쓰지 않는다.
- `root` 없음, 끊긴 자식 참조, 순환, 자식 0개인 `Stack`이면 surface 전체를 버린다(고정 화면으로 돌아간다). 모르는 부품, 필수 값이 빠진 부품은 그 부품만 건너뛴다. 건너뛴 뒤 남은 부품이 없으면 surface 없음으로 본다.
- 동행 선택지는 `with_kids`·`with_parents`·`whole_family` 세 가지뿐이다(API `WITH_CHILD`·`WITH_PARENTS`·`WHOLE_FAMILY`, ADR 0024). 고른 칩을 다시 눌러도 해제하지 않는다.
- 날짜 문구: `5월 2일(토) → 5월 3일(일) · 1박 2일`, 당일치기는 `5월 2일(토) · 당일치기`. 박 수는 0~30.
- 고정 문구: 주버튼 `이 일정으로 만들기`, 묻기 머리 `담이에게`, 동행 제목 `누구와 가세요?`, 달력 안내 `시작일을 눌러 주세요` / `끝나는 날을 눌러 주세요`, 미리보기 안내 `정확한 시간은 일정을 만들면 나와요`.
- 스켈레톤 반짝임 색 #ECECEC→#F4F4F4, Reanimated `withRepeat(withTiming(...))` + `expo-linear-gradient`. 부품 등장 `FadeInDown`, 부품 사이 60ms. `useReducedMotion()`이 true면 반짝임·등장 효과를 끈다.
- 새 의존성을 추가하지 않는다(moti, skeleton 패키지 금지).
- 검증 명령(`app/`에서): `bunx tsc --noEmit`, `bun run lint`, `bun run test:run`. 새 worktree에서는 저장소 루트에서 `bun install`을 먼저 한다.
- Vitest는 node 환경이라 RN 컴포넌트를 렌더링하지 않는다. 판단은 `.ts` 순수 함수로 빼서 테스트하고, `.tsx`는 그 결과를 그리기만 한다.
- 커밋: `<type>(dami): <한국어 제목>` + 본문(왜) + 푸터 `#267`. AI 서명·출처 표기(Co-Authored-By, Claude-Session, 세션 URL 등)는 절대 넣지 않는다. push하지 않는다.
- 시안: Figma fileKey `uo8esxICkQgHAVrLTnH79t`, 화면 보드 `248:497`, 부품 카탈로그 `248:337`. 시안의 혼자·친구·연인 동행과 일정미리보기의 시각 열은 쓰지 않는다(스펙 우선).

## Review Focus

1. 서버가 보낸 `PlaceCard`가 앱 해석에서 버려진 경우(장소 변환 실패 등): 고정 장소 블록이 지금처럼 그려져야 한다 → Task 3 `replyLayout` 테스트 `places shown in fixed block when PlaceCard part was dropped`.
2. 비활성(지난 답)이나 대기 중 surface의 부품 조작: 아무것도 적용하지 않는다 → Task 2 `applySurfaceActions` 테스트 `ignores inactive reply` / `ignores while pending`.
3. 달력에서 지난 날짜, 30박 초과 범위, 시작일보다 앞 날 탭: 지난 날은 무시, 30박 초과와 앞 날은 새 시작일 → Task 3 `nextDateSelection` 테스트.
4. `a2ui` 필드가 없는 응답(구 서버)이나 배열이 아닌 값: `surface: null`, 나머지는 지금과 같다 → Task 1 `parseDamiSurface` / `sendDamiMessage` 테스트.
5. 한 답에 담이 action 변경과 부품 변경이 모두 생긴 경우: 마지막 변경만 되돌릴 수 있다 → Task 2 `undo targets only the last change of the latest reply`.

---

## File Structure

| 파일 | 책임 | 작업 |
|---|---|---|
| `app/types/damiSurface.ts` (새) | `DamiPart`, `DamiSurface`, `DamiSurfaceTrip`, `DamiSurfaceValues` 타입 | 1 |
| `app/constants/damiCatalog.ts` (새) | `DAMI_CATALOG_ID`, `DAMI_PART_KINDS` | 1 |
| `app/components/dami/a2ui/parseSurface.ts` (새) + `.test.ts` | `readPointer`, `parseDamiSurface` | 1 |
| `app/types/dami.ts` | `DamiReply.surface` 추가 | 1 |
| `app/services/damiService.ts` (+ test) | 요청 `supportedCatalogIds`, 응답 `a2ui` 해석 | 1 |
| `app/services/damiActions.ts` | `COMPANION_FROM_API` export | 1 |
| `app/hooks/useDamiChat.ts` (+ test) | `changes[]`, `activeSurfaceReply`, 동결, history 장소, `applySurfaceActions`, `toSurfaceValues`, 훅 `applyParts` | 2, 6 |
| `app/components/dami/a2ui/surfaceRules.ts` (새) + `.test.ts` | `replyLayout`, `placeCardPlaces`, `nextDateSelection`, `surfaceValues`, `surfaceDateAction`, `companionTapAction`, `formatDamiTripRange`, `planPreviewSummary` | 3 |
| `app/hooks/useDamiPlaceActions.ts` (새) | `DamiChat`의 담기·모두 담기·일정 만들기·안내 로직 | 4 |
| `app/components/dami/DamiPlaceBlock.tsx` (새) | 장소 목록 + 모두 담기 + 이대로 일정 만들기 블록 | 4 |
| `app/components/dami/a2ui/*.tsx` (새) | 부품 6종(PlaceCard는 `DamiPlaceBlock`), `DamiSurfaceView`, `SkeletonBox`, `DamiReplySkeleton` | 5 |
| `app/components/dami/DamiChat.tsx` | 배치·연결 | 2(최소), 4, 6 |

순서: Task 1 → (Task 2 ∥ Task 3) → (Task 4 ∥ Task 5) → Task 6. Task 5는 새 파일만 만든다.

---

### Task 1: 계약 타입·해석기·서비스

**Files:**
- Create: `app/types/damiSurface.ts`, `app/constants/damiCatalog.ts`, `app/components/dami/a2ui/parseSurface.ts`, `app/components/dami/a2ui/parseSurface.test.ts`
- Modify: `app/types/dami.ts`, `app/services/damiService.ts`, `app/services/damiService.test.ts`, `app/services/damiActions.ts`, `DamiReply`를 만드는 테스트 픽스처(`hooks/useDamiChat.test.ts`의 `reply()` 등 — `surface: null` 추가)

**Interfaces:**
- Produces (`app/types/damiSurface.ts`):
  ```ts
  export type DamiPartKind = 'PlaceCard' | 'DatePicker' | 'CompanionPicker' | 'PlaceCompare'
    | 'PlanPreview' | 'AskDami' | 'PrimaryButton';
  export type DamiPart =
    | { kind: 'PlaceCard'; id: string; placeIds: string[] }
    | { kind: 'DatePicker'; id: string }
    | { kind: 'CompanionPicker'; id: string; options: CompanionType[] }
    | { kind: 'PlaceCompare'; id: string; placeIds: [string, string]; recommendId: string | null; reason: string | null }
    | { kind: 'PlanPreview'; id: string }
    | { kind: 'AskDami'; id: string; question: string }
    | { kind: 'PrimaryButton'; id: string };
  export interface DamiSurfaceTrip { startDate: string | null; nights: number | null; companion: CompanionType | null; travelModes: TravelMode[] }
  export interface DamiSurface {
    surfaceId: string;
    parts: DamiPart[];                                   // root Stack 자식 순서
    places: Record<string, { content: Content; reason: string }>;
    compareFacts: Record<string, string[]>;              // contentId → 비교 줄(최대 3)
    trip: DamiSurfaceTrip;                               // dataModel.trip을 앱 값으로 바꾼 초기값
  }
  // 부품이 그리는 여행 값. 활성이면 앱 상태, 비활성이면 동결 스냅숏에서 온다.
  export interface DamiSurfaceValues {
    tripDate: { startDate: string; nights: number } | null;  // startDate 'YYYY-MM-DD'
    companion: CompanionType | null;
    travelModes: TravelMode[];
    basket: { contentId: string; title: string; thumbnailUrl: string | null; desiredStayMinutes: number | null }[];
  }
  ```
- Produces: `DAMI_CATALOG_ID = 'pick-trip:dami-travel/1'`, `DAMI_PART_KINDS: readonly DamiPartKind[]` (위 7개, 카탈로그 순서), `readPointer(root: unknown, pointer: string): unknown`, `parseDamiSurface(a2ui: unknown): DamiSurface | null`, `DamiReply.surface: DamiSurface | null`, `services/damiActions.ts`의 `export const COMPANION_FROM_API`.

- [ ] **Step 1: 실패하는 테스트 작성** — `parseSurface.test.ts`. 픽스처는 서버 `DamiUiAssembler.message()` 모양 그대로 쓴다(`components[0]`이 `{id:'root', component:'Stack', children:['c1',…]}`, 부품 `places:{'@path':'/placeList'}`, `facts:{'@path':'/compare'}`, `action:{event:{name:…}}`, `dataModel:{trip, placeList, places:{id:{content:ContentSummaryResponse, reason}}, compare}`). `vi.mock('../../../services/apiClient', () => ({ apiClient: {} }))`.
  - `parses server surface into parts in root order`: 7종이 순서대로, `CompanionPicker.options`가 `['with_kids','with_parents','whole_family']`, `PlaceCompare.recommendId`·`reason` 유지, `places[id].content.id === id`, `compareFacts`, `trip.companion === 'with_kids'`(API `WITH_CHILD`), `trip.travelModes`.
  - `returns null for` 각각: `a2ui`가 배열 아님/`undefined`, `version !== '1.0'`, 다른 `catalogId`, `root` 없음, `root.children`에 없는 id, 순환(`c1`이 `Stack`이고 `children:['root']`), `children: []`, 모든 부품이 건너뛰어짐.
  - `skips only` 각각: 모르는 `component`, 중첩 `Stack`, `AskDami` 질문 31자·빈 문자열·줄바꿈, `PrimaryButton` intent가 `MAKE_PLAN` 아님, `PlaceCompare` id가 1개·같은 id 두 개·`places`에 없는 id, `PlaceCard` `/placeList`가 비었거나 `places`에 없는 id만 있음, `DatePicker`/`CompanionPicker` action 이벤트 이름이 다름 — 나머지 부품은 남는다.
  - `drops recommendId outside the pair`: `recommendId`가 두 id가 아니면 `null`.
  - `CompanionPicker options`: 모르는 값은 빼고, `options` 없으면 세 값 전부, 걸러서 0개면 부품을 건너뛴다.
  - `place entries that fail conversion are left out`: `content`가 `null`이거나 `region` 없는 항목은 `places`에서 빠진다(예외를 던지지 않는다).
  - `readPointer`: `''` → 루트, `/a/0`, `~1`·`~0` 해제(`/a~1b` → 키 `a/b`), 없는 경로 → `undefined`, `/`로 시작하지 않으면 `undefined`.
  - `catalog part names match server catalog`: `fs.readFileSync(path.resolve(__dirname, '../../../../server/src/main/resources/a2ui/dami-travel-catalog.json'))`의 `Object.keys(catalog.components).sort()`가 `[...DAMI_PART_KINDS, 'Stack'].sort()`와 같다.
  - `damiService.test.ts`: 요청 본문에 `supportedCatalogIds: ['pick-trip:dami-travel/1']`, 응답에 `a2ui`가 없으면 `surface: null`, 있으면 `surface.parts` 길이 확인.
- [ ] **Step 2: 실패 확인** — `cd app && bun run test:run components/dami/a2ui/parseSurface.test.ts services/damiService.test.ts` → 모듈 없음으로 실패.
- [ ] **Step 3: 구현** — `parseDamiSurface`는 배열에서 조건에 맞는 첫 `createSurface`만 본다. 순환은 `root`에서 `children`을 깊이 우선으로 따라가며 경로 위에 다시 나온 id로 판단한다. 장소 변환은 `toContent`를 `try/catch`로 감싼다. 동행은 `COMPANION_FROM_API`로 바꾸고 모르면 `null`. `AskDami` 질문은 `trim` 후 1~30자(코드 포인트), 줄바꿈 문자(`\n \r \u000B \f \u0085    `)가 있으면 건너뛴다. 모든 접근은 `unknown`을 좁혀서 한다(`any` 금지). `sendDamiMessage`는 본문에 `supportedCatalogIds: [DAMI_CATALOG_ID]`를 넣고, 응답 타입에 `a2ui?: unknown`을 더해 `surface: parseDamiSurface(data.a2ui)`를 돌려준다.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, 이어서 `bunx tsc --noEmit && bun run lint && bun run test:run` 전부 통과.
- [ ] **Step 5: 커밋** — `feat(dami): 담이 응답의 A2UI surface를 해석해 답에 싣기` (#267)

---

### Task 2: 대화 상태 — 변경 여러 개, 활성 surface, 동결, 부품 조작

**Files:**
- Modify: `app/hooks/useDamiChat.ts`, `app/hooks/useDamiChat.test.ts`, `app/components/dami/DamiChat.tsx`(컴파일 유지만: `message.change` → `message.changes`의 각 카드, `isLatest`는 아래 규칙)

**Interfaces:**
- Consumes: Task 1 `DamiSurface`, `DamiSurfaceValues`, `DamiReply.surface`.
- Produces:
  - `DamiChatMessage`의 dami 항목: `{ role: 'dami'; reply: DamiReply; changes: DamiChange[]; frozen?: DamiSurfaceValues }` ('reply' 이벤트에서 `changes: []`).
  - `latestChange(messages)` 반환 모양은 그대로(`{ role, reply, change }`), `change`는 그 답 `changes`의 마지막. 뒤에서 훑다 `user`를 만나면 `undefined`, `changes`가 빈 dami는 지나친다(지금과 같은 규칙).
  - 이벤트 `'change'`는 그 답 `changes`에 덧붙인다. `'undo-state'`는 그 답 `changes`의 마지막 것만 바꾼다.
  - `activeSurfaceReply(messages: DamiChatMessage[]): DamiReply | undefined` — 뒤에서 훑어 `user`면 `undefined`, `dami-local`은 지나치고, 첫 `dami`의 `reply.surface`가 있으면 그 `reply`, 없으면 `undefined`.
  - 이벤트 `{ type: 'send'; text: string; freeze?: DamiSurfaceValues }`: 받아들여질 때 `activeSurfaceReply(state.messages)`의 메시지에 `frozen`이 없으면 `freeze`를 붙인다.
  - 이벤트 `{ type: 'surface-start' }`: `'undo-start'`와 같은 동작(pending 잡기).
  - 'reply'의 history `places`: `reply.places` 다음에, `reply.surface`의 `PlaceCompare` 두 곳 중 아직 없는 장소를 `surface.places`에서 꺼내 붙인다.
  - `toSurfaceValues(app: { tripDate: TripDate | null; companion: CompanionType | null; travelModes: TravelMode[]; basketItems: BasketItem[] }): DamiSurfaceValues`.
  - `applySurfaceActions(reply: DamiReply, actions: DamiAction[], deps: { getState: () => DamiChatState; dispatch: (e: DamiChatEvent) => DamiChatState; apply: (actions: DamiAction[]) => Promise<DamiApplyResult> }): Promise<void>` — `pending`이거나 `activeSurfaceReply`가 `reply`가 아니면 아무것도 안 한다. `'surface-start'` → `apply` → 변경이 있으면 `'change'`(rows `diffSnapshots`, undo `canUndo`로 지금 `run`과 같은 규칙) → 말풍선이 있으면 `'local'` → 끝에 `'settle'`.
  - 훅 반환에 `applyParts: (reply: DamiReply, actions: DamiAction[]) => Promise<void>` 추가. `run`과 같은 `applyDamiReply` deps를 쓰도록 deps 생성 부분을 훅 안 함수로 묶는다. `send`/`run`은 `freeze: toSurfaceValues(appRef.current)`를 실어 보낸다.

- [ ] **Step 1: 실패하는 테스트 작성** (`useDamiChat.test.ts`, 기존 테스트의 `change` 단언은 `changes`로 고친다)
  - `change appends to the reply's changes` / `undo-state updates only the last change`.
  - `undo targets only the last change of the latest reply`: 같은 답에 변경 두 개 → `latestChange(...).change`가 두 번째, `undoDamiChange` 후 두 번째만 `undone`, 첫 번째는 `available` 그대로.
  - `activeSurfaceReply`: 마지막 dami(surface 있음) → 그 답; 뒤에 `dami-local`만 있으면 여전히 그 답; 뒤에 `user`가 있으면(전송 실패 뒤 포함) `undefined`; 마지막 dami에 surface 없음 → `undefined`.
  - `send freezes the active surface once`: `send`에 `freeze`를 실으면 직전 활성 답에 `frozen`이 붙고, 다음 `send`의 다른 `freeze`로 덮이지 않는다. pending 중 `send`는 아무것도 바꾸지 않는다.
  - `history includes compared places`: surface `PlaceCompare` 두 곳이 `reply.places`에 없으면 turn `places` 끝에 붙고, 있으면 중복되지 않는다.
  - `applySurfaceActions`: `ignores inactive reply`, `ignores while pending`, `appends change to the surface's reply`(apply가 before/after를 돌려주면 그 답 `changes` 길이 +1, 끝에 pending false), `shows bubble from apply`.
  - `toSurfaceValues`: `tripDate.startDate`가 `'YYYY-MM-DD'`, 바구니 `title` null → `''`.
- [ ] **Step 2: 실패 확인** — `cd app && bun run test:run hooks/useDamiChat.test.ts` FAIL.
- [ ] **Step 3: 구현** — 위 Interfaces 그대로. `DamiChat.tsx`는 `message.changes.map`으로 카드를 그리고, `isLatest`는 `reply === latestChangeReply && index === changes.length - 1`.
- [ ] **Step 4: 통과 확인** — `bunx tsc --noEmit && bun run lint && bun run test:run` 통과.
- [ ] **Step 5: 커밋** — `feat(dami): 한 답에 변경 여러 개와 부품 조작·동결 상태 다루기` (#267)

---

### Task 3: 화면 판단 순수 함수

**Files:**
- Create: `app/components/dami/a2ui/surfaceRules.ts`, `app/components/dami/a2ui/surfaceRules.test.ts`

**Interfaces:**
- Consumes: Task 1 타입, `COMPANION_TO_API`(`services/basketService`), `COMPANIONS`, `formatMinutesDuration`, `addDays`/`fromDateString`/`toDateString`(`utils/tripDate`).
- Produces:
  - `replyLayout(reply: DamiReply): { fixedPlaces: DamiReply['places']; blockPlanButton: boolean; showSuggestions: boolean }` — `surface`에 `PlaceCard` 부품이 있으면 `fixedPlaces = []`, 없으면 `reply.places`에서 `PlaceCompare` 두 곳을 뺀 것. `blockPlanButton = surface에 PrimaryButton이 없음`. `showSuggestions = surface에 AskDami가 없음`. surface가 없으면 `{ fixedPlaces: reply.places, blockPlanButton: true, showSuggestions: true }`.
  - `placeCardPlaces(surface: DamiSurface, part: Extract<DamiPart, {kind:'PlaceCard'}>): DamiReply['places']` — `placeIds` 순서로 `surface.places`에서 꺼낸다(없는 id는 건너뜀).
  - `nextDateSelection(pendingStart: string | null, tapped: string, today: string): { pendingStart: string | null; apply: { startDate: string; nights: number } | null }` — `tapped < today`면 입력 그대로(`apply: null`). `pendingStart`가 없으면 `tapped`를 시작으로. 있으면 `tapped < pendingStart`이거나 박 수 > 30이면 `tapped`를 새 시작으로. 아니면 `apply: { startDate: pendingStart, nights: 일수 차 }`, `pendingStart: null`(같은 날 → 0박).
  - `surfaceValues(input: { active: boolean; live: DamiSurfaceValues; frozen?: DamiSurfaceValues; initial: DamiSurfaceTrip }): DamiSurfaceValues` — 활성이면 `live`, 아니면 `frozen`, 그것도 없으면 `initial`로 만든 값(바구니 `[]`, 날짜는 둘 다 있을 때만).
  - `surfaceDateAction(startDate: string, nights: number): DamiAction` — `type:'SET_TRIP_DATE'`, 나머지 필드 `null`.
  - `companionTapAction(current: CompanionType | null, tapped: CompanionType): DamiAction | null` — 같으면 `null`, 아니면 `type:'SET_COMPANION'`, `companion: COMPANION_TO_API[tapped]`, 나머지 `null`.
  - `formatDamiTripRange(startDate: string, nights: number): string` — Global Constraints의 문구.
  - `planPreviewSummary(values: DamiSurfaceValues): string` — `[날짜 문구 또는 '날짜 미정', 동행 라벨(COMPANIONS, 없으면 생략), 이동수단(CAR→'자동차', TRANSIT→'대중교통', '·'로 이음, 없으면 생략)].join(' · ')`.
  - `stayLabel(minutes: number | null): string | null` — `formatMinutesDuration`, null이면 null.

- [ ] **Step 1: 실패하는 테스트 작성** — 각 함수 케이스. 꼭 넣을 것: `places shown in fixed block when PlaceCard part was dropped`(surface는 있으나 parts에 PlaceCard 없음 → `fixedPlaces`가 비교 두 곳을 뺀 `reply.places`), 비교 두 곳만 있을 때 `fixedPlaces = []`, `nextDateSelection` 첫 탭/두 번째 탭/같은 날 0박/앞 날 새 시작/31박 새 시작/지난 날 무시, `formatDamiTripRange('2027-05-02', 1) === '5월 2일(토) → 5월 3일(일) · 1박 2일'`, `formatDamiTripRange('2027-05-02', 0) === '5월 2일(토) · 당일치기'`, 달이 바뀌는 범위(`'2027-04-30', 2` → `'4월 30일(금) → 5월 2일(일) · 2박 3일'`), `companionTapAction` 같은 값 → null, `surfaceValues` 세 경로.
- [ ] **Step 2: 실패 확인** — `bun run test:run components/dami/a2ui/surfaceRules.test.ts` FAIL.
- [ ] **Step 3: 구현** — 날짜 차이는 `fromDateString`으로 만든 로컬 자정 날짜 사이 일수(`Math.round`)로 센다.
- [ ] **Step 4: 통과 확인** — 전체 검증 명령 통과.
- [ ] **Step 5: 커밋** — `feat(dami): 부품 배치·달력·미리보기 판단 규칙 추가` (#267)

---

### Task 4: 장소 담기 로직과 장소 블록 꺼내기 (동작 변화 없음)

**Files:**
- Create: `app/hooks/useDamiPlaceActions.ts`, `app/components/dami/DamiPlaceBlock.tsx`
- Modify: `app/components/dami/DamiChat.tsx`

**Interfaces:**
- Produces:
  - `useDamiPlaceActions(chat: ReturnType<typeof useDamiChat>): { ctx: CardContext; notice: string | null; toggleCard: (c: Content) => void; addAll: (cs: Content[]) => void; makePlan: (onPlan: () => void) => void }` — `toggleCard`·`addAll`은 지금 `runAdd`로 감싼 형태(겹침 방지·실패 안내 포함), 안내 타이머(2200ms)도 옮긴다. 본문은 지금 `DamiChat`의 `toggleCard`/`addAll`/`makePlan`/`runAdd`/`reportAddFailure`를 그대로 옮긴다.
  - `DamiPlaceBlock` props: `{ places: DamiReply['places']; ctx: CardContext; disabled: boolean; showPlanButton: boolean; onToggle: (c: Content) => void; onAddAll: (cs: Content[]) => void; onPlan: () => void; onPressDetail: (contentId: string) => void }` — 지금 `renderReply` 안의 `PlaceList` + `ActionRow`를 그대로 옮긴다. 모두 담기 표시 규칙(`!isMixedRegionGroup && some showAdd`)은 그대로, `showPlanButton`이 false면 "이대로 일정 만들기"를 숨긴다. `places`가 비면 아무것도 그리지 않는다.
- [ ] **Step 1:** 옮기기. `DamiChat`은 훅과 블록을 쓰고 `showPlanButton={true}`로 지금과 같은 화면을 낸다.
- [ ] **Step 2: 확인** — `bunx tsc --noEmit && bun run lint && bun run test:run` 통과, `git diff`로 문구·조건이 바뀌지 않았는지 본다.
- [ ] **Step 3: 커밋** — `refactor(dami): 장소 담기 로직과 장소 블록을 부품에서도 쓰도록 꺼내기` (#267)

---

### Task 5: 부품 컴포넌트·스켈레톤·등장 효과 (새 파일만)

**Files (모두 새로, `app/components/dami/a2ui/`):** `SkeletonBox.tsx`, `DamiReplySkeleton.tsx`, `DatePickerPart.tsx`, `CompanionPickerPart.tsx`, `PlaceComparePart.tsx`, `PlanPreviewPart.tsx`, `AskDamiPart.tsx`, `PrimaryButtonPart.tsx`, `DamiSurfaceView.tsx`

**Interfaces:**
- Consumes: Task 1 타입, Task 3 함수, `cardActionState`/`CardContext`(`damiCardRules`), `COMPANIONS`, `COLORS`, `FONT`, `DamiAvatar`. `PlaceCard` 자리는 Task 4의 `DamiPlaceBlock`을 `renderPlaceCard`로 받는다(이 작업은 import하지 않는다).
- Produces:
  - `SkeletonBox({ width, height, radius }: { width: number | `${number}%`; height: number; radius?: number })` — 반짝임, 동작 줄이기면 단색 #ECECEC.
  - `DamiReplySkeleton()` — 담이 머리(아바타 자리 원), 말풍선 줄 2개, 카드 상자 1개(시안 A′).
  - `DatePickerPart({ values, today, disabled, onApply }: { values: DamiSurfaceValues; today: string; disabled: boolean; onApply: (startDate: string, nights: number) => void })` — 월 달력(이전·다음 달), 내부 상태 `pendingStart`, 탭은 `nextDateSelection`, `apply`가 오면 `onApply` 한 번. 머리 문구는 `values.tripDate`가 있으면 `formatDamiTripRange`, 안내는 `pendingStart` 유무로 두 문구. 지난 날은 흐리게, 선택 범위는 강조.
  - `CompanionPickerPart({ value, options, disabled, onTap })` — 제목 `누구와 가세요?`, `options` 순서로 `COMPANIONS` 라벨 칩, 고른 칩 강조.
  - `PlaceComparePart({ surface, part, ctx, disabled, onAdd, onPressDetail })` — 두 칸: 사진(로딩 중 `SkeletonBox`), 이름, `recommendId` 쪽 "추천" 표시, `surface.compareFacts[id]` 줄, 담기 버튼(`cardActionState`로 ＋/✓). `reason`은 아래 한 줄.
  - `PlanPreviewPart({ values })` — `planPreviewSummary` 한 줄, 바구니 순서대로 사진·이름·`stayLabel`, 안내 문구. 바구니가 비면 목록 없이 안내만.
  - `AskDamiPart({ question, disabled, onAsk })`, `PrimaryButtonPart({ disabled, onPress })`.
  - `DamiSurfaceView(props: { surface: DamiSurface; active: boolean; pending: boolean; values: DamiSurfaceValues; ctx: CardContext; today: string; renderPlaceCard: (part: Extract<DamiPart, {kind:'PlaceCard'}>) => ReactNode; onApplyDate: (s: string, n: number) => void; onTapCompanion: (c: CompanionType) => void; onAdd: (c: Content) => void; onAsk: (q: string) => void; onPlan: () => void; onPressDetail: (id: string) => void })` — `surface.parts`를 순서대로 `Animated.View entering={FadeInDown.delay(i * 60)}`로 그린다(동작 줄이기면 `entering` 없음). `disabled = !active || pending`. 비활성이면 `opacity: 0.5`, `pointerEvents="none"`.
- [ ] **Step 1:** 시안(`248:337`의 부품 프레임)을 보고 구현한다. 스타일은 `styled-components`와 기존 `DamiChat`의 버튼·칩 모양을 따른다. 접근성: 버튼에 `accessibilityRole="button"`, 달력 날짜에 `accessibilityLabel`(예: `5월 2일 토요일`), 고른 칩·날짜에 `accessibilityState={{ selected: true }}`.
- [ ] **Step 2: 확인** — `bunx tsc --noEmit && bun run lint && bun run test:run` 통과.
- [ ] **Step 3: 커밋** — 부품과 스켈레톤을 나눠 두 커밋: `feat(dami): 담이 여행 부품 컴포넌트 추가`, `feat(dami): 담이 답 대기 스켈레톤과 부품 등장 효과 추가` (#267)

---

### Task 6: 채팅에 연결하고 실제로 확인

**Files:**
- Modify: `app/components/dami/DamiChat.tsx`, `app/hooks/useDamiChat.ts`(Task 2의 `applyParts`가 이미 있으면 그대로)

**Interfaces:**
- Consumes: Task 1~5 전부.
- [ ] **Step 1: 연결**
  - `renderReply`: `const layout = replyLayout(reply)`. 말풍선 아래 순서는 ① `layout.fixedPlaces`가 있으면 `DamiPlaceBlock`(`showPlanButton = layout.blockPlanButton`) ② `reply.surface`가 있으면 `DamiSurfaceView` ③ 변경 카드들 ④ `layout.showSuggestions && reply === chat.lastReply`일 때 제안 칩.
  - `active = activeSurfaceReply(chat.messages) === reply`. `values = surfaceValues({ active, live: toSurfaceValues(app), frozen: message.frozen, initial: reply.surface.trip })`.
  - `renderPlaceCard(part)` → `DamiPlaceBlock`(`places = placeCardPlaces(surface, part)`, `showPlanButton = layout.blockPlanButton`, `disabled = !active || chat.pending`).
  - 핸들러: `onApplyDate` → `chat.applyParts(reply, [surfaceDateAction(s, n)])`, `onTapCompanion` → `companionTapAction`이 null이 아니면 `chat.applyParts(reply, [action])`, `onAdd` → `toggleCard`, `onAsk` → `send(question)`, `onPlan` → `makePlan(onPlan)`. 모든 promise는 지금처럼 `.catch(console.warn)`.
  - 대기 표시 `chat.pending && <DamiBubble mood="thinking" text={null} />`를 `<DamiReplySkeleton />`으로 바꾼다. 되돌리기 중(`undo-start`)·부품 적용 중(`surface-start`)에도 pending이므로, 스켈레톤은 마지막 메시지가 `user`일 때만 보인다(되돌리기·부품 적용 중에는 보이지 않게).
- [ ] **Step 2: 검증 명령** — `bunx tsc --noEmit && bun run lint && bun run test:run` 통과.
- [ ] **Step 3: 수동 확인 (iOS 시뮬레이터)** — 로컬 서버(main, `pick-trip.dami.ui-enabled=true`)와 앱(`bun expo run:ios` 또는 기존 dev client)으로 대화한다. 확인: (A) 날짜·동행이 빈 상태에서 "하동 가고 싶어" → 달력·동행 부품, 달력 두 번 탭 → 변경 카드 1개, 동행 탭 → 변경 카드 추가, 마지막 것만 되돌리기 가능. (B) "둘 중 어디가 나아?" → 두곳비교, 비교한 두 곳이 고정 목록에 다시 나오지 않음. (C) 바구니 2곳 + 날짜 → 일정미리보기 + 주버튼, 블록 안 "이대로 일정 만들기" 숨김. 다음 메시지를 보낸 뒤 지난 부품이 흐려지고 값이 동결됨. 대기 중 스켈레톤, 부품 차례 등장, 설정 > 손쉬운 사용 > 동작 줄이기에서 효과 꺼짐. Reanimated 반복 애니메이션이 돌지 않으면 RN `Animated`로 바꾼다(스펙 "빌더에게 남긴 것"). 화면마다 스크린샷을 남긴다.
- [ ] **Step 4: 커밋** — `feat(dami): 담이 답 아래에 여행 부품을 그리고 조작을 연결` (#267)
