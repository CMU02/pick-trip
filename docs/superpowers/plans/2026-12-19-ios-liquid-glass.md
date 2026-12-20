# iOS Liquid Glass 적용 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** iOS 26 이상에서 PickTrip의 내비게이션·조작 층(탭 바, 앱 바 버튼·검색창, 하단 Dock, 지도 위 알약)을 Liquid Glass로 바꾸고, iOS 26 미만과 Android는 지금 모양 그대로 둔다.

**Architecture:** `expo-glass-effect`를 OTA에 안전하게 늦게 불러오는 로더(`services/liquidGlass.ts`)가 `LIQUID_GLASS`를 정한다. 공통 부품 `GlassSurface`와 `GlassPressable`이 유리일 때는 `GlassView`를, 아닐 때는 지금 컴포넌트와 똑같은 트리를 그린다. 화면 배치 변경(앱 바·Dock 띄우기, 아래쪽 안전 영역)은 모두 `LIQUID_GLASS`일 때만 적용하고, 여백 계산은 RN을 import하지 않는 순수 함수로 둔다.

**Tech Stack:** Expo SDK 58, React Native 0.88, expo-glass-effect ~58.0.6, styled-components, react-navigation 7, expo-linear-gradient, vitest(node)

**Spec:** `docs/superpowers/specs/2026-12-19-ios-liquid-glass-design.md` (승인됨. 계획과 다르면 설계가 우선이다)

## Global Constraints

- 작업 폴더 `/Users/choehyeonjun/Project/picktrip-feat-273`, 브랜치 `feat/273-work`. 명령은 `app/`에서 실행한다.
- `expo-glass-effect`는 어떤 파일에서도 값으로 정적 import하지 않는다(`import type`만 허용). 불러오는 곳은 `services/liquidGlass.ts` 한 곳이다.
- 유리를 품은 뷰와 그 부모의 `opacity`는 항상 1이다. 투명도를 애니메이션하지 않는다.
- `isInteractive`는 요소마다 고정하고 실행 중에 바꾸지 않는다. `GlassView`에는 항상 `colorScheme="light"`를 준다.
- 유리 위 글자·아이콘은 최소 `COLORS.ink700`(`#333333`)이다. 활성 탭 코랄은 예외다.
- 대체 모양(`LIQUID_GLASS === false`)에서는 뷰 트리, 스타일, `activeOpacity`, 레이아웃이 지금과 같아야 한다. `constants/layout.ts`의 기존 상수 값은 바꾸지 않는다.
- 앱 바 `zIndex`는 10으로 한다(토스트 50보다 낮다). 앱 바 빈 영역과 그라데이션 층은 터치를 막지 않는다(`pointerEvents="box-none"` 또는 `"none"`).
- 그라데이션 값: 위쪽 `GlassTopFade`는 `rgba(255,255,255,0.96)` → `rgba(255,255,255,0.9)`(0.72) → `rgba(255,255,255,0)`(1). 아래쪽 `GlassBottomFade`는 `rgba(255,255,255,0)`(0) → `0.3`(0.4) → `0.8`(0.75) → `0.92`(1).
- 범위 밖(바꾸지 않는다): 모달과 바텀 시트 전부, 본문 카드·목록·사진 위 태그, `AddToBasketButton`, 빈 바구니 버튼, `damiButtons`, `ChatBack`, `MapSummaryCard`, 상세·일정 `Sheet`, 시안에 없는 스택 화면.
- 커밋 전 확인: `bunx tsc --noEmit`, `bun run lint`, `bun run test:run`. 커밋 메시지는 git-convention을 따르고, 푸터에 `#273`을 단다. AI 서명이나 출처 표기는 넣지 않는다.
- iPhone 실기기 빌드에 필요한 `ios.bundleIdentifier`(`com.hyeonjun1968.picktrip`), `ios.appleTeamId`(`5JKMP6D4C5`), 그리고 생성된 `ios/` 폴더의 푸시 권한 제거는 빌드할 때만 로컬에서 하고 커밋하지 않는다.
- Android 확인은 Galaxy 실기기(`adb -s R3CN20S850J`)로만 한다. 다른 앱과 시스템 창(로그인 확인 등)은 건드리지 않는다.

## Review Focus

1. 홈에서 입력창을 누르거나 채팅 중에 키보드가 열려도, 입력창이 키보드 바로 위에 보이고 마지막 말풍선이 가려지지 않아야 한다 → Task 4 실기기 단계
2. 유리 버튼을 빠르게 누르거나 길게 눌러도 `onPress`가 빠짐없이 불리고, 유리가 깜빡이지 않아야 한다 → Task 2 실기기 단계
3. Android와 iOS 26 미만 화면이 변경 전과 픽셀 단위로 같아야 한다 → Task 1 기준 캡처, Task 9 비교
4. 유리 모듈이 없는 옛 바이너리가 이 JS를 받아도 크래시 없이 대체 모양으로 떠야 한다 → Task 1 강제 확인 단계
5. 큰 글씨 설정에서도 탭 화면, 홈 Dock, 일정 하단 바 위의 마지막 항목이 가려지지 않아야 한다 → Task 4·5·7 실기기 단계

---

### Task 1: 유리 기반 (설치, 판단, 공통 부품)

**Files:**
- Modify: `app/package.json`, `app/bun.lock`(루트 lock 파일 위치를 따른다)
- Create: `app/utils/resolveLiquidGlass.ts`, `app/utils/resolveLiquidGlass.test.ts`
- Create: `app/services/liquidGlass.ts`
- Create: `app/components/atoms/GlassSurface.tsx`, `app/components/atoms/GlassPressable.tsx`

**Interfaces:**
- Produces:
  - `resolveLiquidGlass(input: { os: string; hasNativeModule: boolean; isLiquidGlassAvailable: () => boolean; isGlassEffectAPIAvailable: () => boolean; isDev: boolean; forceFlat: boolean }): boolean`
  - `services/liquidGlass.ts`: `export const LIQUID_GLASS: boolean`, `export const NativeGlassView: ComponentType<GlassViewProps> | null` (`GlassViewProps`는 `import type`으로 가져온다)
  - `GlassSurface` props: `{ radius: number | { topLeft?: number; topRight?: number; bottomLeft?: number; bottomRight?: number }; glassStyle?: 'regular' | 'clear'; tint?: ColorValue; interactive?: boolean; style?: StyleProp<ViewStyle>; shadowStyle?: StyleProp<ViewStyle>; fallbackStyle: StyleProp<ViewStyle>; children?: ReactNode; pointerEvents?: ViewProps['pointerEvents'] }`
    - 유리: 바깥 `View`(`style` + `shadowStyle`) > `NativeGlassView`(절대 채움, 반지름, `overflow: hidden`, `colorScheme="light"`) + 자식.
    - 대체: `View`(`style` + `fallbackStyle`) 하나에 자식.
  - `GlassPressable` props: `PressableProps` 중 `onPress`, `disabled`, `hitSlop`, 접근성 속성 + `GlassSurface`의 표면 props + `fallbackActiveOpacity: number`
    - 유리: `Pressable` + `GlassSurface(interactive)`. 겹침 순서는 Task 2에서 확정한다.
    - 대체: `TouchableOpacity`(`activeOpacity={fallbackActiveOpacity}`, `style` + `fallbackStyle`) 하나. 지금 컴포넌트와 같은 트리다.

- [ ] **Step 1: Galaxy 기준 캡처를 남긴다**
  - 지금 설치된 Release 앱(main과 같은 #275 빌드)으로 홈, 탐색, 바구니(빈·채움), 내 정보, 상세, 일정 결과, 지도 홈을 캡처한다.
  - 저장 위치: `/private/tmp/claude-501/s/535859932257/scratchpad/glass-baseline/android/`
  - 각 화면은 맨 위와 맨 아래까지 스크롤한 상태를 함께 남긴다.
- [ ] **Step 2: 설치하고 빌드 환경을 확인한다**
  - Run: `bun expo install expo-glass-effect` → `package.json`에 `"expo-glass-effect": "~58.0.6"`이 들어간다.
  - `node_modules/expo-glass-effect`의 진입점을 읽고 두 가지를 기록한다(커밋 본문에 적는다).
    - 네이티브 모듈 이름(`requireNativeModule`/`requireNativeView`에 넘기는 문자열)
    - 진입점이 모듈 평가 시점에 네이티브 모듈을 필수로 요구하는지
  - `xcodebuild -version`이 26 이상인지 확인한다.
- [ ] **Step 3: `resolveLiquidGlass` 실패 테스트를 쓴다** (`utils/resolveLiquidGlass.test.ts`)
  - `it('iOS에서 모듈이 있고 두 확인이 참이면 유리를 쓴다')` → `true`
  - `it('네이티브 모듈이 없으면 쓰지 않는다')` → `false`(두 확인 함수는 호출되지 않아야 한다: `vi.fn` 호출 0회)
  - `it('확인 함수 하나라도 거짓이면 쓰지 않는다')` → 각각 `false`
  - `it('확인 함수가 예외를 던지면 쓰지 않는다')` → `false`, 예외가 밖으로 나오지 않는다
  - `it('Android면 다른 값과 관계없이 쓰지 않는다')` → `os: 'android'`, 나머지 모두 참 → `false`
  - `it('개발 중 강제 끄기가 켜지면 쓰지 않는다')` → `isDev: true, forceFlat: true` → `false`
  - `it('릴리스에서는 강제 끄기를 무시한다')` → `isDev: false, forceFlat: true`, 나머지 참 → `true`
- [ ] **Step 4: 실패를 확인한다** — Run: `bun run test:run utils/resolveLiquidGlass.test.ts` → FAIL(모듈 없음)
- [ ] **Step 5: `utils/resolveLiquidGlass.ts`를 구현한다** (RN·expo import 금지)
- [ ] **Step 6: 통과를 확인한다** — 같은 명령 → 7개 PASS
- [ ] **Step 7: `services/liquidGlass.ts`를 구현한다**
  - `Platform.OS`와 `requireOptionalNativeModule('<Step 2에서 확인한 이름>')`(from `expo`)로 모듈이 있는지 본다.
  - 있을 때만 `try { require('expo-glass-effect') } catch {}`로 불러온다.
  - `forceFlat`은 `process.env.EXPO_PUBLIC_FORCE_FLAT_GLASS === '1'`, `isDev`는 `__DEV__`다.
- [ ] **Step 8: `GlassSurface`, `GlassPressable`을 구현한다** (Interfaces대로)
- [ ] **Step 9: 정적 import가 없는지 확인한다**
  - Run: `grep -rn "from 'expo-glass-effect'" app --include=*.ts --include=*.tsx | grep -v node_modules | grep -v "import type"`
  - Expected: 출력 없음
- [ ] **Step 10: 확인 명령을 돌리고 커밋한다**
  - `bunx tsc --noEmit && bun run lint && bun run test:run` → 모두 통과
  - 커밋: `feat(app): Liquid Glass 사용 판단과 공통 유리 부품 추가`

### Task 2: 원형 버튼, 검색창, 공유 중 표시

**Files:**
- Modify: `app/components/atoms/RoundIconButton.tsx`, `app/components/atoms/CircleIconButton.tsx`, `app/components/molecules/HeaderSearch.tsx`, `app/screens/ItineraryResultScreen.tsx`(`SharingIndicator`, 약 464-474줄)

**Interfaces:**
- Consumes: `GlassPressable`, `GlassSurface`, `LIQUID_GLASS` (Task 1)
- Produces: 공개 props는 바꾸지 않는다(`RoundIconButton`, `CircleIconButton`, `HeaderSearch`를 쓰는 화면은 수정이 필요 없다).

- [ ] **Step 1: `RoundIconButton`을 `GlassPressable`로 바꾼다**
  - 유리: 원형(반지름 20), `regular`, `interactive`, 테두리 없음.
  - 대체: `fallbackStyle`은 지금 스타일 그대로(1px `roundButtonBorder`, `roundButtonBg`), `fallbackActiveOpacity={0.7}`.
- [ ] **Step 2: `CircleIconButton`을 바꾼다**
  - `photo`는 Step 1과 같다.
  - `solid`는 유리에 흰 틴트 `rgba(255,255,255,0.58)`을 준다.
  - `active`가 참이면 유리를 쓰지 않는 단색 부품(지금 스타일)을 그린다. `active`가 바뀌면 부품을 바꿔 끼운다.
- [ ] **Step 3: `HeaderSearch`를 바꾼다**
  - `Box`(폭 애니메이션 뷰) 안에 `GlassSurface`를 절대 채움 자식으로 둔다. `interactive`는 `false` 고정이다.
  - 열림일 때 틴트는 `rgba(255,255,255,0.76)`, 닫힘일 때 틴트는 없다.
  - 대체 모양은 지금 `Box` 스타일(1px 테두리, 인라인 배경) 그대로다.
- [ ] **Step 4: `SharingIndicator`를 `RoundIconButton`과 같은 유리 표면(`GlassSurface`)으로 바꾼다**
- [ ] **Step 5: iPhone 개발 빌드를 만든다**
  - `app.json`에 Global Constraints의 서명 값을 임시로 넣는다.
  - `CI=1 bunx expo prebuild --clean --platform ios`를 실행하고, `ios/picktripapp/picktripapp.entitlements`에서 `aps-environment`를 지운다.
  - `bunx expo run:ios --device 00008140-00145C103CBB001C`로 빌드한다.
  - `app.json`은 바로 되돌린다(`git diff app/app.json`이 이 작업 전과 같아야 한다).
- [ ] **Step 6: 실기기에서 유리와 누름을 확인한다** (Review Focus 2)
  - 홈 앱 바의 알림·지도 버튼과 검색창에 유리가 보인다. 보이지 않으면 Step 2의 모듈 이름과 `LIQUID_GLASS`부터 확인한다.
  - 버튼을 빠르게 10번, 길게 1번 눌러 `onPress`가 매번 불리고 유리가 깜빡이지 않는지 본다.
  - `GlassPressable`의 두 겹침 순서(`Pressable` 바깥 / `GlassView` 바깥)를 모두 시험하고, 조건을 만족하는 쪽으로 확정한다. 확정한 순서는 `GlassPressable.tsx` 주석에 이유와 함께 남긴다.
  - 검색창을 열고 닫으며 폭 애니메이션 중 모서리가 깨지지 않는지 본다.
  - 상세 화면의 찜을 켜고 끄며 단색 ↔ 유리 전환을 본다.
- [ ] **Step 7: OTA 방어를 확인한다** (Review Focus 4)
  - 개발 빌드에서 `requireOptionalNativeModule`에 일부러 없는 이름을 넘긴다.
  - 앱이 크래시 없이 대체 모양으로 뜨는지 확인하고, 원래 이름으로 되돌린다.
- [ ] **Step 8: 확인 명령, 커밋**
  - 커밋: `feat(app): 원형 버튼과 검색창에 Liquid Glass 적용`

### Task 3: 탭 바, 탭 아래쪽, 공통 띄움 부품

**Files:**
- Create: `app/utils/glassLayout.ts`, `app/utils/glassLayout.test.ts`
- Create: `app/components/atoms/GlassTopFade.tsx`, `app/components/atoms/GlassBottomFade.tsx`, `app/components/molecules/FloatingAppBar.tsx`
- Modify: `app/components/molecules/TabBar.tsx`, `app/navigation/MainTabNavigator.tsx`(`ScreenContainer`, `edges`)

**Interfaces:**
- Produces (`utils/glassLayout.ts`, RN import 금지, 상수는 인자로 받는다):
  - `glassTopContentInset(insetTop: number, appBarHeight: number, base: number): number` = `insetTop + appBarHeight + base`
  - `glassTabBarBottom(insetBottom: number, tabBarBottom: number): number` = `insetBottom + tabBarBottom`
  - `glassBottomClearance(base: number, insetBottom: number): number` = `base + insetBottom`
  - `floatingDockBottom(input: { keyboardHeight: number; followKeyboard: boolean; insetBottom: number; tabBarTotal: number }): number` = 키보드를 따라가고 `keyboardHeight > 0`이면 `keyboardHeight`, 아니면 `insetBottom + tabBarTotal`
  - `floatingDockScrollBottom(dockHeight: number, dockBottom: number, extra: number): number` = `dockHeight + dockBottom + extra`
- Produces (부품):
  - `GlassTopFade({ height }: { height: number })`: 화면 위쪽에 절대 배치, `pointerEvents="none"`
  - `GlassBottomFade({ height }: { height: number })`: 화면 아래쪽에 절대 배치(`bottom: 0`), `pointerEvents="none"`
  - `FloatingAppBar({ children, onBarHeight }: { children: ReactNode; onBarHeight?: (height: number) => void })`
    - `LIQUID_GLASS`일 때: 절대 배치(`top: 0`, `zIndex: 10`, `pointerEvents="box-none"`). `GlassTopFade`(높이 `insetTop + 측정한 바 높이 + 24`)를 깔고, `paddingTop: insetTop` 아래에 `children`을 둔다.
    - `onBarHeight`로 `children`의 측정 높이(인셋 제외)를 알린다. 화면들은 이 값을 `glassTopContentInset`의 `appBarHeight`로 쓴다. 첫 측정 전에는 `APP_BAR_HEIGHT`를 쓴다. 탐색 등 `ScreenHeader`의 실제 높이는 64와 다를 수 있기 때문이다.
    - 대체일 때: `children`을 그대로 돌려준다.

- [ ] **Step 1: `glassLayout` 실패 테스트를 쓴다** (`utils/glassLayout.test.ts`)
  - `glassTopContentInset(59, 64, 6)` → `129`
  - `glassTabBarBottom(34, 0)` → `34`
  - `glassBottomClearance(75, 34)` → `109`
  - `floatingDockBottom({ keyboardHeight: 336, followKeyboard: true, insetBottom: 34, tabBarTotal: 63 })` → `336`
  - `floatingDockBottom({ keyboardHeight: 336, followKeyboard: false, insetBottom: 34, tabBarTotal: 63 })` → `97`
  - `floatingDockBottom({ keyboardHeight: 0, followKeyboard: true, insetBottom: 34, tabBarTotal: 63 })` → `97`
  - `floatingDockScrollBottom(120, 97, 12)` → `229`
- [ ] **Step 2: 실패 확인 → Step 3: 구현 → Step 4: 통과 확인** (`bun run test:run utils/glassLayout.test.ts`)
- [ ] **Step 5: `GlassTopFade`, `GlassBottomFade`, `FloatingAppBar`를 구현한다** (Global Constraints의 그라데이션 값)
- [ ] **Step 6: `TabBar`를 바꾼다**
  - `Bar`를 `GlassSurface`(반지름 34, `regular`, `interactive` 아님)로 바꾼다. 유리일 때 테두리와 그림자는 없애거나 옅게 한다(값은 실기기에서 정한다).
  - `TabButton`은 `Pressable`로 바꾸고, 유리일 때는 누름에 투명도를 쓰지 않는다. 대체일 때는 지금 `TouchableOpacity`(0.7)다.
  - 유리일 때 비활성 아이콘·라벨은 `ink700`이다.
  - `Dock`의 `bottom`은 유리일 때 `glassTabBarBottom(insets.bottom, TAB_BAR_BOTTOM)`이다.
- [ ] **Step 7: `MainTabNavigator`를 바꾼다**
  - 유리일 때 `ScreenContainer`의 `edges`는 `['left','right']`이고 바탕은 흰색 그대로다. 대체일 때는 지금 값(`['bottom','left','right']`)이다.
- [ ] **Step 8: 실기기에서 확인한다**
  - 개발 빌드를 Metro로 다시 불러온다. 네이티브 변경이 없으므로 재빌드는 필요 없다.
  - 탭 바가 유리 캡슐로 화면 아래 홈 인디케이터 위에 떠 있는지, 탭 전환과 바구니 배지를 확인한다.
  - 이 단계에서는 탭 화면의 아래쪽 여백이 아직 모자랄 수 있다. Task 4·5에서 맞춘다.
- [ ] **Step 9: 확인 명령, 커밋**
  - 커밋: `feat(app): 탭 바를 Liquid Glass 캡슐로 바꾸고 탭 아래쪽 안전 영역 정리`

### Task 4: 홈 (앱 바, Dock, 키보드, 채팅)

**Files:**
- Create: `app/hooks/useKeyboardHeight.ts`
- Modify: `app/screens/HomeContent.tsx`, `app/components/dami/HomeDock.tsx`, `app/components/dami/DamiChat.tsx`

**Interfaces:**
- Consumes: `FloatingAppBar`, `GlassBottomFade`, `floatingDockBottom`, `floatingDockScrollBottom`, `glassTopContentInset` (Task 3), `GlassSurface`, `GlassPressable` (Task 1)
- Produces:
  - `useKeyboardHeight(): number`: iOS는 `keyboardWillShow`/`keyboardWillHide`, Android는 `Did` 이벤트의 `endCoordinates.height`. 숨김이면 0이다. (`useKeyboardVisible`과 같은 패턴)
  - `HomeDock` 새 선택 props: `floatingBottom?: number`(있으면 절대 배치하고, 그 값이 `bottom`이 된다), `onHeightChange?: (height: number) => void`
  - `DamiChat` 새 선택 props: `topInset?: number`(로그 위쪽 여백과 `Notice.top`에 더한다), `bottomInset?: number`(로그 아래쪽 여백을 이 값으로 바꾼다)

- [ ] **Step 1: `useKeyboardHeight`를 구현한다**
- [ ] **Step 2: `HomeDock`을 바꾼다**
  - 유리일 때: `floatingBottom`으로 절대 배치하고, 흰 바탕과 18px `Fade`를 없앤다. `onLayout`으로 높이를 알린다.
  - 칩은 `GlassPressable`(`interactive`, 반지름 17)이다. 눌린 칩은 코랄 단색 부품으로 바꿔 끼운다. `pending`일 때는 `disabled`만 건다.
  - `Composer`는 `GlassSurface`(반지름 26, 틴트 `rgba(255,255,255,0.5)`)이고, 보낼 글이 없을 때 보내기 바탕은 `rgba(0,0,0,0.06)`이다.
  - 대체일 때는 지금과 같다(`margin-bottom: TAB_BAR_TOTAL`, 흰 바탕, `Fade`).
- [ ] **Step 3: `HomeContent`를 바꾼다** (유리일 때만)
  - `AppBar`는 `FloatingAppBar`로 감싸고 흰 바탕을 걷는다. JSX에서는 본문 앞에 그대로 둔다.
  - `Screen`(`KeyboardAvoidingView`)은 유리일 때 키보드 회피를 끈다(`enabled={false}`).
  - `dockBottom = floatingDockBottom({ keyboardHeight, followKeyboard, insetBottom: insets.bottom, tabBarTotal: TAB_BAR_TOTAL })`
    - `followKeyboard`는 지금 동작과 같게 정한다. 먼저 대체 모양 빌드에서 검색창 키보드가 열릴 때 Dock이 따라 올라오는지 보고, 그 동작을 그대로 옮긴다.
  - `GlassBottomFade` 높이는 `dockBottom + dockHeight`, 위치는 Dock 아래 층이다.
  - `Body` 위쪽 여백은 `glassTopContentInset(insets.top, barHeight, 6)`(6은 지금 `contentContainerStyle.paddingTop`, `barHeight`는 `onBarHeight` 값), 아래쪽 여백은 `floatingDockScrollBottom(dockHeight, dockBottom, 24)`다.
  - 채팅 모드에서는 `DamiChat`에 `topInset={insets.top + barHeight}`, `bottomInset={floatingDockScrollBottom(dockHeight, dockBottom, 32)}`를 넘긴다.
- [ ] **Step 4: 확인 명령**
- [ ] **Step 5: 실기기에서 확인한다** (Review Focus 1, 5)
  - 홈을 끝까지 스크롤하면 마지막 섹션이 Dock 위에서 끝나고, 본문이 Dock과 탭 바 뒤로 화면 맨 아래까지 비친다.
  - 맨 위에서 첫 섹션이 지금과 같은 위치에서 시작한다.
  - 입력창을 누르면 입력창이 키보드 바로 위에 온다. 검색창 키보드에서는 Step 3에서 확인한 지금 동작과 같다.
  - 채팅을 열면 첫 말풍선이 앱 바 아래에서 시작하고, 안내 문구가 앱 바 아래에 보인다. 키보드가 열려도 마지막 말풍선이 보인다.
  - 설정 > 손쉬운 사용 > 더 큰 텍스트를 최대로 두고 다시 확인한다.
  - VoiceOver로 앱 바가 본문보다 먼저 읽히는지 확인한다.
- [ ] **Step 6: 커밋** — `feat(app): 홈 앱 바와 Dock을 본문 위에 띄우고 Liquid Glass 적용`

### Task 5: 탐색, 바구니, 내 정보

**Files:**
- Modify: `app/screens/ContentExploreScreen.tsx`, `app/screens/BasketRefineContent.tsx`, `app/screens/ProfileContent.tsx`

**Interfaces:**
- Consumes: `FloatingAppBar`, `GlassBottomFade`, `glassTopContentInset`, `glassBottomClearance` (Task 3)

- [ ] **Step 1: 세 화면의 앱 바를 띄운다** (유리일 때만)
  - `SafeAreaView edges={['top']}` 대신 위쪽 인셋을 직접 쓴다.
  - `ScreenHeader`(바구니는 오른쪽 `RoundIconButton` 포함)를 `FloatingAppBar`로 감싸고, 흰 바탕은 걷는다.
  - 스크롤 위쪽 여백은 `glassTopContentInset(insets.top, barHeight, 지금 값)`이다. `barHeight`는 `onBarHeight` 값이다. 지금 값은 탐색 0(목록에 위쪽 여백 없음), 바구니 4(빈·채움 모두), 내 정보 4다.
- [ ] **Step 2: 아래쪽을 맞춘다** (유리일 때만)
  - 스크롤 아래쪽 여백은 `glassBottomClearance(지금 값, insets.bottom)`이다. 지금 값: 탐색 `40 + TAB_BAR_CLEARANCE`, 내 정보 `TAB_BAR_CLEARANCE + 16`, 빈 바구니 `TAB_BAR_TOTAL + 40`, 채운 바구니 `SCROLL_BOTTOM_PADDING`.
  - 각 화면에 `GlassBottomFade`를 둔다. 높이는 `insets.bottom + TAB_BAR_TOTAL + 24`이고, 바구니는 Dock이 있으므로 Dock 높이만큼 더한다.
  - 바구니 `Dock`은 아래쪽 패딩에 `insets.bottom`을 더한다. 그라데이션은 `GlassBottomFade`와 같은 단계(`locations [0, 0.4, 0.75, 1]`)로 바꾼다. 주 버튼은 유리일 때만 `shadowColor #DA4339, opacity 0.28, radius 10, offset 0/8`을 준다. 비활성일 때는 주지 않는다.
- [ ] **Step 3: 확인 명령**
- [ ] **Step 4: 실기기에서 확인한다** (Review Focus 5)
  - 세 화면에서 처음 위치가 지금과 같다.
  - 끝까지 스크롤하면 마지막 항목이 탭 바(바구니는 Dock) 위에서 끝난다.
  - 바구니 일정 만들기 버튼이 탭 바와 겹치지 않는다.
  - 탐색과 바구니 검색창, 추가 버튼을 누를 수 있다.
  - 큰 글씨에서도 같다.
- [ ] **Step 5: 커밋** — `feat(app): 탐색·바구니·내 정보 앱 바를 띄우고 아래쪽을 유리 탭 바에 맞춤`

### Task 6: 상세

**Files:**
- Modify: `app/screens/ContentDetailScreen.tsx`

**Interfaces:**
- Consumes: `GlassPressable` (Task 1). 원형 버튼은 Task 2에서 이미 바뀌었다.

- [ ] **Step 1: `TopBarBackground`를 바꾼다** (유리일 때만)
  - 바탕을 `rgba(255,255,255,0.9)`로 하고 아래 테두리를 없앤다. 투명도 애니메이션은 그대로 둔다(유리가 아니다).
- [ ] **Step 2: 하단 Dock 버튼을 바꾼다** (유리일 때만)
  - 담김 상태의 `BasketButton`(흰 버튼)은 `GlassPressable`(반지름 26, 틴트 `rgba(255,255,255,0.58)`)로 바꾸고, `flex: 1`은 바깥 스타일에 둔다.
  - 담기 전 상태(코랄)는 단색에 Task 5와 같은 코랄 그림자를 준다. 상태가 바뀌면 부품을 바꿔 끼운다.
  - 대체일 때 `activeOpacity`는 지금 값 0.85다.
- [ ] **Step 3: 확인 명령**
- [ ] **Step 4: 실기기에서 확인한다**
  - 밝은 사진과 어두운 사진, 사진이 없는 콘텐츠에서 뒤로·찜·공유 버튼이 읽힌다.
  - 스크롤했을 때 띠 뒤로 본문 글자가 비쳐 제목을 읽기 어려우면, 바탕을 `COLORS.white`로 되돌린다(설계 5.5).
  - 담기 ↔ 담김 전환이 자연스럽다.
- [ ] **Step 5: 커밋** — `feat(app): 상세 화면 상단 띠와 하단 버튼을 Liquid Glass에 맞춤`

### 변경 (2026-12-20): 시스템 탭 바

설계 문서 4장 끝의 변경을 따른다. Task 3의 유리 캡슐 탭 바를 되돌리고 iOS 26 이상에서 시스템 탭 바를 쓴다.

- `MainTabNavigator`: `LIQUID_GLASS`일 때 `createNativeBottomTabNavigator`(`@react-navigation/bottom-tabs/unstable`). 탭 화면마다 `SafeAreaProvider`로 감싼다. `overrideScrollViewContentInsetAdjustmentBehavior: false`. 아이콘은 SF Symbol(`house`, `magnifyingglass`, `basket`, `person`, 고른 탭은 `.fill`), 고른 탭 색과 배지 바탕은 `COLORS.coral500`. 대체 경로는 main과 같다.
- `TabBar`: main으로 되돌린다(유리 분기 삭제).
- `utils/glassLayout.ts`: `glassTabBarBottom` 삭제. `floatingDockBottom`은 `tabBarTotal`을 받지 않고, 키보드가 없으면 `insetBottom`(탭 바 포함)을 돌려준다.
- 홈·탐색·바구니·내 정보의 유리 분기에서 `TAB_BAR_TOTAL`(`TAB_BAR_CLEARANCE` 포함)을 뺀다. 아래 그라데이션 높이는 `insets.bottom + 24`.
- 확인: 실기기 E2E로 네 탭 화면 위·아래 끝, 홈 키보드, 바구니 채운 상태 버튼과 배지.

### Task 7: 일정 결과

**Files:**
- Modify: `app/screens/ItineraryResultScreen.tsx`, `app/components/molecules/ItineraryBottomBar.tsx`

**Interfaces:**
- Consumes: `GlassPressable`, `LIQUID_GLASS` (Task 1), `floatingDockScrollBottom` (Task 3)
- Produces: `ItineraryBottomBar` 새 선택 prop `onHeightChange?: (height: number) => void`

- [ ] **Step 1: 아래쪽 안전 영역을 바꾼다** (유리일 때만)
  - 세 `ScreenContainer`(본 화면, 로딩, 오류) 모두 `edges`를 `['left','right']`로 한다.
- [ ] **Step 2: `ItineraryBottomBar`(`tone="white"`)를 바꾼다** (유리일 때만)
  - 흰 바탕과 18px `FadeStrip` 대신 바 전체에 `GlassBottomFade`와 같은 단계의 그라데이션을 깐다.
  - `onLayout`으로 높이를 알린다. `tone="gray"`는 바꾸지 않는다.
- [ ] **Step 3: 저장·다시 만들기 버튼을 바꾼다** (유리일 때만)
  - `RegenerateButton`은 `GlassPressable`(틴트 0.58)로 바꾸고, `min-width: 132px; max-width: 50%; min-height: 52px`는 바깥 스타일에 둔다. 대체 `activeOpacity`는 0.8이다.
  - `SaveButton`은 코랄 단색에 Task 5의 그림자를 주고, `$disabled`이면 그림자를 주지 않는다.
- [ ] **Step 4: 시트 스크롤 아래쪽 여백을 바꾼다** (유리일 때만)
  - `floatingDockScrollBottom(barHeight, 0, 32)`이다. 바의 높이에는 `insets.bottom`이 이미 들어 있다.
  - 대체일 때는 `SCROLL_BOTTOM_PADDING`을 그대로 쓴다.
- [ ] **Step 5: 확인 명령**
- [ ] **Step 6: 실기기에서 확인한다** (Review Focus 5)
  - 지도 있음과 지도 없음, 공유 중, 로딩, 오류 화면을 본다.
  - 마지막 항목(`+ 이 날에 장소 더하기` 또는 AI 메모)이 바 위에서 끝나는지 큰 글씨까지 포함해 확인한다.
- [ ] **Step 7: 커밋** — `feat(app): 일정 결과 하단 바를 걷고 버튼에 Liquid Glass 적용`

### Task 8: 지도 홈

**Files:**
- Modify: `app/screens/MapHomeScreen.tsx`(`DistrictPill`, `TripPill`, `MapControlButton`, `PanelToggle`), `app/components/molecules/MapAskDock.tsx`

**Interfaces:**
- Consumes: `GlassPressable`, `GlassSurface` (Task 1)

- [ ] **Step 1: 지도 위 알약과 컨트롤, 패널 토글을 바꾼다** (유리일 때만)
  - `GlassPressable`(`regular`)로 바꾸고, 반지름과 크기는 지금 값을 쓴다.
  - 유리일 때 컨트롤 아이콘은 `ink700`이다(지금 `#777777`).
  - `PanelToggle`의 `align-self`·`margin`은 바깥 스타일에 둔다.
- [ ] **Step 2: `MapAskDock`을 바꾼다** (유리일 때만)
  - 칩은 `GlassPressable`(반지름 30)로, 글자는 `ink700`이다(지금 `ink500`).
  - `Composer`는 `GlassSurface`(반지름 30, 틴트 0.5)다.
  - `Dock`은 이미 투명이라 그대로 둔다.
- [ ] **Step 3: 확인 명령**
- [ ] **Step 4: 실기기에서 확인한다**
  - 지도를 움직이며 밝은 지역(녹지, 물)과 라벨이 많은 지역에서 알약, 컨트롤, 칩 글자가 읽힌다.
  - 질문 입력과 키보드는 지금과 같다.
- [ ] **Step 5: 커밋** — `feat(app): 지도 홈 알약·컨트롤·질문 Dock에 Liquid Glass 적용`

### Task 9: 전체 확인

**Files:** 없음 (확인만 한다. 고칠 것이 나오면 해당 Task의 파일을 고치고 따로 커밋한다)

- [ ] **Step 1: 확인 명령 전체를 돌린다** — `bunx tsc --noEmit && bun run lint && bun run test:run` → 모두 통과
- [ ] **Step 2: iPhone Release 빌드로 설계 6장 체크리스트를 확인한다**
  - 서명 값은 Task 2 Step 5와 같은 방식으로 임시로 넣고, 빌드 뒤 `git diff app/app.json`이 비어 있는지 확인한다.
  - 7개 화면을 본다.
  - 기기 다크 모드, 투명도 줄이기(실행 중 켜고 끄기), 동작 줄이기, 큰 글씨, VoiceOver를 확인한다.
- [ ] **Step 3: 대체 모양을 확인한다** (Review Focus 3)
  - Galaxy Release 빌드를 설치해 Task 1 Step 1과 같은 화면, 같은 스크롤 위치에서 캡처하고 기준 캡처와 비교한다. 다른 곳이 없어야 한다.
  - iOS 26 미만은 iOS 18 시뮬레이터 런타임이 있으면 거기서, 없으면 `EXPO_PUBLIC_FORCE_FLAT_GLASS=1` 개발 빌드로 같은 화면을 확인한다.
- [ ] **Step 4: 결과를 정리한다**
  - 확인한 항목과 캡처 위치, 발견해서 고친 것을 사용자에게 보고한다. push와 PR은 사용자 지시가 있을 때만 한다.
