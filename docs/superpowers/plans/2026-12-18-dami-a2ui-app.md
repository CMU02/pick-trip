# 담이 A2UI 부품 조합 — 앱 구현 계획 (이슈 #267)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 서버(#265)가 담이 응답 `a2ui`에 싣는 A2UI v1.0 surface를 앱이 해석해 담이 답 아래에 여행 부품 7종으로 그리고, 부품 조작을 기존 적용 경로로 처리한다.

**Architecture:** `damiService`가 응답의 `a2ui`를 순수 해석기(`parseDamiSurface`)로 `DamiSurface`(검증된 부품 목록 + 장소·비교 데이터 + 초기 여행값)로 바꿔 `DamiReply.surface`에 싣는다. 화면 판단(고정 블록 숨김, 활성·동결 값, 달력 탭)은 순수 함수로 두고 Vitest로 검증한다. 부품 컴포넌트는 그 결과를 그리기만 한다. 날짜·동행 조작은 `DamiAction`으로 바꿔 `applyDamiReply` 경로를 타고, 변경 카드는 그 답의 `changes` 배열에 붙는다.

**Tech Stack:** Expo SDK 54 / React Native 0.81 / React 19, TypeScript 5, styled-components 6, react-native-reanimated ~4.1.1, expo-linear-gradient ~15.0.8, Vitest(node 환경), Biome 2, Bun.

**Spec:** `docs/superpowers/specs/2026-12-18-dami-a2ui-design.md` ("앱 렌더러", "부품 조작 처리", "스켈레톤과 애니메이션", "테스트 — app"). 서버 출력 모양은 `server/src/main/java/travel_agency/pick_trip/domain/dami/ui/DamiUiAssembler.java`의 `message()`·`component()`·`TripState.toDataModel()`이 기준이다.

교차 검증: agy(Gemini 4 Neon)와 Claude 리뷰어가 초안을 코드와 대조했고, 지적을 모두 반영했다(날짜 기대값, node 환경 import, tsc의 node 타입 부재, Biome 이름 규칙, 병렬 작업 충돌, 해석 순서·서버 모양, 부품 조작의 epoch·락·커밋 대기, 스켈레톤 조건, 재마운트 시 등장 효과).

## Global Constraints

- catalogId는 `pick-trip:dami-travel/1`, 메시지 `version`은 `"1.0"`만 받는다. 그 밖의 메시지 종류(`updateComponents`, `updateDataModel`, `deleteSurface`, 함수 호출)는 무시한다.
- 부품 이름은 서버 카탈로그 `server/src/main/resources/a2ui/dami-travel-catalog.json`의 `components` 키(7종 + `Stack`)와 같아야 한다.
- `@path`는 JSON Pointer(RFC 6901) 읽기만 지원한다. 부품은 surface 데이터에 쓰지 않는다.
- 구조가 깨진 surface(아래 Task 1 ①)는 통째로 버린다(고정 화면으로 돌아간다). 모르는 부품, 필수 값이 빠진 부품은 그 부품만 건너뛴다. 건너뛴 뒤 남은 부품이 없으면 surface 없음으로 본다. 해석 중 예외는 surface 없음으로 처리하고 대화를 실패시키지 않는다.
- 동행 선택지는 `with_kids`·`with_parents`·`whole_family` 세 가지뿐이다(API `WITH_CHILD`·`WITH_PARENTS`·`WHOLE_FAMILY`, ADR 0024). 고른 칩을 다시 눌러도 해제하지 않는다.
- 날짜 문구: `5월 1일(토) → 5월 2일(일) · 1박 2일`, 당일치기는 `5월 1일(토) · 당일치기`. 박 수는 0~30.
- 고정 문구: 주버튼 `이 일정으로 만들기`, 묻기 머리 `담이에게`, 동행 제목 `누구와 가세요?`, 달력 안내 `시작일을 눌러 주세요` / `끝나는 날을 눌러 주세요`, 미리보기 안내 `정확한 시간은 일정을 만들면 나와요`, 스켈레톤 접근성 라벨 `담이가 답변을 쓰고 있어요`(지금 대기 말풍선과 같음).
- 스켈레톤 반짝임 색 #ECECEC→#F4F4F4, Reanimated `withRepeat(withTiming(...))` + `expo-linear-gradient`. 부품 등장 `FadeInDown`, 부품 사이 60ms. `useReducedMotion()`이 true면 반짝임·등장 효과를 끈다.
- 새 의존성을 추가하지 않는다(moti, skeleton 패키지, `@types/node` 금지). `app/tsconfig.json`은 `types: ["vitest/globals"]`라 `node:fs`·`node:path`·`__dirname`을 쓸 수 없다. JSON은 `import`로 읽는다(`resolveJsonModule` 켜짐).
- Vitest는 node 환경이다. 테스트 대상 `.ts`가 `services/apiClient`로 이어지는 모듈(`basketService`, `contentService` 등)을 import하면 테스트 파일에 `vi.mock('<상대경로>/services/apiClient', () => ({ apiClient: {} }))`를 둔다. `react-native`·`styled-components`·`react-native-reanimated`는 `.ts` 판단 파일에서 import하지 않는다.
- Biome `useNamingConvention`: camelCase가 아닌 객체 키(`CAR:`, `PlaceCard:`, `WITH_CHILD:`)는 금지다. 라벨 표는 `switch`나 `Map`으로 쓰거나, 꼭 필요하면 파일 첫 줄에 `// biome-ignore-all lint/style/useNamingConvention: <이유>`(기존 `damiActions.ts` 방식). 테스트 contentId는 `'1'`, `'2'`처럼 따옴표 붙은 숫자 문자열로 쓴다.
- 검증 명령(`app/`에서): `bunx tsc --noEmit`, `bun run lint`, `bun run test:run`. 새 worktree는 저장소 루트에서 `bun install`을 먼저 한다. `bun install`이 바꾼 `bun.lock`은 스테이징하지 않는다(`git checkout -- bun.lock`).
- 커밋: `<type>(dami): <한국어 제목>` + 본문(왜) + 푸터 `#267`. AI 서명·출처 표기(Co-Authored-By, Claude-Session, 세션 URL 등)는 절대 넣지 않는다. push하지 않는다.
- 병렬 작업(2∥3, 4∥5)은 작업마다 별도 worktree(`../picktrip-267-t{N}`, 브랜치 `feat/267-t{N}`, `feat/267-work`에서 분기)에서 하고, 끝나면 `feat/267-work`로 cherry-pick한다.
- 시안: Figma fileKey `uo8esxICkQgHAVrLTnH79t`, 화면 보드 `248:497`, 부품 카탈로그 `248:337`. 시안의 혼자·친구·연인 동행과 일정미리보기의 시각 열은 쓰지 않는다(스펙 우선).

## Review Focus

1. 서버가 보낸 `PlaceCard`가 앱 해석에서 버려진 경우(장소 변환 실패 등): 고정 장소 블록이 지금처럼 그려져야 한다 → Task 3 `replyLayout` 테스트 `places shown in fixed block when PlaceCard part was dropped`.
2. 비활성(지난 답)이나 대기 중 surface의 부품 조작: 아무것도 적용하지 않는다 → Task 2 `applySurfaceActions` 테스트 `ignores inactive reply` / `ignores while pending`.
3. 달력에서 지난 날짜, 30박 초과 범위, 시작일보다 앞 날 탭: 지난 날은 무시, 30박 초과와 앞 날은 새 시작일 → Task 3 `nextDateSelection` 테스트.
4. `a2ui` 필드가 없는 응답(구 서버), 배열이 아닌 값, 해석 중 예외: `surface: null`, 나머지는 지금과 같다 → Task 1 테스트.
5. 한 답에 담이 action 변경과 부품 변경이 모두 생긴 경우, 그리고 부품을 연달아 빠르게 조작한 경우: 마지막 변경만 되돌릴 수 있고, 두 번째 조작의 "이전" 상태에 첫 조작이 들어가 있어야 한다 → Task 2 `undo targets only the last change of the latest reply`, `waits for commit before releasing the lock`.

---

## File Structure

| 파일 | 책임 | 작업 |
|---|---|---|
| `app/components/dami/damiButtons.ts` (새) | `DamiChat`의 `ActionRow`·`ActionButton`·`ActionLabel`·`SuggestionRow`·`SuggestionButton`·`SuggestionLabel` 스타일 | 1 |
| `app/types/damiSurface.ts` (새) | `DamiPart`, `DamiSurface`, `DamiSurfaceTrip`, `DamiSurfaceValues` | 1 |
| `app/constants/damiCatalog.ts` (새) | `DAMI_CATALOG_ID`, `DAMI_PART_KINDS` | 1 |
| `app/components/dami/a2ui/parseSurface.ts` (새) + `.test.ts` | `readPointer`, `parseDamiSurface` | 1 |
| `app/types/dami.ts` | `DamiReply.surface` | 1 |
| `app/services/damiService.ts` (+ test) | 요청 `supportedCatalogIds`, 응답 `a2ui` 해석 | 1 |
| `app/services/damiActions.ts` | `COMPANION_FROM_API` export | 1 |
| `app/hooks/useDamiChat.ts` (+ test) | `changes[]`, `awaitingReply`, `activeSurfaceReply`, 동결, history 장소, `applySurfaceActions`, `toSurfaceValues`, 훅 `applyParts` | 2 |
| `app/components/dami/a2ui/surfaceRules.ts` (새) + `.test.ts` | 배치·달력·값·액션·문구 순수 함수 | 3 |
| `app/hooks/useDamiPlaceActions.ts` (새), `app/components/dami/DamiPlaceBlock.tsx` (새) | 담기 로직·장소 블록 꺼내기 | 4 |
| `app/components/dami/a2ui/*.tsx` (새) | 부품 6종, `DamiSurfaceView`, `SkeletonBox`, `DamiReplySkeleton` | 5 |
| `app/components/dami/DamiChat.tsx` | 배치·연결 | 1(스타일 이동), 2(최소), 4, 6 |

순서: Task 1 → (Task 2 ∥ Task 3) → (Task 4 ∥ Task 5) → Task 6. Task 3·5는 새 파일만 만든다. Task 2·4만 `DamiChat.tsx`를 고치고, 서로 다른 단계에 있다.

---

### Task 1: 공용 버튼 스타일·계약 타입·해석기·서비스

**Files:**
- Create: `app/components/dami/damiButtons.ts`, `app/types/damiSurface.ts`, `app/constants/damiCatalog.ts`, `app/components/dami/a2ui/parseSurface.ts`, `app/components/dami/a2ui/parseSurface.test.ts`
- Modify: `app/components/dami/DamiChat.tsx`(스타일 import로 교체만), `app/types/dami.ts`, `app/services/damiService.ts`, `app/services/damiService.test.ts`, `app/services/damiActions.ts`, `DamiReply` 픽스처(`hooks/useDamiChat.test.ts`의 `reply()` 등에 `surface: null`)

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
    | { kind: 'AskDami'; id: string; question: string; userMessage: string }
    | { kind: 'PrimaryButton'; id: string };
  export interface DamiSurfaceTrip { startDate: string | null; nights: number | null; companion: CompanionType | null; travelModes: TravelMode[] }
  export interface DamiSurface {
    surfaceId: string;
    parts: DamiPart[];                                   // root Stack 바로 아래 자식 순서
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
- Produces: `DAMI_CATALOG_ID = 'pick-trip:dami-travel/1'`, `DAMI_PART_KINDS: readonly DamiPartKind[]`(위 7개), `readPointer(root: unknown, pointer: string): unknown`, `parseDamiSurface(a2ui: unknown): DamiSurface | null`, `DamiReply.surface: DamiSurface | null`, `services/damiActions.ts`의 `export const COMPANION_FROM_API`, `damiButtons.ts`의 스타일 6개(이름 그대로 export).

- [ ] **Step 0: 스타일 이동(동작 변화 없음)** — `DamiChat.tsx`의 `ActionRow`·`ActionButton`·`ActionLabel`·`SuggestionRow`·`SuggestionButton`·`SuggestionLabel` 정의를 `damiButtons.ts`로 옮기고 import한다. 검증 명령 통과 후 커밋 `refactor(dami): 담이 채팅 버튼 스타일을 부품과 함께 쓰도록 꺼내기`.
- [ ] **Step 1: 실패하는 테스트 작성** — `parseSurface.test.ts`. 맨 위 `vi.mock('../../../services/apiClient', () => ({ apiClient: {} }))`. 픽스처는 서버 출력 모양 그대로: 메시지 `{version:'1.0', createSurface:{surfaceId, catalogId, components, dataModel}}`; `components[0] = {id:'root', component:'Stack', children:['c1',…]}`; 부품 예 `{id:'c1', component:'PlaceCard', places:{'@path':'/placeList'}, addAction:{event:{name:'add_place'}}, addAllAction:{event:{name:'add_all'}}, planAction:{event:{name:'make_plan'}}}`, `DatePicker`(`startDate`/`nights` `@path`, `action` `set_trip_date`), `CompanionPicker`(`value` `@path`, `options:['WITH_CHILD','WITH_PARENTS','WHOLE_FAMILY']`, `action` `set_companion`), `PlaceCompare`(`placeIds`, `facts:{'@path':'/compare'}`, `addAction` `add_place`, `recommendId`·`reason`은 **있을 때만 키가 있다**), `PlanPreview`(`trip:{'@path':'/trip'}`), `AskDami`(`question`, `action:{event:{name:'ask_dami', userMessage}}`), `PrimaryButton`(`intent:'MAKE_PLAN'`, `action` `make_plan`); `dataModel = {trip:{region:'HADONG', startDate:null, nights:null, companion:null, travelModes:null}, placeList:['1','2'], places:{'1':{content:<ContentSummaryResponse>, reason:'…'}}, compare:{'3':['주차 가능'], '4':[]}}`.
  - `parses server surface into parts in root order`: 7종 순서, `options`, `recommendId`/`reason`, `AskDami.userMessage`, `places['1'].content.id === '1'`, `compareFacts['4']`가 `[]`이어도 부품 유지, `trip`이 `{startDate:null, nights:null, companion:null, travelModes:[]}`.
  - `trip values convert`: `companion:'WITH_CHILD'` → `'with_kids'`, 모르는 값 → `null`, `travelModes:['CAR','WALK']` → `['CAR']`, `startDate:'2027-05-01', nights:0` 유지, `nights:31`이나 형식 틀린 날짜 → 둘 다 `null`.
  - `returns null for` 각각: `a2ui` `undefined`·배열 아님, `version !== '1.0'`, 다른 `catalogId`, `root` 없음, `root`가 `Stack` 아님, `root.children`에 없는 id, 순환(`c1`이 `Stack`이고 `children:['root']`), `root.children: []`, 중첩 `Stack`의 `children: []`, 모든 부품이 건너뛰어짐, 해석 중 예외(예: `components`에 `null` 원소 — 예외 대신 null).
  - `skips only` 각각(나머지 부품은 남는다): 모르는 `component`, 중첩 `Stack`(그 하위 전체), `AskDami` 질문 31자·빈 문자열·줄바꿈·`'\u2028'` 포함, 이모지 30개(코드 포인트 30 → 통과)와 31개(건너뜀), `PrimaryButton` intent가 `MAKE_PLAN` 아님, `PlaceCompare` id가 1개·같은 id 두 개·`places`에 없는 id, `PlaceCompare` `reason`이 41자거나 줄바꿈 포함, `PlaceCard` `/placeList`가 비었거나 `places`에 없는 id만 있음, 각 부품의 `action.event.name`이 다름.
  - `PlaceCompare optional keys`: `recommendId`·`reason` 키가 없으면 `null`로 두고 부품은 남는다. `recommendId`가 두 id가 아니면 `null`.
  - `CompanionPicker options`: 모르는 값·중복은 빼고, `options` 없으면 세 값 전부, 걸러서 0개면 건너뛴다.
  - `place entries are validated before conversion`: `content`가 `null`, `contentId`가 맵 키와 다름, `title`·`region`·`category` 중 하나가 문자열이 아님 → `places`에서 빠진다(예외 없음). `reason`이 없으면 `''`.
  - `readPointer`: `''` → 루트, `/a/0`, `~1`·`~0` 해제(`/a~1b` → 키 `a/b`), 없는 경로·`/constructor` → `undefined`, `/`로 시작하지 않으면 `undefined`.
  - `catalog part names match server catalog`: `import catalog from '../../../../server/src/main/resources/a2ui/dami-travel-catalog.json'`, `Object.keys(catalog.components).sort()`가 `[...DAMI_PART_KINDS, 'Stack'].sort()`와 같다.
  - `damiService.test.ts`: 기존 `sendsDeviceIdHeaderAnd70sTimeout`의 기대 본문에 `supportedCatalogIds: ['pick-trip:dami-travel/1']`를 더한다. 응답에 `a2ui`가 없으면 `surface: null`, 있으면 `surface.parts` 길이, 돌려준 `DamiReply`에 `a2ui` 키가 없다.
- [ ] **Step 2: 실패 확인** — `cd app && bun run test:run components/dami/a2ui/parseSurface.test.ts services/damiService.test.ts` → 모듈 없음으로 실패.
- [ ] **Step 3: 구현** — `parseDamiSurface`는 전체를 `try { … } catch { return null }`로 감싸고 이 순서로 판단한다.
  - ① **구조**: 배열에서 `version === '1.0'`이고 `createSurface.catalogId === DAMI_CATALOG_ID`인 첫 메시지. `components`로 id 맵을 만들고, `root`가 있고 `component === 'Stack'`이며 `children`이 비지 않은 문자열 배열인지 본다. `root`에서 모든 `Stack`의 `children`을 깊이 우선으로 따라가며 없는 id, 현재 경로에 다시 나온 id(순환), 자식 0개 `Stack`을 찾으면 `null`.
  - ② **데이터**: `dataModel.places`의 각 항목은 `content`가 객체이고 `contentId === 키`, `title`·`region`·`category`가 문자열일 때만 `toContent`로 바꾼다. `reason`은 문자열 아니면 `''`. `trip`은 `startDate`(`/^\d{4}-\d{2}-\d{2}$/`)와 `nights`(0~30 정수)가 둘 다 맞을 때만 쓰고 아니면 둘 다 `null`, `companion`은 `COMPANION_FROM_API`(`Object.hasOwn`으로 확인), `travelModes`는 배열이면 `CAR`·`TRANSIT`만, 아니면 `[]`. `compare`의 각 값은 문자열 배열이면 앞 3개, 아니면 `[]`.
  - ③ **부품**: `root.children` 순서로 만들고, 중첩 `Stack`과 모르는 부품은 건너뛴다. `@path`로 읽는 속성은 `PlaceCard.places`(`/placeList`), `PlaceCompare.facts`(`/compare`), `PlanPreview.trip`, `DatePicker.startDate`·`nights`, `CompanionPicker.value`이며, 경로가 JSON Pointer 문자열('' 또는 '/'로 시작)인지 확인하고 `readPointer(dataModel, 경로)`로 실제 값을 읽는다. 잘못된 포인터나 읽을 수 없는 경로면 그 부품만 건너뛴다(리뷰 반영). 액션 이벤트 이름: PlaceCard `add_place`/`add_all`/`make_plan`, DatePicker `set_trip_date`, CompanionPicker `set_companion`, PlaceCompare `add_place`, AskDami `ask_dami`, PrimaryButton `make_plan`. 문장 규칙(AskDami `question` 1~30, PlaceCompare `reason` 0~40, 코드 포인트, `trim` 후, 줄바꿈 문자 `\n \r \u000B \f \u0085 \u2028 \u2029` 금지). AskDami의 `userMessage`는 `action.event.userMessage`가 문자열이면 그것, 아니면 `question`.
  - `any` 없이 `unknown`을 좁혀 쓴다. `sendDamiMessage`는 요청 본문 타입을 `DamiSendInput & { supportedCatalogIds: string[] }`로 따로 두고 `supportedCatalogIds: [DAMI_CATALOG_ID]`를 넣는다. 응답 타입에 `a2ui?: unknown`을 더하고, `const { a2ui, ...rest } = data`로 빼서 `surface: parseDamiSurface(a2ui)`를 돌려준다.
- [ ] **Step 4: 통과 확인** — 같은 명령 PASS, 이어서 `bunx tsc --noEmit && bun run lint && bun run test:run` 통과.
- [ ] **Step 5: 커밋** — `feat(dami): 담이 응답의 A2UI surface를 해석해 답에 싣기` (#267)

---

### Task 2: 대화 상태 — 변경 여러 개, 대기 표시, 활성 surface, 동결, 부품 조작

**Files:**
- Modify: `app/hooks/useDamiChat.ts`, `app/hooks/useDamiChat.test.ts`, `app/components/dami/DamiChat.tsx`(컴파일 유지만: `message.changes`의 각 카드, `isLatest`는 아래 규칙)

**Interfaces:**
- Consumes: Task 1 `DamiSurface`, `DamiSurfaceValues`, `DamiReply.surface`.
- Produces:
  - dami 메시지: `{ role: 'dami'; reply: DamiReply; changes: DamiChange[]; frozen?: DamiSurfaceValues }` ('reply' 이벤트에서 `changes: []`).
  - `DamiChatState.awaitingReply: boolean` — 받아들여진 `send`·`retry`에서 true, `reply`·`settle`·`reset`에서 false. 되돌리기·부품 적용(`undo-start`·`surface-start`)은 바꾸지 않는다. 훅 반환에도 `awaitingReply`를 싣는다.
  - `latestChange(messages)` 반환 모양은 그대로(`{ role, reply, change }`), `change`는 그 답 `changes`의 마지막. 뒤에서 훑다 `user`면 `undefined`, `changes`가 빈 dami는 지나친다.
  - 이벤트 `'change'`는 그 답 `changes`에 덧붙인다. `'undo-state'`는 그 답 `changes`의 마지막 것만 바꾼다. 답은 참조(`===`)로 찾는다.
  - `activeSurfaceReply(messages: DamiChatMessage[]): DamiReply | undefined` — 뒤에서 훑어 `user`면 `undefined`, `dami-local`은 지나치고, 첫 `dami`의 `reply.surface`가 있으면 그 `reply`, 없으면 `undefined`.
  - 이벤트 `{ type: 'send'; text: string; freeze?: DamiSurfaceValues }`: 받아들여질 때만, `activeSurfaceReply(state.messages)`의 메시지에 `frozen`이 없으면 `freeze`를 붙인다. `retry`는 `freeze`가 없다(직전 활성 답은 처음 보낼 때 이미 동결됐다).
  - 이벤트 `{ type: 'surface-start' }`: `'undo-start'`와 같은 동작(pending 잡기, 이미 pending이면 같은 상태 반환).
  - 'reply'의 history `places`: 그 답 surface의 `PlaceCompare` 두 곳(`surface.places`에서)을 먼저, 이어서 `reply.places`, `contentId` 중복 제거, 앞에서 12개(`MAX_HISTORY_PLACES`와 같은 값). `resolveContents`도 `surface.places`의 장소를 이미 아는 장소로 본다.
  - `toSurfaceValues(app: { tripDate: TripDate | null; companion: CompanionType | null; travelModes: TravelMode[]; basketItems: BasketItem[] }): DamiSurfaceValues` — `startDate`는 `toDateString`, `title ?? ''`, `thumbnailUrl ?? null`, `desiredStayMinutes ?? null`, 배열은 복사.
  - `applySurfaceActions(reply: DamiReply, actions: DamiAction[], deps: { getState: () => DamiChatState; dispatch: (e: DamiChatEvent) => DamiChatState; apply: (actions: DamiAction[], epoch: number) => Promise<DamiApplyResult>; waitForCommit: () => Promise<void> }): Promise<void>`:
    ```
    state = getState(); if (state.pending || activeSurfaceReply(state.messages) !== reply) return
    epoch = state.epoch; if (dispatch({type:'surface-start'}) === state) return
    try { result = await apply(actions, epoch)
          if (result.change) dispatch({type:'change', epoch, reply /*원본 참조*/, change:{...result.change, rows: diffSnapshots(...), undo: canUndo(...) ? 'available' : 'stayLimit'}})
          if (result.bubble) dispatch({type:'local', epoch, message: result.bubble})
          await waitForCommit() }
    finally { dispatch({type:'settle', epoch}) }
    ```
  - 훅: `run`에서 `applyDamiReply`에 넘기는 deps 생성을 `makeApplyDeps(epoch: number): DamiApplyDeps`(isLive는 그 epoch로)로 묶어 함께 쓴다. `applyParts(reply, actions)`는 `applySurfaceActions(reply, actions, { …, apply: (a, epoch) => applyDamiReply({ ...reply, actions: a }, makeApplyDeps(epoch)), waitForCommit })`. `waitForCommit`은 다음 렌더 커밋 뒤(`useEffect`가 `appRef.current`를 갱신한 뒤) 풀리는 promise이며, 300ms가 지나면 그냥 풀린다(같은 값으로 setState해 렌더가 없을 때). `send`만 `freeze: toSurfaceValues(appRef.current)`를 싣는다.

- [ ] **Step 1: 실패하는 테스트 작성** (`useDamiChat.test.ts`, 기존 `change` 단언은 `changes`로 고친다)
  - `change appends to the reply's changes` / `undo-state updates only the last change`.
  - `undo targets only the last change of the latest reply`: 같은 답에 변경 두 개 → `latestChange(...).change`가 두 번째, `undoDamiChange` 후 두 번째만 `undone`, 첫 번째는 `available` 그대로.
  - `awaitingReply`: `send` → true, `reply` → false; `retry` → true, 실패 `local` 뒤 `settle` → false; `undo-start`·`surface-start`는 false 그대로; `reset` → false.
  - `activeSurfaceReply`: 마지막 dami(surface 있음) → 그 답; 뒤에 `dami-local`만 → 그 답; 뒤에 `user`(전송 실패 뒤 포함) → `undefined`; 마지막 dami에 surface 없음 → `undefined`.
  - `send freezes the active surface`: 받아들여진 `send`의 `freeze`가 그 답 메시지(같은 `reply` 참조)에 붙는다. pending 중이거나 빈 문장이라 거절된 `send`는 동결하지 않는다. 이미 `frozen`이 있는 메시지는 덮지 않는다(직접 만든 상태로 검사).
  - `history puts compared places first`: `reply.places` 12개 + 비교 두 곳(그중 하나는 `reply.places`에도 있음) → turn `places`가 비교 두 곳으로 시작하고 길이 12, 중복 없음.
  - `applySurfaceActions`: `ignores inactive reply`(뒤에 `user` 있음), `ignores while pending`(활성 surface가 마지막인 상태에서 `surface-start`로 pending을 만든 뒤 호출 → `apply` 안 불림), `appends change to the surface's reply`(같은 참조의 `changes` +1, 끝에 pending false), `shows bubble from apply`, `settles when apply throws`(pending false), `drops events after reset`(apply 도중 `reset` → 변경이 붙지 않음), `waits for commit before releasing the lock`(`waitForCommit`이 풀리기 전에는 pending true).
  - `toSurfaceValues`: `startDate`가 `'YYYY-MM-DD'`, `title` null → `''`, `desiredStayMinutes` undefined → `null`.
- [ ] **Step 2: 실패 확인** — `cd app && bun run test:run hooks/useDamiChat.test.ts` FAIL.
- [ ] **Step 3: 구현** — 위 Interfaces 그대로. `DamiChat.tsx`는 `message.changes.map`으로 카드를 그리고, `isLatest`는 `reply === latestChangeReply && index === changes.length - 1`.
- [ ] **Step 4: 통과 확인** — `bunx tsc --noEmit && bun run lint && bun run test:run` 통과.
- [ ] **Step 5: 커밋** — `feat(dami): 한 답에 변경 여러 개와 부품 조작·동결 상태 다루기` (#267)

---

### Task 3: 화면 판단 순수 함수 (새 파일만)

**Files:**
- Create: `app/components/dami/a2ui/surfaceRules.ts`, `app/components/dami/a2ui/surfaceRules.test.ts`

**Interfaces:**
- Consumes: Task 1 타입, `COMPANION_TO_API`(`services/basketService` — 테스트에 apiClient mock 필요), `COMPANIONS`, `formatMinutesDuration`, `addDays`/`fromDateString`/`toDateString`(`utils/tripDate`).
- Produces:
  - `replyLayout(reply: DamiReply): { fixedPlaces: DamiReply['places']; showBlockPlanButton: boolean; showSuggestions: boolean }` — surface가 없으면 `{ fixedPlaces: reply.places, showBlockPlanButton: true, showSuggestions: true }`. 있으면 `PlaceCard` 부품이 있을 때 `fixedPlaces = []`, 없으면 `reply.places`에서 `PlaceCompare` 두 곳을 뺀 것. `showBlockPlanButton = PrimaryButton 부품 없음`, `showSuggestions = AskDami 부품 없음`.
  - `placeCardPlaces(surface: DamiSurface, part: Extract<DamiPart, { kind: 'PlaceCard' }>): DamiReply['places']` — `placeIds` 순서, 없는 id는 건너뜀.
  - `nextDateSelection(pendingStart: string | null, tapped: string, today: string): { pendingStart: string | null; apply: { startDate: string; nights: number } | null }` — `tapped < today`면 `{ pendingStart, apply: null }`. `pendingStart`가 없으면 `tapped`를 시작으로. 있으면 `tapped < pendingStart`이거나 박 수 > 30이면 `tapped`를 새 시작으로. 아니면 `apply: { startDate: pendingStart, nights }`, `pendingStart: null`(같은 날 → 0박). 날짜 차는 `fromDateString`으로 만든 로컬 자정 사이 일수(`Math.round`).
  - `surfaceValues(input: { active: boolean; live: DamiSurfaceValues; frozen?: DamiSurfaceValues; initial: DamiSurfaceTrip }): DamiSurfaceValues` — 활성이면 `live`, 아니면 `frozen`, 그것도 없으면 `initial`에서(`startDate !== null && nights !== null`일 때만 날짜, 바구니 `[]`).
  - `surfaceDateAction(startDate: string, nights: number): DamiAction` — `type:'SET_TRIP_DATE'`, `startDate`, `nights`, 나머지 필드 전부 `null`.
  - `companionTapAction(current: CompanionType | null, tapped: CompanionType): DamiAction | null` — 같으면 `null`, 아니면 `type:'SET_COMPANION'`, `companion: COMPANION_TO_API[tapped]`, 나머지 `null`.
  - `formatDamiTripRange(startDate: string, nights: number): string` — Global Constraints 문구(괄호 앞 공백 없음, 요일 한 글자).
  - `planPreviewSummary(values: DamiSurfaceValues): string` — `[날짜 문구 또는 '날짜 미정', 동행 라벨(COMPANIONS; 없으면 생략), 이동수단(CAR→자동차, TRANSIT→대중교통을 '·'로 이음; 없으면 생략)].join(' · ')`. 라벨 매핑은 `switch`로 쓴다.
  - `stayLabel(minutes: number | null): string | null` — `formatMinutesDuration`, null이면 null.

- [ ] **Step 1: 실패하는 테스트 작성** — 맨 위 `vi.mock('../../../services/apiClient', () => ({ apiClient: {} }))`. 꼭 넣을 것:
  - `replyLayout`: surface 없음 → 기본값; `places shown in fixed block when PlaceCard part was dropped`(surface는 있으나 PlaceCard 없음 → `reply.places`에서 비교 두 곳 뺀 것); 비교 두 곳만 있으면 `[]`; PlaceCard 있으면 `[]`; PrimaryButton → `showBlockPlanButton: false`; AskDami → `showSuggestions: false`.
  - `nextDateSelection`(today `'2027-05-01'`): 첫 탭, 두 번째 탭 `'2027-05-03'` → `{startDate:'2027-05-01', nights:2}`, 같은 날 → 0박, 앞 날 → 새 시작, `'2027-06-01'`(31박) → 새 시작, `'2027-04-30'` → 무시.
  - `formatDamiTripRange('2027-05-01', 1) === '5월 1일(토) → 5월 2일(일) · 1박 2일'`, `('2027-05-01', 0) === '5월 1일(토) · 당일치기'`, `('2027-04-30', 2) === '4월 30일(금) → 5월 2일(일) · 2박 3일'`.
  - `surfaceValues`: 활성/동결/초기 세 경로, 초기 `nights: 0`이 날짜로 남는다.
  - `surfaceDateAction` 전체 필드 단언, `companionTapAction(null, 'with_kids').companion === 'WITH_CHILD'`, 같은 값 → `null`.
  - `planPreviewSummary`: 전부 있음 → `'5월 1일(토) → 5월 2일(일) · 1박 2일 · 아이와 함께 · 자동차'`; 날짜 없음·동행 없음·이동수단 없음 → `'날짜 미정'`.
- [ ] **Step 2: 실패 확인** — `bun run test:run components/dami/a2ui/surfaceRules.test.ts` FAIL.
- [ ] **Step 3: 구현** — 위 시그니처대로.
- [ ] **Step 4: 통과 확인** — 전체 검증 명령 통과.
- [ ] **Step 5: 커밋** — `feat(dami): 부품 배치·달력·미리보기 판단 규칙 추가` (#267)

---

### Task 4: 장소 담기 로직과 장소 블록 꺼내기 (동작 변화 없음)

**Files:**
- Create: `app/hooks/useDamiPlaceActions.ts`, `app/components/dami/DamiPlaceBlock.tsx`
- Modify: `app/components/dami/DamiChat.tsx`

**Interfaces:**
- Consumes: Task 1 `damiButtons.ts`, Task 2의 `DamiChat.tsx` 상태.
- Produces:
  - `useDamiPlaceActions(chat: ReturnType<typeof useDamiChat>): { ctx: CardContext; notice: string | null; toggleCard: (c: Content) => void; addAll: (cs: Content[]) => void; makePlan: (onPlan: () => void) => void }` — 지금 `DamiChat`의 `toggleCard`/`addAll`/`makePlan`/`runAdd`/`reportAddFailure`/안내 타이머(2200ms)를 그대로 옮긴다. `toggleCard`·`addAll`은 `runAdd`로 감싼 형태로 내보낸다.
  - `DamiPlaceBlock` props: `{ places: DamiReply['places']; ctx: CardContext; disabled: boolean; showPlanButton: boolean; onToggle: (c: Content) => void; onAddAll: (cs: Content[]) => void; onPlan: () => void; onPressDetail: (contentId: string) => void }` — 지금 `renderReply`의 `PlaceList` + `ActionRow`. 모두 담기 규칙(`!isMixedRegionGroup && some showAdd`)은 그대로, `showPlanButton`이 false면 "이대로 일정 만들기"를 숨기고, 두 버튼이 모두 숨겨지면 `ActionRow`를 그리지 않는다. `places`가 비면 아무것도 그리지 않는다. 카드의 상세 보기(`onPressDetail`)는 `disabled`와 상관없이 누를 수 있다(지금과 같음).
- [ ] **Step 1:** 옮기기. `DamiChat`은 훅과 블록을 쓰고 `showPlanButton={true}`로 지금과 같은 화면을 낸다.
- [ ] **Step 2: 확인** — 검증 명령 통과, `git diff`로 문구·조건이 바뀌지 않았는지 본다.
- [ ] **Step 3: 커밋** — `refactor(dami): 장소 담기 로직과 장소 블록을 부품에서도 쓰도록 꺼내기` (#267)

---

### Task 5: 부품 컴포넌트·스켈레톤·등장 효과 (새 파일만)

**Files (모두 새로, `app/components/dami/a2ui/`):** `SkeletonBox.tsx`, `DamiReplySkeleton.tsx`, `DatePickerPart.tsx`, `CompanionPickerPart.tsx`, `PlaceComparePart.tsx`, `PlanPreviewPart.tsx`, `AskDamiPart.tsx`, `PrimaryButtonPart.tsx`, `DamiSurfaceView.tsx`

**Interfaces:**
- Consumes: Task 1 타입·`damiButtons.ts`, Task 3 함수, `cardActionState`/`CardContext`(`damiCardRules`), `COMPANIONS`, `COLORS`, `FONT`, `DamiAvatar`. `PlaceCard` 자리는 `renderPlaceCard` prop으로 받는다(Task 4 파일을 import하지 않는다).
- Produces:
  - `SkeletonBox({ width, height, radius }: { width: number | `${number}%`; height: number; radius?: number })` — 반짝임, 동작 줄이기면 단색 #ECECEC.
  - `DamiReplySkeleton()` — 지금 `DamiBubble` 머리처럼 실제 `DamiAvatar` + 이름 줄, 그 아래 `SkeletonBox` 말풍선 줄 2개와 카드 상자 1개(시안 A′). 바깥 View에 `accessible accessibilityLabel="담이가 답변을 쓰고 있어요"`.
  - `DatePickerPart({ values, today, disabled, onApply }: { values: DamiSurfaceValues; today: string; disabled: boolean; onApply: (startDate: string, nights: number) => void })` — 월 달력(이전·다음 달). 처음 보이는 달은 `values.tripDate`가 있으면 그 시작일의 달, 없으면 `today`의 달. 내부 상태 `pendingStart`, 탭은 `nextDateSelection`, `apply`가 오면 `onApply` 한 번. `disabled`가 되거나 `values.tripDate`가 바뀌면 `pendingStart`를 지운다. 머리 문구는 `values.tripDate`가 있으면 `formatDamiTripRange`, 안내는 `pendingStart` 유무로 두 문구. 지난 날은 흐리게, 선택 범위는 강조.
  - `CompanionPickerPart({ value, options, disabled, onTap })` — 제목 `누구와 가세요?`, `options` 순서로 `COMPANIONS` 라벨 칩, 고른 칩 강조.
  - `PlaceComparePart({ surface, part, ctx, disabled, onAdd, onPressDetail })` — 두 칸: 사진(로딩 중 `SkeletonBox`), 이름, `recommendId` 쪽 "추천" 표시, `surface.compareFacts[id]` 줄, 담기 버튼(`cardActionState`로 `showAdd`가 false면 숨김, `added`면 ✓). `reason`이 있으면 아래 한 줄. 이름·사진을 누르면 상세(비활성이어도 가능).
  - `PlanPreviewPart({ values })` — `planPreviewSummary` 한 줄, 바구니 순서대로 사진(로딩 중 `SkeletonBox`)·이름·`stayLabel`, 안내 문구. 바구니가 비면 목록 없이 안내만.
  - `AskDamiPart({ question, disabled, onAsk })`, `PrimaryButtonPart({ disabled, onPress })`.
  - `DamiSurfaceView(props: { surface: DamiSurface; active: boolean; pending: boolean; animate: boolean; values: DamiSurfaceValues; ctx: CardContext; today: string; renderPlaceCard: (part: Extract<DamiPart, { kind: 'PlaceCard' }>, disabled: boolean) => ReactNode; onApplyDate: (s: string, n: number) => void; onTapCompanion: (c: CompanionType) => void; onAdd: (c: Content) => void; onAsk: (userMessage: string) => void; onPlan: () => void; onPressDetail: (id: string) => void })` — `disabled = !active || pending`. 부품을 순서대로 그리고, `animate`가 true이고 동작 줄이기가 꺼졌을 때만 부품 View에 `entering={FadeInDown.delay(i * 60)}`. 비활성 흐림(`opacity: 0.5`)은 `entering`이 붙은 View가 아니라 바깥 View에 준다. `pointerEvents`로 막지 않는다(상세 보기는 열어 둔다). 조작 버튼만 `disabled`로 막는다.
- [ ] **Step 1:** 시안(`248:337`의 부품 프레임)을 보고 구현한다. 버튼·칩은 `damiButtons.ts`를 쓴다. 접근성: 버튼에 `accessibilityRole="button"`, 달력 날짜에 `accessibilityLabel`(예: `5월 1일 토요일`), 고른 칩·날짜에 `accessibilityState={{ selected: true }}`, 막힌 조작에 `accessibilityState={{ disabled: true }}`.
- [ ] **Step 2: 확인** — 검증 명령 통과.
- [ ] **Step 3: 커밋** — 두 커밋: `feat(dami): 담이 여행 부품 컴포넌트 추가`, `feat(dami): 담이 답 대기 스켈레톤과 부품 등장 효과 추가` (#267)

---

### Task 6: 채팅에 연결하고 실제로 확인

**Files:**
- Modify: `app/components/dami/DamiChat.tsx`

**Interfaces:**
- Consumes: Task 1~5 전부.
- [ ] **Step 1: 연결**
  - `renderReply(message)`: `const layout = replyLayout(reply)`. 말풍선 아래 순서는 ① `layout.fixedPlaces`가 있으면 `DamiPlaceBlock`(`showPlanButton = layout.showBlockPlanButton`, `disabled = chat.pending`) ② `reply.surface`가 있으면 `<DamiSurfaceView key={reply.surface.surfaceId} …/>` ③ 변경 카드들 ④ `layout.showSuggestions && reply === chat.lastReply`일 때 제안 칩.
  - `active = activeSurfaceReply(chat.messages) === reply`. `values = surfaceValues({ active, live: toSurfaceValues(app), frozen: message.frozen, initial: reply.surface.trip })`. `today = toDateString(new Date())`.
  - `animate`: 이 화면이 마운트된 뒤 도착한 답만 true. `DamiChat` 마운트 때 이미 있던 `surfaceId`들을 `useRef`로 기억하고, 그 밖의 surface에만 `animate`를 준다(탭을 오가며 다시 마운트돼도 지난 부품이 다시 등장하지 않게).
  - `renderPlaceCard(part, disabled)` → `DamiPlaceBlock`(`places = placeCardPlaces(surface, part)`, `showPlanButton = layout.showBlockPlanButton`, `disabled`).
  - 핸들러: `onApplyDate` → `chat.applyParts(reply, [surfaceDateAction(s, n)])`, `onTapCompanion` → `companionTapAction(values.companion, c)`가 null이 아니면 `chat.applyParts(reply, [action])`, `onAdd` → `toggleCard`, `onAsk` → `send(userMessage)`, `onPlan` → `makePlan(onPlan)`, `onPressDetail`. promise는 지금처럼 `.catch(console.warn)`.
  - 대기 표시 `chat.pending && <DamiBubble mood="thinking" text={null} />`를 `chat.awaitingReply && <DamiReplySkeleton />`로 바꾼다.
- [ ] **Step 2: 검증 명령** — `bunx tsc --noEmit && bun run lint && bun run test:run` 통과.
- [ ] **Step 3: 수동 확인 (iOS 시뮬레이터)** — 로컬 서버(main, `pick-trip.dami.ui-enabled=true`)와 앱으로 대화한다. 확인: (A) 날짜·동행이 빈 상태에서 "하동 가고 싶어" → 달력·동행 부품, 달력 두 번 탭 → 변경 카드 1개, 곧바로 동행 탭 → 변경 카드 추가, 마지막 것만 되돌리기 가능하고 되돌리기가 거절되지 않음. (B) "둘 중 어디가 나아?" → 두곳비교, 비교한 두 곳이 고정 목록에 다시 나오지 않음. (C) 바구니 2곳 + 날짜 → 일정미리보기 + 주버튼, 블록 안 "이대로 일정 만들기" 숨김. 다음 메시지를 보낸 뒤 지난 부품이 흐려지고 값이 동결되며 상세 보기는 열림. 대기 중 스켈레톤, 부품 차례 등장(다른 탭에 갔다 와도 다시 등장하지 않음), 설정 > 손쉬운 사용 > 동작 줄이기에서 효과 꺼짐. Reanimated 반복 애니메이션이 돌지 않으면 RN `Animated`로 바꾼다(스펙 "빌더에게 남긴 것"). 화면마다 스크린샷을 남긴다.
- [ ] **Step 4: 커밋** — `feat(dami): 담이 답 아래에 여행 부품을 그리고 조작을 연결` (#267)
