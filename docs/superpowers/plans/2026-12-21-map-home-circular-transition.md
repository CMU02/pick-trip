# 홈 대시보드 ↔ 지도 홈 원형 전환 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 지도 홈을 스택 슬라이드 대신 토글 버튼 중심의 원형 전환(+ 코랄 빛)으로 열고 닫는다.

**Architecture:** `MapHome` 루트 스택 경로는 유지하되 스택 전환·제스처를 끄고 투명 카드로 아래 대시보드를 그려 둔다. 지도 홈이 스스로 `CircularReveal`(reanimated로 반지름을 움직이는 `overflow: hidden` 원)로 열리고, 닫을 때 원을 줄인 뒤 `goBack()`한다. 순수 계산(버튼 중심, 최대 반지름, 되감기 시간)은 `utils/circularReveal.ts`에 두고 vitest로 고정한다.

**Tech Stack:** Expo SDK 58, React Native 0.88(`backgroundImage` radial-gradient), react-native-reanimated 4.7 + react-native-worklets(`scheduleOnRN`), @react-navigation/stack 7, vitest.

**Spec:** `docs/superpowers/specs/2026-12-21-map-home-circular-transition-design.md`

## Global Constraints

- 전환 시간 600ms, easing `cubic-bezier(0.65, 0, 0.35, 1)` (`Easing.bezier(0.65, 0, 0.35, 1)`).
- 빛: 브랜드 코랄 `COLORS.coral500`(`#DA4339`), 원 반지름 160px, 색 멈춤 α0.6(0%) → α0.28(32%) → 투명(68%), 불투명도 0 → 1(40% 지점) → 0. 객체 형식 `backgroundImage`만 쓴다(문자열 파서는 단위 없는 좌표를 조용히 버린다).
- 새 라이브러리 추가 금지.
- `presentation: 'transparentModal'` 금지(그 위 화면이 모달 전환으로 바뀌고 아래 Main 터치가 열림).
- `useReducedMotion()`이 참이면 애니메이션·빛 없이 즉시 바뀐다.
- 앱 확인 명령(`app/`에서): `bunx tsc --noEmit`, `bun run lint`, `bun run test:run`.
- 커밋 메시지는 한국어 `<type>(app): <제목>`, 푸터 `#288`. AI 서명·트레일러 금지.

## Review Focus

1. 닫기 직후 아주 빠른 연타(대시보드 아이콘 두 번, 아이콘 + Android 뒤로가기) → 지도 홈만 한 번 닫히고 대시보드가 남아야 한다. (Task 3 수동 확인 3-c)
2. 열리는 도중 Android 뒤로가기 → 현재 크기에서 바로 줄어들며 닫혀야 한다. (Task 1 `reverseDuration` 테스트 + Task 3 수동 확인 3-d)
3. 앱을 백그라운드로 보냈다가 돌아오는 동안 전환이 끊김 → 투명 지도 홈이 남아 터치를 막지 않아야 한다(폴백 타이머). (Task 2 수동 확인 2-c)
4. 닫는 중 지도 핀 탭 → 상세가 열리지 않아야 한다. (Task 3 수동 확인 3-e)
5. Android 3버튼 내비게이션 기기·가로 크기 변화 → 원이 화면 모서리까지 덮어야 한다(컨테이너 `onLayout` 기준). (Task 1 `revealMaxRadius` 모서리 테스트 + Task 3 Step 4 Android)

---

### Task 1: 원형 전환 순수 계산

**Files:**
- Create: `app/utils/circularReveal.ts`
- Test: `app/utils/circularReveal.test.ts`
- Modify: `app/constants/layout.ts` (`ROUND_ICON_BUTTON_SIZE = 40` 옮겨 옴)
- Modify: `app/components/atoms/RoundIconButton.tsx` (`export { ROUND_ICON_BUTTON_SIZE } from '../../constants/layout'`로 기존 경로 유지)

**Interfaces:**
- Produces:
  - `export const REVEAL_DURATION_MS = 600`
  - `export const REVEAL_EASING = [0.65, 0, 0.35, 1] as const`
  - `export const GLOW_RADIUS = 160`
  - `export interface Point { x: number; y: number }`
  - `export function toggleButtonCenter(screenWidth: number, topInset: number): Point` — 앱 바 맨 오른쪽 원형 버튼 중심. `x = screenWidth - SCREEN_SIDE_PADDING - ROUND_ICON_BUTTON_SIZE / 2`, `y = topInset + APP_BAR_HEIGHT / 2`. (상수는 `constants/layout`, `components/atoms/RoundIconButton`에서 가져온다. 홈·지도 홈 앱 바가 같은 상수로 놓는다.)
  - `export function revealMaxRadius(center: Point, width: number, height: number): number` — 가장 먼 모서리까지 거리 `Math.hypot(max(x, w−x), max(y, h−y))`, 올림(`Math.ceil`)해 모서리 1px 틈을 막는다.
  - `export function reverseDuration(progress: number): number` — 열리는 중 닫기로 뒤집을 때 남은 만큼만 걸리게 `REVEAL_DURATION_MS × progress`(progress = 0..1, 범위 밖은 자름).
  - `export const GLOW_PEAK = 0.4` — 빛이 가장 밝은 지점(전환 시간 대비 비율).

- [ ] **Step 1: 실패하는 테스트 작성** (`circularReveal.test.ts`)

```ts
// constants/layout.ts가 import 시점에 Platform.OS를 읽는다(launchLayout.test.ts와 같은 방식).
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));

describe('toggleButtonCenter', () => {
  it('앱 바 맨 오른쪽 40px 원형 버튼의 중심을 준다', () => {
    expect(toggleButtonCenter(390, 47)).toEqual({ x: 356, y: 79 });
  });
});
describe('revealMaxRadius', () => {
  it('오른쪽 위 버튼이면 왼쪽 아래 모서리까지 덮는다', () => {
    expect(revealMaxRadius({ x: 356, y: 79 }, 390, 844)).toBe(Math.ceil(Math.hypot(356, 765)));
  });
  it('가운데면 네 모서리까지 같은 거리', () => {
    expect(revealMaxRadius({ x: 50, y: 50 }, 100, 100)).toBe(Math.ceil(Math.hypot(50, 50)));
  });
});
describe('reverseDuration', () => {
  it('반쯤 열렸으면 절반 시간', () => expect(reverseDuration(0.5)).toBe(300));
  it('다 열렸으면 전체 시간', () => expect(reverseDuration(1)).toBe(600));
  it('범위를 넘거나 음수면 자른다', () => {
    expect(reverseDuration(1.5)).toBe(600);
    expect(reverseDuration(-0.2)).toBe(0);
  });
});
```

- [ ] **Step 2: 실패 확인** — Run: `bun run test:run utils/circularReveal.test.ts` (app/) — Expected: FAIL, 모듈 없음.
- [ ] **Step 3: `utils/circularReveal.ts` 구현** — 위 시그니처 그대로. 상수는 `constants/layout.ts`에서만 가져온다(`RoundIconButton.tsx`는 RN 컴포넌트라 node 테스트에서 import 불가 → `ROUND_ICON_BUTTON_SIZE`를 layout으로 옮기고 RoundIconButton은 재export).
- [ ] **Step 4: 통과 확인** — 같은 명령, Expected: PASS. `bunx tsc --noEmit`, `bun run lint` 통과.
- [ ] **Step 5: 커밋** — `feat(app): 원형 전환의 버튼 중심·반지름 계산 추가`

---

### Task 2: `CircularReveal` 컴포넌트

**Files:**
- Create: `app/components/organisms/CircularReveal.tsx`

**Interfaces:**
- Consumes: Task 1의 `REVEAL_DURATION_MS`, `REVEAL_EASING`, `GLOW_RADIUS`, `Point`, `revealMaxRadius`, `reverseDuration`.
- Produces:
  - `export type RevealPhase = 'opening' | 'open' | 'closing'`
  - `export function CircularReveal(props: { phase: RevealPhase; centerX: number; centerY: number; backgroundColor: string; onTransitionEnd: (phase: 'opening' | 'closing') => void; children: ReactNode })` (반환 타입 표기 생략 — React 19 타입에는 전역 `JSX`가 없다)

동작(스펙 설계 3·5·7·8·9):
- 루트: 전체 화면 `View`(`StyleSheet.absoluteFill`, 바탕 투명), `onLayout`으로 크기 `{width, height}`를 받는다. 첫 레이아웃 전에는 `useWindowDimensions()`를 초기값으로 쓴다. 최대 반지름은 `revealMaxRadius(center, width, height)`.
- 마스크: 공유 값 `progress`(0..1)를 애니메이션하고, `useAnimatedStyle` 안에서 `r = progress × maxRadius`를 계산한다(크기가 `onLayout`으로 바뀌어도 애니메이션을 다시 시작하지 않는다). `cx, cy, width, height`는 원시값 공유 값으로 넘긴다. 바깥 `Animated.View` = `position: 'absolute'` 원(`left: cx−r, top: cy−r, width/height: 2r, borderRadius: r, overflow: 'hidden'`), 안쪽 `Animated.View` = `position: 'absolute'`, 화면 크기 고정(`left: −(cx−r), top: −(cy−r), width, height`), 바탕색 `backgroundColor`(prop). 공유 값 `isOpen`(0/1)이 1이면 같은 두 뷰를 유지한 채 바깥은 `left:0, top:0, width, height, borderRadius: 0`, 안쪽은 `left:0, top:0`으로 둔다(트리를 바꾸지 않아 WebView가 다시 마운트되지 않음).
- phase 변화(전환마다 단조 증가하는 `transitionId` ref를 두고, 완료 콜백·폴백 타이머는 자기 id가 최신일 때만 `onTransitionEnd`를 부른다 — 늦게 도착한 이전 전환 콜백 폐기):
  - `'opening'`: `progress` 0 → 1, `withTiming(1, { duration: 600, easing: Easing.bezier(...REVEAL_EASING), reduceMotion: ReduceMotion.Never }, (finished) => finished && scheduleOnRN(end, id, 'opening'))`.
  - `'closing'`: 열려 있었으면 `progress = 1`, `isOpen = 0`으로 놓고, 현재 progress에서 0으로, 시간 `d = reverseDuration(현재 progress)`.
  - `'open'`: `isOpen = 1`, 빛 `cancelAnimation` 후 0.
- `onTransitionEnd`는 ref에 담아 effect 의존성에서 뺀다(부모가 매 렌더 새 함수를 넘겨도 애니메이션이 리셋되지 않게). effect 의존성은 `phase`만.
- 빛: 마스크 바깥(형제, 위) 전체 화면 `Animated.View`, `pointerEvents="none"`, `backgroundImage: [{ type: 'radial-gradient', shape: 'circle', size: <명시 반지름 GLOW_RADIUS>, position: { left: cx, top: cy }, colorStops: [{ color: 'rgba(218, 67, 57, 0.6)', positions: ['0%'] }, { color: 'rgba(218, 67, 57, 0.28)', positions: ['32%'] }, { color: 'rgba(218, 67, 57, 0)', positions: ['68%'] }] }]` — 네 필드 모두 필수, 정확한 `size`·`position` 형식은 `node_modules/react-native/types_generated/Libraries/StyleSheet/StyleSheetTypes.d.ts`의 `RadialGradientValue`로 맞춘다(마지막 색은 `transparent` 대신 코랄 α0 — 회색으로 탁해지지 않게). 불투명도: 전환 시간 `d`에 맞춰 `withSequence(withTiming(1, {duration: d × GLOW_PEAK}), withTiming(0, {duration: d × (1 − GLOW_PEAK)}))`, easing `Easing.inOut(Easing.ease)`, `reduceMotion: ReduceMotion.Never`.
- 터치 차단: `phase !== 'open'`이면 마스크·빛 위에 전체 화면 투명 `View`(`pointerEvents="auto"`)를 둔다.
- 접근성: `phase === 'closing'`이면 안쪽 내용에 `accessibilityElementsHidden` + `importantForAccessibility="no-hide-descendants"`.
- 동작 줄이기(`useReducedMotion()`): 공유 값 초기값부터 `useSharedValue(reduceMotion ? 1 : 0)`(첫 프레임 깜빡임 방지), 반지름은 바로 목표값, 빛 없음, `onTransitionEnd`는 다음 틱에 부른다.
- 폴백: 각 전환을 시작할 때 `setTimeout(d + 150)`으로 같은 id의 `onTransitionEnd`를 부르고, 정상 완료가 먼저 오면 취소한다. 언마운트 시 타이머 정리.

- [ ] **Step 1: 컴포넌트 작성** — 위 명세대로. 기존 `components/organisms/LaunchOverlay.tsx`의 `scheduleOnRN`·`useReducedMotion` 사용 방식을 따른다.
- [ ] **Step 2: 정적 확인** — Run: `bunx tsc --noEmit && bun run lint` (app/) — Expected: 오류 없음.
- [ ] **Step 3: 커밋** — `feat(app): 원형으로 퍼지고 줄어드는 CircularReveal 추가`

(수동 확인 2-a~2-c는 화면에 연결한 뒤 Task 3·4에서 한다: 2-a 원이 버튼 중심에서 퍼짐, 2-b 빛이 버튼 주변에만 번짐, 2-c 전환 중 홈 버튼으로 앱을 내렸다 올려도 지도 홈이 멈춘 채 터치를 막지 않음.)

---

### Task 3: 지도 홈에 연결하고 스택 전환 끄기

**Files:**
- Modify: `app/navigation/RootNavigator.tsx` (`MapHome` 스크린 options)
- Modify: `app/screens/MapHomeScreen.tsx` (`MapHomeScreen` 본문·반환부)

**Interfaces:**
- Consumes: Task 1 `toggleButtonCenter`, Task 2 `CircularReveal`, `RevealPhase`.

- [ ] **Step 1: 스택 옵션** — `MapHome` options를 `{ headerShown: false, animation: 'none', gestureEnabled: false, detachPreviousScreen: false, cardStyle: { backgroundColor: 'transparent' }, cardOverlayEnabled: false, cardShadowEnabled: false }`로. (`animation: 'none'`이 v7 stack 타입에 없으면 `cardStyleInterpolator: CardStyleInterpolators.forNoAnimation` + `transitionSpec`을 0ms로 대신한다 — `node_modules/@react-navigation/stack/lib/typescript` 타입으로 확인.)
- [ ] **Step 2: 지도 홈 상태와 닫기**
  - `const [phase, setPhase] = useState<RevealPhase>('opening')`, `const closingRef = useRef(false)`.
  - `const { x: centerX, y: centerY } = toggleButtonCenter(width, insets.top)` (`width`는 이미 있는 `useWindowDimensions()` 값).
  - `const close = () => { if (closingRef.current) return; closingRef.current = true; setSearchOpen(false); Keyboard.dismiss(); setPhase('closing'); }`
  - `onTransitionEnd`: `'opening'` → `if (!closingRef.current) setPhase('open')`; `'closing'` → 이 경로가 아직 스택에 있을 때만(`navigation.getState().routes.some((r) => r.key === route.key)`, `route`는 `useRoute()`) `navigation.goBack()` (화면의 navigation이라 이 경로 기준으로 닫힌다. 세션 만료 reset 등으로 이미 빠졌으면 아무것도 안 함).
  - 대시보드 아이콘 `onPress={close}`; `handleSend`의 `'sent'` 분기에서 `navigation.goBack()` 대신 `close()`.
  - `handleSend`·`handleSearch`·`handleMessage`는 맨 앞에서 `closingRef.current`면 바로 끝낸다(닫는 중 질문 전송·탐색 이동·핀 → 상세 차단; `handleSend`는 `false` 반환).
  - Android 뒤로가기: `useFocusEffect(useCallback(() => { const sub = BackHandler.addEventListener('hardwareBackPress', () => { if (searchOpen) { setSearchOpen(false); return true; } close(); return true; }); return () => sub.remove(); }, [searchOpen]))` — `close`는 ref만 읽으므로 의존성에 넣지 않아도 되게 `useCallback`/ref로 안정화.
  - 반환부: 바깥 `Screen`은 바탕을 투명으로 바꾸고(원 바깥으로 아래 대시보드가 보여야 함), 그 안의 기존 내용 전체를 `<CircularReveal phase={phase} centerX={centerX} centerY={centerY} backgroundColor={HOME_THEME.mapBg} onTransitionEnd={...}>`로 감싼다. `Screen`에 `accessibilityViewIsModal={phase !== 'closing'}`, `onAccessibilityEscape={close}`.
- [ ] **Step 3: 정적 확인** — `bunx tsc --noEmit && bun run lint && bun run test:run` — Expected: 모두 통과.
- [ ] **Step 4: 클리핑 게이트 — iOS 시뮬레이터(iPhone 17, iOS 27 = Liquid Glass)와 Android 에뮬레이터(Medium_Phone_API_35)에서 바로 확인** (설계 4번: 본격 다듬기 전에 원형 마스크가 WebView·유리를 제대로 자르는지부터 본다) — `bun run ios` / `bun run android` 후 양쪽에서:
  - 3-a 대시보드 `지도로 보기` → 버튼 중심에서 원이 퍼지며 지도 홈, 코랄 빛이 버튼 주변에만. 옆으로 밀리는 움직임 없음.
  - 3-b `대시보드로 보기` → 원이 버튼으로 줄며 대시보드. 왼쪽 가장자리 스와이프로 닫히지 않음.
  - 3-c 대시보드 아이콘 빠르게 두 번 → 한 번만 닫힘.
  - 3-e 닫는 중 핀 탭 → 상세 안 열림. 열린 상태 핀 탭 → 상세는 지금처럼 옆에서 push.
  - 질문 보내기 → 원이 줄고 홈 담이 채팅에 질문이 이어짐. 검색 제출 → 탐색 탭으로 이동.
  - 유리 버튼·알약이 전환 중·후 깨지지 않음. 원 바깥으로 지도가 새지 않음.
- [ ] **Step 5: 커밋** — `feat(app): 지도 홈을 원형 전환으로 열고 닫기` (본문: 스택 슬라이드 대신 모드 전환처럼 보이게 하려는 이유)

---

  - Android 추가: 3-d 열리는 중 하드웨어 뒤로가기 → 현재 크기에서 줄며 닫힘, 열린 뒤 하드웨어 뒤로가기로 닫힘, 3버튼 내비게이션에서 원이 아래 모서리까지 덮음.

### Task 4: 클리핑 대안(게이트에서 샌 경우만)

**Files:**
- Modify (필요할 때만): `app/screens/MapHomeScreen.tsx`

- [ ] **Step 1: WebView가 원 바깥으로 새는 플랫폼** — 그 플랫폼에서 `phase !== 'open'`인 동안 WebView를 `opacity: 0`으로 둔다(언마운트하지 않는다). 바탕은 `CircularReveal`의 `backgroundColor`(`HOME_THEME.mapBg`)가 채운다.
- [ ] **Step 2: iOS 유리가 깨지는 경우** — 유리 컴포넌트(`GlassSurface`/`GlassPressable`, 그리고 그것을 내부에서 쓰는 `RoundIconButton`·`HeaderSearch`·`MapAskDock`)에는 런타임 대체 경로가 없어 고치는 범위가 커진다. 여기서 멈추고 증상 스크린샷과 함께 사용자에게 선택지를 묻는다. 새지 않으면 Step 1·2는 건너뛰고 그 사실을 PR에 적는다.
- [ ] **Step 3: 정적 확인** — `bunx tsc --noEmit && bun run lint && bun run test:run`.
- [ ] **Step 4: 커밋(변경이 있을 때만)** — `fix(app): Android 지도 홈 원형 전환에서 지도가 원 밖으로 새지 않게 하기`

---

### Task 5: 교차검증·PR

- [ ] **Step 1:** 전체 diff를 agy(`gemini-4-neon-high`)로 리뷰받고, 맞는 지적만 반영해 커밋.
- [ ] **Step 2:** `feat/288-work` → `feat/288` fast-forward 병합, worktree 정리는 PR 후. PR은 `.github/pull_request_template.md` 형식, `Closes #288`, 테스트 플랜에 시뮬레이터·에뮬레이터 확인 항목을 적는다. push·PR은 사용자 확인 후.

## 교차검증 기록

- 2026-12-21 agy `gemini-4-neon-high` 계획 리뷰: layout.ts의 RN 의존(테스트 mock), React 19 `JSX` 타입, 열기 완료·닫기 경쟁(transitionId·가드), progress 기반 반지름·콜백 ref, 스택 잔존 확인 후 goBack, 클리핑 게이트 앞당김·유리 대안 범위, RadialGradientValue 필드(`positions` 배열), 빛·폴백 시간 맞춤, 동작 줄이기 초기값, useFocusEffect·닫는 중 입력 가드를 반영함.

---

## 추가 계획 — 지도 홈을 홈 탭 안으로 (하단 탭 유지)

설계: 위 spec의 "추가 결정 — 지도 홈에도 하단 탭".

### Task 6: 지도 모드 상태 전이와 하단 여백 계산 (순수 함수, TDD)

**Files:** Create `app/utils/mapHomeMode.ts`, `app/utils/mapHomeMode.test.ts`; Modify `app/utils/circularReveal.ts`·`.test.ts`(쓰지 않게 되는 `popSelfAction` 삭제)

- `type MapMode = 'closed' | RevealPhase`, `type MapModeEvent = { type: 'open' } | { type: 'close' } | { type: 'revealEnd'; phase: 'opening' | 'closing' }`
- `mapModeReducer(mode, event): MapMode` — 테스트:
  closed+open→opening, opening+revealEnd(opening)→open, open+close→closing, opening+close→closing,
  closing+close→closing, closed+close→closed, closing+revealEnd(opening)→closing(늦게 온 신호),
  closing+revealEnd(closing)→closed, open+open→open, closing+open→closing.
- `mapHomeBottomInset({ glass, insetBottom, tabBarTotal }): number` — 유리면 insetBottom(탭 바 포함), 아니면 tabBarTotal.
  테스트: (true, 83, 80)→83, (false, 48, 80)→80.

### Task 7: 홈 탭이 지도를 오버레이로 열고 닫기

**Files:** `app/navigation/MainTabNavigator.tsx`, `app/navigation/RootNavigator.tsx`, `app/types/navigation.ts`, `app/screens/MapHomeScreen.tsx`

- `MapHomeScreen` props: `{ phase: RevealPhase; onClose: () => void; onRevealEnd: (p: 'opening'|'closing') => void }`. 스택·popSelf 코드 제거.
  닫는 중 입력 차단은 `phase === 'closing'`으로. 닫기 시작 시 검색 닫기·키보드 내리기.
  아래 여백은 `mapHomeBottomInset`, 지도 레이어 bottom은 0(탭 화면이 이미 시스템 버튼 위에서 끝남 / 유리는 탭 바 뒤까지).
  검색 → `navigate('Main', { screen: 'Explore', params: { query } })` 유지(탭 이동, 지도는 남음).
- `HomeTabScreen`: `useReducer(mapModeReducer, 'closed')`. 대시보드 지도 버튼 → open. `mode !== 'closed'`면 `MapHomeScreen`을 절대 위치로 덮고,
  대시보드는 `accessibilityElementsHidden`/`importantForAccessibility="no-hide-descendants"`.
  `tabPress` 리스너: 홈 탭이 이미 포커스이고 지도가 열려 있으면 close.
- `CustomTabBar`: 누르면 `navigation.emit({ type: 'tabPress', target, canPreventDefault: true })` 후 막히지 않았으면 navigate.
- `MapHome` 경로·타입 삭제.
- 검증: tsc·lint·테스트.

### Task 8: 실기기 확인

아이폰(유리) E2E + Android 에뮬레이터: 열기/닫기, 다른 탭 다녀와도 지도 유지, 홈 탭 재탭으로 닫기, Android 뒤로가기,
핀 → 상세 → 뒤로(지도 유지), 질문 입력 키보드 위치, 질문 보내기 → 홈 담이 대화.

### Review Focus (추가)

1. 지도 여는/닫는 도중 다른 탭으로 이동 → 돌아왔을 때 멈춘 상태 없음(전환이 끝나 있어야 함).
2. 홈 탭 재탭이 지도 닫힘 중·여는 중일 때 두 번 처리되지 않음.
3. Android 키보드: 지도 질문 입력창이 키보드 위에, 탭 바와 겹치지 않음.
4. 지도가 열린 동안 아래 대시보드 입력창의 키보드 리스너가 지도 입력에 반응해 레이아웃이 튀지 않음.

### agy 계획 검토 반영 (Task 7 보강)

- `accessibilityViewIsModal` 제거(형제인 탭 바까지 VoiceOver에서 가림). 대시보드 숨김은 `opening`·`open`일 때만.
- `HomeContent`에 `covered` prop: 덮인 동안 유리 키보드 높이 리스너·KeyboardAvoidingView·채팅 뒤로가기·자동 넘김을 끄고,
  `HomeDock` 예시 문구 순환도 멈춘다. 지도를 열 때 대시보드 검색을 접고 키보드를 내린다.
- 지도 하단 키보드 회피는 홈과 같이 `keyboardVerticalOffset={-bottomInset}` + 고정 `bottomInset`(Android resize·하드웨어 키보드 대응).
- 처음 맞출 아래 여백 = `FIT_PADDING_BOTTOM + bottomInset`. 지도 레이어는 bottom 0. `mapLayerBottom`·`mapFitBottom` 삭제.
- `MapHomeScreen`은 내비게이션을 쓰지 않고 `onSearch`·`onPressDetail`을 props로 받는다. 연타 방지 ref 유지,
  `phase === 'closing'`이 되면(홈 탭 재탭 포함) 검색 접기·키보드 내리기.
- `tabPress`: 홈 탭 navigation 타입을 BottomTab 합성 타입으로. `preventDefault` 호출 안 함(시스템 탭 바는 지원 안 함).
  캡슐 탭 바는 `route.key`로 emit하고, 포커스 아닌 탭이며 막히지 않았을 때만 navigate.
- Android 탭 왕복 시 WebView 분리·재부착 확인(문제면 `detachInactiveScreens={false}`).
- 알려진 제약: iOS 26+ 시스템 탭 바는 홈 탭 재탭 때 대시보드 스크롤을 맨 위로 올린다(옵션 없음).
