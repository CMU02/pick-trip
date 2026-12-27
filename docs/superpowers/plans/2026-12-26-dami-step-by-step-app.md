# 담이 단계별 대화 — 앱 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 새 대화에서 지난 여행 값 때문에 변경 카드가 뜨지 않게 하고, 단계마다 필요한 버튼만 보여 준다.

**Architecture:** "이 대화에서 정했는지"(`Decided`)를 여행 상태 옆에 둔다. 정하지 않은 값은 지우지 않고, 담이가 보는 여행(`visibleTrip`)에서만 뺀다. 버튼은 서버가 보낸 `step`으로 고르고, `step`이 없으면(예전 서버) 지금 규칙을 쓴다.

**Tech Stack:** TypeScript 6, React Native(React 19), Expo SDK 58, styled-components 6, Vitest, Biome, Bun

**Spec:** `docs/superpowers/specs/2026-12-26-dami-step-by-step-design.md` ("나누기" 2번만 다룬다)

**시작 조건:** #383과 #384가 `main`에 합쳐져 있어야 한다. 이 계획은 두 작업의 코드(`../picktrip-feat-383/app`)를 바탕으로 썼다. 시작할 때 아래 심볼이 그대로 있는지 먼저 확인하고, 달라졌으면 계획부터 고친다: `useDamiTalks`, `TalkRecord`, `restoreTalk`, `CardContext.goneIds`, `resetDamiChat(): number`, `Entrance`의 `Appear`.

**작업 위치:** 이슈를 만든 뒤 worktree `../picktrip-feat-<이슈>`, 브랜치 `feat/<이슈>`. 경로는 `app/` 기준이고 명령도 `app/`에서 돌린다.

## Global Constraints

- 취향(`stylePrefs`)과 이동수단은 늘 정한 것으로 본다. "정했는지"는 지역·날짜·동행·출발 시각에만 둔다.
- 정하지 않은 값을 여행 상태나 저장소에서 지우지 않는다. 내 정보와 바구니 탭은 지금처럼 보인다.
- `step`이 null이면 버튼과 달력은 지금과 똑같다(Task 7의 고른 날짜 보내기만 예외). 기존 테스트를 고치지 않고 통과해야 한다.
- 지도 홈·대시보드·대화 탭이 같은 규칙 함수를 쓴다.
- 문구는 아래 철자 그대로 쓴다.
  - 보내는 말: `담은 곳으로 정할게`, `다른 곳도 볼래`, `<장소>로 바꿔 줘`(조사는 `withRo`)
  - 버튼: `모두 담고 정하기`, `이곳 담기`, `한 곳 더 고르면 정할 수 있어요`, `고른 n곳으로 정하기`, `다른 곳도 볼래`, `이곳으로 바꾸기`, `이대로 일정 만들기`
- 확인 명령은 `bunx tsc --noEmit`, `bun run lint`, `bun run test:run`이다. 셋은 서로 독립이라 함께 돌린다.
- 커밋 형식은 `.claude/skills/git-convention/SKILL.md`를 따르고 푸터에 이슈 번호를 쓴다. **AI 서명·출처 표기(`Co-Authored-By`, `Claude-Session`, 세션 URL)는 넣지 않는다.** push는 지시가 있을 때만 한다.

## Review Focus

1. **지난 여행과 같은 날짜를 달력에서 고름**: 바뀐 것이 없어도 정한 것으로 기록하고 다음 말을 보낸다. → Task 3 `sameAsLastTrip_countsAsDecided`
2. **내 정보의 동행이 "아이와 함께"인데 "친구들과 가"라고 말함**: "친구들과"를 잊지 않는다. → Task 3 `undecidedCompanion_keepsSpokenNote`
3. **`모두 담고 정하기`를 눌렀는데 담기에 실패하거나 취소함**: 말을 보내지 않고 카드가 그대로 남는다. → Task 5 `decide_whenAddFails_doesNotSend`
4. **담이로 일정을 만든 뒤 같은 화면에서 다시 만들기**: 정하지 않은 동행이 다시 들어가지 않는다. → Task 4 `itineraryCompanion_fromDami`
5. **예전에 저장한 대화를 엶**(정한 값 기록이 없음): 오류 없이 열리고 모두 정하지 않은 것으로 본다. → Task 6 `restore_withoutDecided_none`
6. **홈 대화의 달력에서 날짜를 고름**(#397): 지도 홈·대화 탭처럼 고른 날짜를 담이에게 보내 대화가 이어진다. → Task 7

## 파일 구조

| 파일 | 맡는 일 |
|---|---|
| `utils/tripDecided.ts` (새로) | `Decided` 타입과, 담이가 보는 여행을 만드는 순수 함수 |
| `components/dami/stepButtons.ts` (새로) | 단계와 바구니로 버튼을 정하는 순수 함수 |
| `contexts/AppStateContext.tsx` | `decided`를 들고, 사용자가 바꾼 값을 표시한다 |
| `hooks/useDamiChat.ts`, `utils/damiChanges.ts` | 정한 값 기록, 변경 카드, 되돌리기 |
| `hooks/useDamiPlaceActions.ts` | 정하기·바꾸기 동작 |

순서: 1 → 2 → 3 → 5 → 8 → 9. 4와 6은 3이 끝나면 5와 동시에 할 수 있다. 7은 5와 `mapDockChips.ts`를 함께 고치므로 5 뒤에 한다(8과는 동시에 할 수 있다). 3과 5는 `useDamiChat.ts`와 `useDamiPlaceActions.ts`를 함께 고치므로 동시에 하지 않는다.

---

### Task 1: 담이가 보는 여행 만들기

**Files:**
- Create: `utils/tripDecided.ts`
- Test: `utils/tripDecided.test.ts`

**Interfaces:**
- Produces:

```ts
export type DecidedKey = 'region' | 'tripDate' | 'companion' | 'departTime';
export type Decided = Record<DecidedKey, boolean>;
export const NOTHING_DECIDED: Decided;

type TripFields = Pick<DamiSnapshot,
  'selectedRegions' | 'tripDate' | 'companion' | 'dayStartTimesByDay' | 'basketItems'>;

// 담이가 보는 여행. 정하지 않은 값은 비운다. 바구니가 있으면 지역은 남긴다.
export function visibleTrip<T extends TripFields>(trip: T, decided: Decided): T;
// 변경 카드의 "이전". 바구니가 있어도 정하지 않은 지역은 비우고, 지역이 바뀌었으면 앞 지역의 바구니도 비운다.
export function cardBefore(before: DamiSnapshot, after: DamiSnapshot, decided: Decided): DamiSnapshot;
// 적용한 action으로 정한 값을 더하거나 뺀다.
export function decidedAfter(decided: Decided, actions: DamiAction[], after: DamiSnapshot): Decided;
```

- [ ] **Step 1: 테스트를 쓴다**
  - `visibleTrip`: 저장된 하동·1박·아이와 함께·출발 10시에 아무것도 정하지 않았으면 `selectedRegions=[]`, `tripDate=null`, `companion=null`, `dayStartTimesByDay={}`이고 `stylePrefs`·`travelModes`는 그대로다.
  - 바구니가 1곳이면 `selectedRegions=['hadong']`이 남고 날짜·동행은 빈다.
  - 사용자가 지역을 뺐으면(`selectedRegions=[]`) 바구니가 있어도 비어 있다.
  - 정한 값은 그대로 보인다. 원본 객체는 바뀌지 않는다.
  - `cardBefore`: 정하지 않은 하동 바구니 3곳 → 영주면 앞 지역과 바구니가 모두 비어, `diffSnapshots`에 `before`가 있는 행이 없다.
  - `decidedAfter`: `SET_REGION`(region 있음) → `region: true`. 값이 전과 같아도 true다. `SET_TRIP_DATE`의 `startDate=null` → `tripDate: false, departTime: false`. `SET_COMPANION`의 `companion=null` → `companion: false`. `ADD_PLACES` → `region: true`. `SET_REGION`과 `SET_TRIP_DATE`는 `departTime`을 false로 하고, 같은 답의 `SET_DEPART_TIME`이 있으면 다시 true다. `after`에 그 값이 없으면(모르는 지역 등) 바꾸지 않는다.
- [ ] **Step 2: 실패 확인.** Run: `bun run test:run utils/tripDecided.test.ts`
- [ ] **Step 3: 구현한다.** 출발 시각은 1일차 값이 아니라 `dayStartTimesByDay` 전체를 하나로 다룬다.
- [ ] **Step 4: 통과 확인 후 커밋** `feat(app): 이 대화에서 정한 여행 값 구분하기`

### Task 2: 여행 상태에 "정했는지" 두기

**Files:**
- Modify: `contexts/AppStateContext.tsx`
- Test: 화면 상태라 단위 테스트가 없다. Task 3의 테스트와 `tsc`로 확인한다.

**Interfaces:**
- Consumes: Task 1
- Produces (`AppStateValue`에 더한다):
  - `decided: Decided`, `getDecided: () => Decided`(ref를 읽는다)
  - `setDecided: (value: Decided) => void`
  - `restoreDamiSnapshot(s: DamiSnapshot, decided?: Decided): Promise<void>` — 주면 함께 되돌린다.
  - `resetDamiChat(): number`는 `decided`를 `NOTHING_DECIDED`로 돌린다.

- [ ] **Step 1: 표시한다.** 아래를 부르면 정한 것으로 표시한다. 앱을 켜며 저장된 조건을 되돌리는 effect와 `restoreDamiSnapshot`은 원시 setter를 써서 표시하지 않는다.

| 부르는 것 | 표시 |
|---|---|
| `handleSelectRegion`, `handleToggleRegion`(고를 때), `setTripRegion` | `region: true`, `departTime: false` |
| `handleToggleRegion`(뺄 때) | 남은 지역이 없으면 `region: false` |
| `handleChangeTripDate` | `tripDate: true`, `departTime: false` |
| 컨텍스트로 내보내는 `setCompanion` | 값이 있으면 `companion: true`, null이면 false |
| 컨텍스트로 내보내는 `setDayStartTimesByDay` | 비어 있지 않으면 `departTime: true` |
| `handleToggleContent`(담을 때), `addItem`, `addPlaces` | `region: true` |

- [ ] **Step 2: 확인.** Run: `bunx tsc --noEmit`, `bun run lint`, `bun run test:run`(함께) → 모두 통과
- [ ] **Step 3: 커밋** `feat(app): 사용자가 정한 여행 값 기억하기`

### Task 3: 대화에 반영하기

**Files:**
- Modify: `hooks/useDamiChat.ts`, `utils/damiChanges.ts`, `hooks/useDamiPlaceActions.ts`, `screens/MapHomeScreen.tsx`, `components/dami/DamiMessage.tsx`, `components/map/MapConditionEditor.tsx`, `components/talk/TalkConversation.tsx`
- Test: `hooks/useDamiChat.test.ts`, `utils/damiChanges.test.ts`

**Interfaces:**
- Consumes: Task 1·2
- Produces:
  - `DamiChange`에 `decidedBefore?: Decided`, `decidedAfter?: Decided`
  - `createDamiChange`·`mergeDamiChange`는 행을 `cardBefore`로 만들고, `before`는 되돌리기용 원래 값을 둔다.
  - `DamiApplyDeps`에 `getDecided`, `setDecided`. `applyDamiReply`는 `decidedBefore`를 확인 창 뒤, 첫 step 앞에서 읽는다. 끝까지 적용하면(`applied`) 받은 action 전체로 `decidedAfter`를 구해 한 번 기록하고, 중간에 실패하거나 취소하면 `decidedBefore`로 되돌린다. 적용에 쓰는 setter도 Task 2에서 표시를 남기기 때문이다. 값이 전과 같아 step으로 만들지 않은 action도 넣는다.
  - `DamiApplyResult`에 `newlyDecided: boolean`
  - 담이 화면이 쓰는 여행은 `const trip = visibleTrip(app, app.decided)` 하나다.

- [ ] **Step 1: 테스트를 쓴다**
  - `createDamiChange`: 정하지 않은 하동 → 영주면 `changeCardRows`가 `[]`다. 정한 하동 → 영주면 지역 행이 있다.
  - 처음 정한 날짜와 정한 동행의 변경이 한 카드에 있으면 날짜 행은 `before: null`이고 이유가 null이다. 담이가 준 `reason`도, 앱이 만든 `떠나는 날은 …`도 쓰지 않는다. 머무는 시간 행의 장소 이름은 남긴다.
  - 담기만 한 답은 카드가 없고, 하나를 빼고 하나를 담으면 `1곳 빼고 1곳 담음` 행이 있다. 바구니 행은 뺀 것이 있을 때만 `before`를 갖는다. "0곳 → 2곳" 카드를 기대하던 기존 테스트는 이 규칙으로 고친다.
  - `mergeDamiChange`: 합친 카드는 첫 카드의 `decidedBefore`를 쓴다.
  - `sameAsLastTrip_countsAsDecided`: 저장된 날짜와 같은 `SET_TRIP_DATE`를 `applySurfaceActions`에 주면 true를 돌려주고 `setDecided`가 `tripDate: true`로 불린다. 카드는 없다. `waitForCommit`은 부른다.
  - `applyDamiReply`를 취소하거나 실패하면 정한 값이 적용 전과 같다.
  - `undecidedCompanion_keepsSpokenNote`: 앱 동행이 있어도 정하지 않았으면 `runDamiTurn`이 `companionNote`를 지우지 않고 저장한다.
  - `undoDamiChange`: `restore`를 `(before, decidedBefore)`로 부른다.
- [ ] **Step 2: 실패 확인.** Run: `bun run test:run hooks/useDamiChat.test.ts utils/damiChanges.test.ts`
- [ ] **Step 3: 구현한다.** 바꾸는 곳은 다음과 같다. `DamiSnapshot`과 `sameSnapshot`·`restore`는 원래 값을 그대로 쓴다.

| 곳 | 바꾸는 것 |
|---|---|
| `useDamiChat`의 `request`(`buildDamiTrip`), `freezeNow`, `conditionsNow`, `conditionChipsOf`, `hasCompanion`, 동행 effect | `trip`을 쓴다 |
| `applyDamiReply`의 `current` | 원래 값을 쓴다(바구니를 비울지 확인해야 한다) |
| `useDamiPlaceActions`의 `ctx.regionId`, `missing` | `trip`을 쓴다 |
| `MapHomeScreen`의 `tripRegion`·`tripDate`(이름표, 칩, 박 수) | `trip`을 쓴다. 지도를 어디에 둘지 정하는 `mapRegionOf`는 원래 값을 쓴다 |
| `DamiMessage`의 `renderSurface`, `MapConditionEditor`, `TalkConversation`의 `toSurfaceValues`와 `tripDate` | `trip`을 쓴다 |

- [ ] **Step 4: 통과를 확인하고 커밋** `fix(app): 새 대화에서 지난 여행을 바꾼 것처럼 보이지 않게 하기`

### Task 4: 담이로 만드는 일정에서 정하지 않은 동행 빼기

**Files:**
- Modify: `services/startNewItinerary.ts`, `contexts/AppStateContext.tsx`, `navigation/MainTabNavigator.tsx`, `navigation/RootNavigator.tsx`
- Test: `services/startNewItinerary.test.ts`

**Interfaces:**
- Produces:
  - `startNewItinerary({ ..., setSkipCompanion: (value: boolean) => void, skipCompanion: boolean, ... })`
  - `useStartItinerary()`는 `(from: 'dami' | 'basket') => void`를 돌려준다. `skipCompanion`은 `from === 'dami' && !decided.companion`이다.
  - `AppStateValue.skipCompanion: boolean`. `ItineraryGate`는 `companion={skipCompanion ? null : companion}`을 넘긴다.

- [ ] **Step 1: 테스트를 쓴다.** `itineraryCompanion_fromDami`: `skipCompanion: true`면 `setSkipCompanion(true)`가 `resetDamiChat`보다 먼저 불린다(초기화가 `decided`를 지운다). `false`면 `setSkipCompanion(false)`로 앞 값을 지운다. 기존 테스트의 호출 수 기대값은 6으로 고친다.
- [ ] **Step 2: 실패 확인 → 구현 → 통과 확인.** Run: `bun run test:run services/startNewItinerary.test.ts`. 지도 홈·대시보드·대화 탭의 `onPlan`은 `'dami'`, 바구니 탭은 `'basket'`이다.
- [ ] **Step 3: 커밋** `fix(app): 정하지 않은 동행으로 일정을 만들지 않기`

### Task 5: 단계 받기와 버튼

**Files:**
- Create: `components/dami/stepButtons.ts`
- Modify: `types/dami.ts`, `services/damiService.ts`, `hooks/useDamiChat.ts`, `hooks/useDamiPlaceActions.ts`, `components/dami/DamiPlaceBlock.tsx`, `components/dami/DamiMessage.tsx`, `components/map/conversationRules.ts`, `components/map/MapAnswerButtons.tsx`, `components/map/MapConversation.tsx`, `components/map/MapChatLog.tsx`, `utils/mapDockChips.ts`
- Test: `components/dami/stepButtons.test.ts`, `services/damiService.test.ts`, `hooks/useDamiPlaceActions.test.ts`, `components/map/conversationRules.test.ts`, `utils/mapDockChips.test.ts`

**Interfaces:**
- Consumes: `CardContext`, `addableCount`, `isMixedRegionGroup`
- Produces:

```ts
export type DamiStepName = 'REGION' | 'PLACES' | 'DATE' | 'CLOSED' | 'PLAN';
// DamiReply에 더한다. 모르는 값이거나 없으면 null.
step: DamiStepName | null;

// stepButtons.ts
export const DECIDE_TEXT = '담은 곳으로 정할게';
export const MORE_TEXT = '다른 곳도 볼래';
export interface StepButton {
  label: string;
  primary: boolean;
  disabled: boolean;
  action: { kind: 'decide' } | { kind: 'addOnly' } | { kind: 'say'; text: string };
}
// step이 PLACES가 아니면 []. 여러 지역 카드면 [].
export function placeStepButtons(cards: { content: Content }[], ctx: CardContext): StepButton[];
// 버튼 줄과 겹치는 서버 칩(`이걸로 정할게`, `다른 곳도 볼래`)을 뺀 제안. 하나만 와도 뺀다.
// 버튼이 없으면(buttons=[]) 그대로 돌려준다.
export function suggestionsBeside(suggestions: string[], buttons: StepButton[]): string[];

// useDamiPlaceActions
addAll: (contents: Content[]) => Promise<AddResult>;   // 'added' | 'already' | 'cancelled' | 'failed' | 'full' | 'busy'
decide: (contents: Content[]) => void;
// 'added'는 앱 상태에 보인 뒤에 돌려준다. 담은 뒤의 개수는 렌더 때의 selectedIds가 아니라 ref로 읽는다.
// useDamiChat의 반환값에 waitForCommit을 더하고, planPreviewReply에는 step: 'PLAN'을 넣는다.
// AnswerButton(conversationRules)은 disabled와 action 'decide'·'addOnly'를 더 받는다.
```

- [ ] **Step 1: 버튼 테스트를 쓴다**

| 바구니 | 추천 카드 | 기대 |
|---|---|---|
| 0곳 | 3곳 | `모두 담고 정하기`(주, decide), `다른 곳도 볼래` |
| 0곳 | 1곳 | `이곳 담기`(주, addOnly), `다른 곳도 볼래` |
| 1곳 | 3곳 | `한 곳 더 고르면 정할 수 있어요`(막힘), `다른 곳도 볼래` |
| 2곳 | 3곳(하나도 안 담음) | `고른 2곳으로 정하기`(주, decide), `다른 곳도 볼래` |
| 2곳 | 없음 | 같다 |
| 1곳 | 없음 | `한 곳 더 고르면 정할 수 있어요`(막힘), `다른 곳도 볼래` |
| 0곳 | 없음 | `다른 곳도 볼래`만 |
| 다른 지역 2곳 | 3곳 | `모두 담고 정하기`(주, decide). 카드 지역의 바구니는 0곳으로 센다 |
| 0곳 | 두 지역이 섞임 | `[]` |
| 0곳 | 모두 없어진 곳(`goneIds`) | `다른 곳도 볼래`만 |

- [ ] **Step 2: 동작 테스트를 쓴다**
  - `decide`: 버튼과 같은 기준으로 센 바구니가 0곳이면 `addAll`을 기다린 뒤(다른 지역 바구니가 있으면 `addAll`이 비워도 되는지 묻는다), 2곳 이상이면 담지 않고 `DECIDE_TEXT`를 보낸다. 담은 바구니가 화면 상태에 보인 다음에 보내야 요청의 `trip.basket`에 실린다(`waitForCommit`).
  - `decide_whenAddFails_doesNotSend`: 결과가 `failed`·`cancelled`·`full`·`busy`거나 담은 뒤에도 2곳이 안 되면 보내지 않는다.
  - 답을 기다리는 동안에는 `decide`가 아무것도 하지 않는다.
  - `toReply`: `step: 'PLACES'`는 그대로, `'LATER'`나 없음은 null이다.
  - `sendDamiMessage`: `history[].dami`가 1000자를 넘을 때 `쉬는 곳은 그대로 둘게요.`로 시작하면 앞 1000자를, 아니면 끝 1000자를 보낸다. 앞 문장은 그대로 두기의 표시고, 휴무 안내는 끝에 붙는다.
- [ ] **Step 3: 화면 규칙 테스트를 쓴다**
  - `answerButtons`: `step`이 `PLACES`면 `placeStepButtons`의 결과를, 지역을 고르는 답이면 지금의 `영주로 볼래`를, null이면 지금 결과를 준다. `CLOSED`·`DATE`는 `[]`다.
  - `replyLayout(reply).showBlockPlanButton`과 `showFixedPlanButton`은 `step`이 있으면 `PLAN`일 때만 true다.
  - 준비가 됐다는 답의 `이대로 일정 만들기`(`renderReadyActions`, `hasExtras`)는 `step`이 있으면 `PLAN`일 때만 나온다.
  - `PLACES`인데 카드가 없는 답(두 곳을 담고 다른 것을 물음)에도 두 버튼이 나온다.
    `answerButtons`는 카드가 없으면 곧바로 `[]`를 주므로 단계를 먼저 본다.
  - `mapDockChips`와 `DamiMessage`의 제안 칩: `PLACES`에서는 `suggestionsBeside`로 버튼과 겹치는 칩을 뺀다. 서버는 장소를 정할 수 없으면 `다른 곳도 볼래`만 앞에 넣는다. 여러 지역 카드처럼 버튼이 없는 답은 그 칩을 남긴다. `CLOSED`에서는 서버가 준 칩을 그대로 둔다.
  - 바꾸기에 실패한 답은 `DATE`·`PLAN`이 아니라 `CLOSED`나 `PLACES`로 온다. 그 단계의 규칙을 그대로 쓴다.
- [ ] **Step 4: 실패 확인.** Run: `bun run test:run components/dami components/map services/damiService.test.ts hooks/useDamiPlaceActions.test.ts utils/mapDockChips.test.ts`
- [ ] **Step 5: 구현한다.** `DamiPlaceBlock`은 `buttons: StepButton[] | null`을 받는다. null이면 지금 버튼을 그린다. 카드가 없는 `PLACES` 답은 `DamiPlaceBlock`이 그려지지 않으므로 `DamiMessage`가 같은 버튼 줄을 그린다. 버튼은 마지막 답에만 두고, 지난 답에는 두지 않는다.
- [ ] **Step 6: 통과 확인 후 커밋** `feat(app): 담이 대화 단계에 맞는 버튼만 보여 주기`

### Task 6: 지난 대화에 정한 값 함께 저장하기

**Files:**
- Modify: `types/talk.ts`, `services/talkBook.ts`, `utils/talks.ts`, `hooks/useDamiTalks.ts`
- Test: `utils/talks.test.ts`, `services/talkBook.test.ts`

**Interfaces:**
- Produces:
  - `interface DecidedValues { region?: string; tripDate?: { startDate: string; nights: number }; companion?: CompanionType; departTimes?: Record<number, string> }`(정한 것만 들어 있다. 날짜는 `yyyy-MM-dd`)
  - `TalkRecord.decided?: DecidedValues`, `ChatSnapshot.decided: DecidedValues`
  - `decidedValuesOf(s: DamiSnapshot, decided: Decided): DecidedValues`, `decidedFrom(saved: DecidedValues | undefined, now: DamiSnapshot): Decided`

- [ ] **Step 1: 테스트를 쓴다**
  - `decidedFrom`: 저장한 영주·1/11 1박과 지금 앱이 같으면 둘 다 true다. 지금 날짜가 다르면 `tripDate`만 false다.
  - `restore_withoutDecided_none`: `decided`가 없으면 `NOTHING_DECIDED`다.
  - `talkBook`: 대화를 다시 연 직후에는 `adopt`에 넘긴 정한 값과 같으므로 저장하지 않는다. 빈 값으로 덮지 않는다.
  - `talkBook`: 말이 같아도 정한 값이 달라지면 다시 저장하고, 목록 순서는 바꾸지 않는다.
- [ ] **Step 2: 실패 확인 → 구현 → 통과 확인.** Run: `bun run test:run utils/talks.test.ts services/talkBook.test.ts`. `useDamiTalks.open`은 `resetDamiChat()` 뒤에 `setDecided(decidedFrom(...))`를 부른다. 앞에 두면 초기화가 지운다. `book.adopt`에는 저장된 값이 아니라 `decidedValuesOf(지금 상태, 그 결과)`를 넘긴다.
- [ ] **Step 3: 커밋** `feat(app): 다시 연 대화에서 정한 값 이어 가기`

### Task 7: 박 수가 정해진 달력

**Files:**
- Modify: `components/dami/a2ui/parseSurface.ts`, `components/dami/a2ui/surfaceRules.ts`, `components/dami/a2ui/DatePickerPart.tsx`, `components/dami/a2ui/DamiSurfaceView.tsx`, `components/dami/DamiChat.tsx`, `components/dami/DamiMessage.tsx`, `components/map/MapConversation.tsx`, `components/map/MapChatLog.tsx`, `utils/mapDockChips.ts`
- Test: `components/dami/a2ui/parseSurface.test.ts`, `components/dami/a2ui/surfaceRules.test.ts`, `utils/mapDockChips.test.ts`

**Interfaces:**
- Produces:
  - `DamiSurfaceTrip.nights`는 `startDate`가 null이어도 0~30 정수면 남는다.
  - `nextDateSelection(pendingStart, tapped, today, askedNights: number | null)`. `askedNights`가 있으면 첫 탭에서 바로 적용한다.
  - `DatePickerPart`의 새 prop `askedNights?: number | null`

- [ ] **Step 1: 테스트를 쓴다**
  - `parseTrip`: `{startDate: null, nights: 1}` → `nights: 1`. `nights: 45`나 `"1"` → null
  - `surfaceValues`: 시작일이 없으면 박 수가 있어도 `tripDate: null`이다.
  - `nextDateSelection(null, '2027-01-11', today, 1)` → `apply: { startDate: '2027-01-11', nights: 1 }`. 지난 날을 누르면 적용하지 않는다. `null`이면 지금과 같다.
- [ ] **Step 2: 실패 확인.** Run: `bun run test:run components/dami/a2ui`
- [ ] **Step 3: 구현한다.** 달력 안에 박 수 칩(`당일치기`, `1박 2일`, `2박 3일`, 받은 값이 셋에 없으면 그 값도)을 두고 받은 박 수를 골라 둔다. 고른 칩을 다시 누르면 풀리고, 지금처럼 두 번 눌러 고른다. 안내 문구는 `떠나는 날을 눌러 주세요 · 1박 2일`이다. 칩은 `accessibilityState.selected`를 갖는다. 여행 날짜가 이미 있으면(날짜 바꾸기) 지금 박 수를 골라 둔다.
- [ ] **Step 4: 홈 대화에서 고른 날짜를 보낸다(#397).** 지금은 `DamiChat`만 `DamiMessage`에 `onPicked`를 넘기지 않아, 날짜가 저장된 뒤 대화가 멈춘다. `DamiChat`이 `onPicked`로 `chat.send`를 넘긴다(실패하면 지금의 `send`처럼 경고만 남긴다). 같은 누락을 타입으로 막도록 `DamiMessage`·`MapConversation`·`MapChatLog`의 `onPicked`를 필수 prop으로 바꾸고 `bunx tsc --noEmit`으로 확인한다. `step`이 없는 예전 서버의 답에도 똑같이 적용한다. 동행 부품도 같은 길을 쓰므로 고른 동행이 함께 보내진다.
- [ ] **Step 5: 통과 확인 후 커밋** `feat(app): 박 수를 말했으면 떠나는 날만 고르기`, `fix(app): 홈 대화에서 고른 날짜를 담이에게 보내기`

### Task 8: 휴무 단계의 카드와 모자란 것 묻기

**Files:**
- Modify: `components/dami/DamiPlaceCard.tsx`, `components/dami/DamiPlaceBlock.tsx`, `components/map/MapPlaceCarousel.tsx`, `components/map/MapPlacePeek.tsx`, `components/map/conversationRules.ts`, `components/dami/damiCardRules.ts`, `hooks/useDamiChat.ts`
- Test: `components/dami/damiPlaceCard.test.ts`, `components/map/conversationRules.test.ts`, `hooks/useDamiChat.test.ts`

**Interfaces:**
- Consumes: Task 5의 `step`
- Produces:
  - `cardAddMode(step: DamiStepName | null, state: { showAdd: boolean; added: boolean }): 'add' | 'swap' | 'none'` — `CLOSED`이고 `showAdd && !added`면 `swap`. 없어진 곳에는 나오지 않는다. 마지막 답의 카드에만 `step`을 넘기고 지난 답에는 null을 넘긴다. 지난 휴무 답의 카드는 막는다(지금의 지난 부품과 같다).
  - `missingForPlan`은 `REGION`, `PLACES`, `TRIP_DATE` 순서로 준다. `missingSentence`·`missingBubble`은 첫 하나만 묻는다.

- [ ] **Step 1: 테스트를 쓴다**
  - `cardAddMode('CLOSED', { showAdd: true, added: false })`는 `swap`, 이미 담긴 곳이나 `showAdd: false`면 `none`이다. 나머지 단계와 null은 지금과 같다.
  - `missingForPlan`이 셋 다 모자라면 `['REGION','PLACES','TRIP_DATE']`다.
  - `missingSentence`: 지역 → `어느 지역으로 갈지 알려 주세요.`, 장소 → `가 볼 곳을 두 곳 이상 담아 주세요.`, 날짜 → `언제 떠나는지 알려 주세요.` 둘 이상 모자라도 첫 문장만 나온다.
  - `missingBubble`: 장소를 물을 때는 `addPlaces`, 날짜를 물을 때는 `pickDate` 버튼만 있다.
  - `replyDisplays`: 장소를 묻는 말풍선이 붙어도 앞 답의 `cards`는 true다. 날짜를 물으면 지금처럼 false다.
- [ ] **Step 2: 실패 확인.** Run: `bun run test:run components/dami components/map hooks/useDamiChat.test.ts`
- [ ] **Step 3: 구현한다.** `swap`이면 `＋` 대신 `이곳으로 바꾸기`를 그리고 `<장소>로 바꿔 줘`를 보낸다. 간단 정보(`MapPlacePeek`)의 담기 버튼도 휴무 단계의 추천을 연 것이면 같다. 답을 기다리는 동안에는 막는다.
- [ ] **Step 4: 통과 확인 후 커밋** `feat(app): 쉬는 곳을 카드에서 바로 바꾸기`

### Task 9: 화면 확인과 문서

**Files:**
- Modify: `.agents/docs/product/key-usage-flow.md`(6절), `.agents/docs/product/key-features.md`(담이 대화)

- [ ] **Step 1: 전체 확인.** `bunx tsc --noEmit`, `bun run lint`, `bun run test:run`을 함께 돌린다 → 모두 통과
- [ ] **Step 2: 화면에서 따라 한다.** 하동·지난 날짜·아이와 함께가 저장된 상태로 앱을 켜고, 배포한(또는 로컬) 새 서버에서 설계 문서의 대화 예시를 처음부터 끝까지 한다. 시뮬레이터·에뮬레이터가 아니라 iPhone과 갤럭시 실기기에서 지도 홈·대시보드·대화 탭을 모두 본다. 누를 수 있는 것마다 아래 상황의 결과를 표로 남긴다.

| 누르는 것 | 상황 |
|---|---|
| `모두 담고 정하기`, `고른 n곳으로 정하기` | 답 기다리는 중, 담기 실패, 다른 지역 바구니가 있음 |
| `다른 곳도 볼래` | 더 보여 줄 곳이 없음 |
| 달력·박 수 칩 | 지난 여행과 같은 날, 날짜 바꾸기, 휴무인 날. 세 화면 모두 고른 뒤 담이가 답하는지 |
| `이곳으로 바꾸기`, 휴무 칩 | 쉬는 곳이 하나·여럿, 바꾸기 실패 |
| 되돌리기 | 정한 값을 바꾼 뒤, 바꿀 곳으로 바꾼 뒤 |
| 새 대화, 지난 대화 열기 | 바구니가 있음·없음, 예전에 저장한 대화 |

- [ ] **Step 3: 예전 서버로도 확인한다.** `step`이 없는 응답에서 버튼과 달력이 지금과 같은지 본다.
- [ ] **Step 4: 문서를 고치고 커밋한다.** 순서, 정하기 버튼, 휴무 확인, 변경 카드가 뜨는 조건을 적는다. `docs(app): 담이 대화 순서 설명 고치기`
