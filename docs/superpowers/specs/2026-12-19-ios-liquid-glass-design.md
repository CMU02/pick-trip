# iOS Liquid Glass 적용 설계 (#273)

- 이슈: #273 [Feature] iOS 내비게이션·조작 요소 전체에 Liquid Glass 적용
- 스택: app (Expo SDK 58, React Native 0.88, styled-components, react-navigation 7)
- 기준 시안: 디자인 모음 아티팩트의 iOS 26+ 보기 (https://claude.ai/artifact/1h9qjc9k1TubkmT3DH7Eg6, `ios/glass.css`)

## 1. 의도와 이유

iOS 27 실기기에서 보면 PickTrip의 탭 바와 상단 버튼은 불투명한 흰색이라, 시스템 앱들의 Liquid Glass와 어긋나 보인다. 탭 바, 원형 버튼, 검색창을 모두 RN으로 직접 그렸기 때문에, iOS가 시스템 컴포넌트에 넣어 주는 유리 효과를 받지 못한다. 앱 디자인은 이미 "유리 알약"(`HOME_THEME.glassFill`, `glassLine`)을 의도하고 있다. 그래서 iOS 26 이상에서는 진짜 유리로 바꿔 시안과 시스템에 맞춘다.

화면마다 질감이 달라지지 않도록, 시안에 있는 모든 화면의 조작 층을 한 번에 바꾼다(사용자 결정: 범위 B). 홈 하단 Dock이 불투명한 흰 판이라 스크롤할 때 본문이 갑자기 잘려 보이는 문제도 같이 고친다.

## 2. 목표 · 비목표 · 안티 목표

**목표**
- iOS 26 이상(Liquid Glass를 실제로 쓸 수 있는 기기)에서 내비게이션·조작 층에 유리를 쓴다. 대상은 탭 바, 앱 바의 원형 버튼과 검색창, 하단 입력창·칩·보조 버튼, 지도 위 알약과 컨트롤이다.
- 하단 고정 영역의 흰 판을 걷어서, 본문이 버튼과 탭 바 뒤로 화면 맨 아래까지 비치게 한다.
- 탭 화면(홈·탐색·바구니·내 정보)은 본문이 앱 바 아래까지 올라가게 한다.
- 첫 항목과 마지막 항목은 어떤 화면에서도 가려지지 않는다.

**비목표**
- Android와 iOS 26 미만은 지금 모양과 배치를 그대로 둔다. 흐림으로 흉내 내지 않는다.
- Android와 iOS 26 미만의 탭 바는 시스템 탭 바로 바꾸지 않는다. 지금의 캡슐 탭 바를 유지한다. (iOS 26 이상은 2026-12-20에 시스템 탭 바로 바꿨다. 4장 끝 참고)
- 다크 모드는 다루지 않는다(`userInterfaceStyle: light`).
- 읽어야 하는 내용은 유리로 바꾸지 않는다.
  - 본문 카드, 목록, 지도 요약 카드(`MapSummaryCard`)
  - 상세 정보 시트(`ContentDetailScreen`의 `Sheet`), 일정 시트(`ItineraryResultScreen`의 `Sheet`)
  - 모달과 바텀 시트: `ConfirmModal`, `ItineraryTitleModal`, `TripDatePickerModal`, `TimeSelectModal`, 일정 타임라인 메뉴 (9장 1번 참고)
- 본문 안에 있는 요소는 바꾸지 않는다.
  - 사진 위 태그(`HomeContent`의 `GlassTag`, `SlideTag`)
  - 축제 카드 사진 위 담기 버튼(`AddToBasketButton` `onPhoto`)
  - 빈 바구니 안내 버튼
  - 담이 카드 안 버튼(`damiButtons`)
- 시안에 없는 스택 화면은 바꾸지 않는다: 저장한 일정, 저장한 여행 목록, 찜 목록, 장소 추가, 공유 일정, 로그인, 약관·개인정보.
- 홈 채팅 모드의 뒤로 가기(`ChatBack`)는 지금처럼 투명 버튼으로 둔다.

**안티 목표** (이렇게 되면 동작하더라도 실패다)
- 유리 위 글자나 아이콘이 배경(사진, 지도, 본문)에 묻혀 읽히지 않는다.
- 버튼을 누르는 순간 유리가 사라졌다 나타나며 깜빡인다.
- Android나 iOS 26 미만에서 레이아웃이 1px이라도 바뀌거나, 누름 반응이 달라진다.
- 스크롤 끝의 마지막 항목이나 첫 항목이 Dock, 탭 바, 앱 바에 가려진다.
- 키보드가 열렸을 때 입력창이 키보드에 가려진다.
- 스토어에 있는 옛 바이너리가 이 JS를 OTA로 받고 크래시한다.

## 3. 제약

- **라이브러리**: `expo-glass-effect` `~58.0.6`(SDK 58 번들 버전)을 `bun expo install expo-glass-effect`로 설치한다. 네이티브 모듈이라 설치한 뒤 prebuild와 네이티브 재빌드가 필요하다.
- **빌드 환경**: `isLiquidGlassAvailable()`은 Xcode 26 이상 SDK로 컴파일하고, Info.plist에 `UIDesignRequiresCompatibility`가 참으로 들어 있지 않아야 참이 된다. 구현을 시작할 때 prebuild 결과의 Info.plist와 로컬·EAS의 Xcode 버전을 확인한다.
- **사용 가능 판단**: `Platform.OS === 'ios'`이고, 네이티브 모듈이 있고, `isLiquidGlassAvailable()`와 `isGlassEffectAPIAvailable()`가 둘 다 참일 때만 유리를 쓴다. `isGlassEffectAPIAvailable()`은 일부 iOS 26 베타에 API가 없어 크래시가 나는 경우를 막는다. 이 값은 실행 중에 바뀌지 않으므로 한 번만 계산한다.
- **OTA와 네이티브 모듈**: 앱은 `expo-updates`(`runtimeVersion.policy: "appVersion"`, 지금 `1.0.3`)로 OTA를 받는다. `expo-glass-effect`가 없는 바이너리에 이 JS가 OTA로 들어가도 크래시하지 않아야 한다.
  - 그래서 `expo-glass-effect`는 어떤 파일에서도 값으로 정적 import하지 않는다(`import type`만 허용).
  - `expo`가 다시 내보내는 `requireOptionalNativeModule`로 네이티브 모듈이 있는지 먼저 확인한다. 있을 때만 `try/catch` 안에서 `require('expo-glass-effect')`를 부른다.
  - 확인에 쓸 네이티브 모듈 이름은 설치한 뒤 패키지 소스에서 직접 확인한다. 이름이 틀리면 새 바이너리에서도 유리가 영영 꺼지므로, 실기기에서 유리가 켜지는 것까지 확인한다.
  - 앱 버전을 올리는 일은 이 설계 밖이다(10장).
- **투명도**: Apple은 `GlassView`나 그 부모의 `opacity`를 1보다 낮게 두지 말라고 권한다. 값이 낮으면 유리가 그려지지 않는다.
  - 지금 버튼들은 `TouchableOpacity`라 누르는 동안 부모 투명도가 내려간다. 유리를 쓸 때는 투명도를 바꾸지 않는 누름 처리로 바꾼다(5.3).
  - 유리를 품은 뷰는 투명도 애니메이션의 대상이 되면 안 된다.
- **`isInteractive`**: 마운트한 뒤에 값을 바꿔도 반영되는지 공식 문서에서 확인되지 않는다. 그래서 요소마다 값을 고정하고, 실행 중에 바꾸지 않는다.
- **색 모드**: `GlassView`의 `colorScheme`은 기본이 `'auto'`라, 기기가 다크 모드면 어두운 유리가 될 수 있다. 앱은 라이트 고정이므로 항상 `colorScheme="light"`를 준다.
- **흐림 라이브러리 없음**: 앱에는 `expo-blur`가 없고 `expo-linear-gradient`만 있다. 화면 위쪽과 아래쪽의 "옅게 흐려지는" 영역은 그라데이션만으로 만든다.
- **테스트 도구**: vitest는 node 환경(`environment: 'node'`, `__DEV__: true` 고정)에서만 돈다. `utils/**`에는 커버리지 임계값이 걸려 있다. RN 컴포넌트 렌더링 테스트는 없다. 그래서 판단·계산 로직은 RN을 import하지 않는 순수 함수로 빼서 테스트하고, 화면은 실기기에서 확인한다.

## 4. 만드는 방법 (검토한 안)

| 안 | 내용 | 장점 | 단점 |
|---|---|---|---|
| **1. `GlassView`로 공통 유리 부품 (선택)** | `expo-glass-effect`로 `GlassSurface`를 만들고, 기존 부품의 바탕을 이것으로 바꾼다. 유리를 쓸 수 없으면 지금 스타일을 그린다 | 캡슐 탭 바와 시안을 그대로 살린다. 대체 모양이 자연스럽다. Expo 공식 모듈이다 | 시스템 탭 바의 스크롤 축소 같은 OS 동작은 없다 |
| 2. 탭 바만 시스템 탭 바 (`react-native-bottom-tabs`) | 탭 바는 `UITabBar`, 나머지는 1번 방식 | 스크롤 축소 같은 OS 동작을 얻는다 | 탭 바 모양이 시안과 달라지고, Android 탭 바도 바뀐다. 외부 네이티브 라이브러리가 늘고, 바구니 배지를 다시 맞춰야 한다 |
| 3. `expo-blur`로 흉내 | 흐림과 반투명으로 비슷하게 만든다 | iOS 26 미만에서도 보인다 | 굴절, 하이라이트, 누름 반응이 없다. 시스템과 맞춘다는 목적에 맞지 않는다 |

1번은 추천안이다. 사용자가 세 안을 본 뒤 설계 문서 작성을 요청해서 1번으로 진행한다.

**변경 (2026-12-20): iOS 26 이상의 탭 바만 시스템 탭 바로 바꾼다.**
- 계기: 실기기에서 유리 캡슐 탭 바를 본 사용자가 "다른 앱처럼 물방울이 움직이는 애니메이션이 없다"고 했다. 누르면 커지고, 끌면 손가락을 따라오고, 탭 사이로 늘어나듯 미끄러지는 물방울은 시스템 탭 바만 그린다. 시스템 탭 바 시험판을 기기에서 본 뒤 사용자가 이 방식으로 정했다.
- 방법: 2번 안의 외부 라이브러리 대신, 이미 쓰는 `@react-navigation/bottom-tabs`의 `createNativeBottomTabNavigator`(`/unstable`, 내부는 `react-native-screens`의 `Tabs`)를 쓴다. 새 네이티브 코드가 없어서 앱을 다시 빌드하지 않아도 되고, 유리 모듈이 없는 옛 앱은 지금처럼 캡슐 탭 바를 쓴다.
- 범위: `LIQUID_GLASS`일 때만 쓴다. Android와 iOS 26 미만은 지금 캡슐 탭 바(`TabBar`) 그대로다. 앱 바, 버튼, Dock 같은 나머지 유리는 1번 방식 그대로다.
- 대가: 탭 아이콘은 SF Symbol(고른 탭은 채운 모양)이고, 안 고른 탭의 글자색은 시스템 값이다. 고른 탭 색과 바구니 배지는 코랄로 맞춘다. `unstable` API라서 React Navigation을 올릴 때 다시 맞춰야 할 수 있다. 바구니 탭을 VoiceOver가 "바구니, N곳 담김" 대신 시스템 배지 읽기로 읽는다(React Navigation이 탭 접근성 레이블을 넘겨주지 않는다). 시스템 탭 바는 네 탭 화면을 앱 시작 때 함께 그린다(`lazy` 기본값 `false`, `true`는 라이브러리가 깜빡임을 경고한다). 탭 바 축소(`tabBarMinimizeBehavior`)는 `'none'`으로 끈다.

## 5. 설계

### 5.1 유리 사용 판단

두 파일로 나눈다. RN을 import하는 코드가 vitest와 커버리지 임계값에 섞이지 않게 하기 위해서다.

- **`utils/resolveLiquidGlass.ts`** (순수 함수, RN import 없음)
  - `resolveLiquidGlass({ os, hasNativeModule, isLiquidGlassAvailable, isGlassEffectAPIAvailable, isDev, forceFlat }): boolean`
  - `os`가 `'ios'`가 아니거나 네이티브 모듈이 없으면 `false`다. 두 확인 함수 중 하나라도 거짓이거나 예외를 던지면 `false`다.
  - `isDev && forceFlat`이면 `false`다. 개발 중에 대체 모양을 확인하는 강제 끄기다. `isDev`가 거짓이면 `forceFlat`은 무시한다.
- **`services/liquidGlass.ts`** (런타임 로더)
  - 3장의 OTA 규칙대로 모듈을 확인하고 불러온다. 결과를 `resolveLiquidGlass`에 넘겨 `LIQUID_GLASS: boolean`을 내보낸다.
  - 불러온 `GlassView`(없으면 `null`)도 내보낸다.
  - `forceFlat`의 값은 구현자가 정한다(예: `EXPO_PUBLIC_FORCE_FLAT_GLASS`).

### 5.2 공통 유리 부품 — `components/atoms/GlassSurface.tsx`

- 유리 바탕 하나를 그리는 부품이다. 자식은 유리 위에 놓인다.
- props(이름은 구현자 재량, 의미는 고정)
  - `radius`: 모서리 반지름. 숫자 하나 또는 모서리별 값.
  - `glassStyle`: `'regular'`(기본) 또는 `'clear'`.
  - `tint`: 선택. 유리에 섞을 색.
  - `interactive`: 고정값. 3장의 `isInteractive` 제약을 따른다.
  - `fallback`: 유리를 쓸 수 없을 때 그릴 기존 스타일(바탕색, 테두리, 그림자, `elevation`). 지금 각 부품의 값을 그대로 넘긴다.
- `LIQUID_GLASS`가 참이면 `GlassView`(`colorScheme="light"`)를, 거짓이면 `fallback`을 적용한 `View`를 그린다.
- **바깥 배치와 표면 스타일을 나눈다.** `flex`, `margin`, `min-width`·`max-width`, `align-self` 같은 바깥 배치는 바깥 래퍼에 둔다. 바탕, 테두리, 그림자 같은 표면 스타일만 `GlassSurface`가 맡는다. 대체 모양에서 지금과 같은 뷰 트리와 같은 스타일이 나와야 한다.
- **그림자와 모서리 클리핑을 나눈다.** iOS에서는 같은 뷰에 `overflow: hidden`과 그림자를 함께 두면 그림자가 잘린다. 그래서 그림자는 바깥 뷰에, 모서리 반지름과 클리핑은 안쪽 `GlassView`에 둔다(`ItineraryResultScreen`의 `Sheet`/`SheetClip`과 같은 방식).
- 유리일 때는 진한 회색 테두리(`roundButtonBorder` `#666`)를 쓰지 않는다. 시스템 유리가 가장자리 하이라이트를 직접 그리기 때문에, 흰 테두리를 더할지는 실기기에서 이중 테두리가 생기지 않는지 보고 정한다.
- 인접한 유리 버튼 묶음을 `GlassContainer`로 감쌀지는 구현자 재량이다.

### 5.3 누름 반응

- 유리를 쓰는 버튼은 `Pressable`로 바꾼다. 유리일 때는 투명도를 바꾸지 않는다. 누름은 `GlassView`의 `interactive`로 표현한다.
- `Pressable`과 `GlassView(isInteractive)`를 어떤 순서로 겹칠지는 정해져 있지 않다. 구현을 시작할 때 실기기에서 두 순서를 모두 확인하고 다음 둘을 만족하는 쪽을 고른다.
  - `onPress`가 빠짐없이 불린다.
  - 유리의 누름 효과가 보인다.
  - 고른 구조는 `GlassSurface`나 공통 버튼 부품에 한 번만 구현한다.
- 대체 모양일 때는 **버튼마다 지금 `activeOpacity` 값**(0.7, 0.8, 0.85, 0.9 등)을 그대로 유지한다.
- 접근성 속성(`accessibilityRole`, `accessibilityLabel`, `accessibilityState`, `hitSlop`)은 그대로 옮긴다.

### 5.4 부품별 적용

유리일 때 유리 위의 글자와 아이콘은 최소 `COLORS.ink700`(`#333333`)을 쓴다. 지금 `ink500`(`#999999`)이나 `#777777`을 쓰는 곳(비활성 탭, 지도 질문 칩 글자, 지도 컨트롤 아이콘)도 유리일 때는 올린다. 활성 탭의 코랄은 그대로 둔다.

| 부품 | 유리일 때 | 대체 모양 |
|---|---|---|
| `RoundIconButton` | `GlassSurface`(`regular`, 원형, `interactive`). 아이콘은 검정 그대로 | 지금 그대로 |
| `CircleIconButton` `photo` | 위와 같다 | 지금 그대로 |
| `CircleIconButton` `solid` (상세 하단 길찾기) | `GlassSurface`, 시안의 `--lg-fill-strong`처럼 더 진한 흰 틴트 | 지금 그대로 |
| `CircleIconButton` `active` (찜 켜짐) | 유리를 쓰지 않고 브랜드색 단색. 켜짐 ↔ 꺼짐을 바꿀 때 유리 부품과 단색 부품을 바꿔 끼운다(`interactive`를 토글하지 않는다) | 지금 그대로 |
| `HeaderSearch` | 닫힘과 열림 모두 같은 `GlassSurface` 하나(`interactive` 고정 `false`). 열림일 때 흰 틴트를 더 진하게(시안 0.76). 폭 애니메이션은 유지하고, 유리를 품은 뷰의 투명도는 애니메이션하지 않는다. 폭 애니메이션 중 모서리가 깨지거나 깜빡이면, 유리를 폭이 애니메이션되는 뷰의 절대 채움 자식으로 두는 구조를 먼저 시도한다 | 지금 그대로(테두리 1px 유지. 안쪽 아이콘 버튼 크기가 그 1px에 맞춰져 있다) |
| `SharingIndicator` (일정 공유 중) | `RoundIconButton`과 같은 유리 | 지금 그대로 |
| `TabBar` `Bar` | 쓰지 않는다. 시스템 탭 바(`createNativeBottomTabNavigator`)가 대신한다(4장 끝의 변경 참고) | 지금 그대로 |
| 홈 Dock 칩, 지도 질문 Dock 칩 | `GlassSurface`(`regular`, `interactive`). 눌린 칩은 브랜드색 단색(부품 교체). `disabled` 상태는 `interactive`를 바꾸지 않고 누름만 막는다 | 지금 그대로 |
| 홈 Dock·지도 질문 Dock 입력창(`Composer`) | `GlassSurface`(`regular`, 흰 틴트를 조금 더해 글자 대비 확보). 보낼 글이 없을 때의 보내기 버튼 바탕(`bgSoft`)은 유리 위에서 반투명(예: `rgba(0,0,0,0.06)`)으로 바꾼다 | 지금 그대로 |
| 지도 `DistrictPill`, `TripPill`, `MapControlButton`, `PanelToggle` | `GlassSurface`(`regular`) | 지금 그대로 |
| 하단 고정 영역의 주 버튼 (상세 담기, 바구니 일정 만들기, 일정 저장) | 유리를 쓰지 않는다. 브랜드색 단색을 유지하고, 유리일 때만 코랄 그림자를 더 진하게 준다(시안 `0 8px 20px rgba(218,67,57,0.28)`). 비활성(회색)일 때는 그림자를 더하지 않는다 | 지금 그대로 |
| 하단 고정 영역의 보조 버튼 (상세 담김 상태 버튼, 일정 다시 만들기) | `GlassSurface`, 진한 흰 틴트. 지금의 `min-width`·`max-width`·`min-height`·`flex` 배치는 바깥 래퍼에 그대로 둔다 | 지금 그대로 |

### 5.5 화면별 배치 (유리일 때만 바뀐다)

대체 모양에서는 아래 어느 것도 바뀌지 않는다. `constants/layout.ts`의 기존 상수(`TAB_BAR_TOTAL`, `TAB_BAR_CLEARANCE` 등)는 대체 모양과 탭 밖 화면(`SavedTripsScreen`, `FavoritesScreen` 등)이 쓰므로 값을 바꾸지 않는다. 유리일 때 쓰는 여백은 별도의 순수 함수(예: `utils/glassLayout.ts`)로 계산한다.

**공통: 앱 바 띄우기 (홈·탐색·바구니·내 정보)**
- 앱 바(홈의 `AppBar`, 나머지의 `ScreenHeader`)를 레이아웃 흐름에서 빼서 본문 위에 띄우고, 흰 바탕은 걷는다.
- 앱 바는 JSX에서 **본문보다 앞**에 그대로 두고 `zIndex`로 위에 올린다. 그래야 VoiceOver가 제목과 버튼을 본문보다 먼저 읽는다. `zIndex`는 토스트(`useToast`의 50)보다 낮게 둔다.
- 앱 바의 빈 영역은 `pointerEvents="box-none"`으로 두어, 그 아래 본문을 스크롤할 수 있게 한다.
- 화면 맨 위에 흰 그라데이션(위쪽 0.96 → 아래 0)을 깐다. 높이는 `insets.top + APP_BAR_HEIGHT`에 조금 더한 정도다. 그래서 상태 바와 제목이 본문 위에서도 읽힌다. 이 그라데이션도 터치를 막지 않는다.
- 스크롤 본문의 위쪽 여백은 `insets.top + APP_BAR_HEIGHT + 지금 위쪽 여백`이다. 처음 상태에서 본문은 지금과 같은 위치에서 시작한다.
- `SafeAreaView edges={['top']}`를 쓰는 화면(탐색, 바구니, 내 정보)은 유리일 때 위쪽 안전 영역을 직접 계산한다.

**공통: 아래쪽 (네 탭 화면 모두)**
- 시안처럼 아래쪽 그라데이션이 탭 바와 홈 인디케이터 영역을 지나 화면 맨 아래까지 이어진다. 유리 탭 바 뒤로도 본문이 비쳐야 유리가 의미가 있다.
- 유리일 때 `MainTabNavigator`는 시스템 탭 바 내비게이터를 쓰고, 탭 화면은 화면 맨 아래까지 그려진다. 시스템 탭 바가 그 위에 뜬다.
- 탭 화면마다 `SafeAreaProvider`를 새로 두면 그 안의 `insets.bottom`은 홈 인디케이터와 탭 바를 합한 값이 된다(iPhone 16 Pro, iOS 27에서 83). 그래서 유리일 때 아래쪽 계산에는 `TAB_BAR_TOTAL`을 더하지 않고 이 `insets.bottom`만 쓴다.
- 스크롤 뷰 인셋 자동 조정(`overrideScrollViewContentInsetAdjustmentBehavior`)은 끄고, 지금처럼 각 화면이 여백을 직접 준다. 탭 바 축소(`tabBarMinimizeBehavior`)는 켜지 않는다. 축소하면 탭 바 높이가 바뀌어 홈 Dock과 바구니 버튼이 따라 움직여야 해서다.
- **아래쪽 그라데이션은 각 탭 화면 안에 둔다.** 그리는 순서는 본문 스크롤, 그라데이션, Dock 순이다. 탭 바는 지금처럼 모든 탭 화면 위에 있다. `MainTabNavigator`에 두면 화면별 Dock(홈, 바구니)을 덮거나 흰 화면 바탕에 가려지기 때문이다. 공통 부품 하나(예: `GlassBottomFade`)로 만들어 네 화면이 같이 쓴다. 단계는 시안 4번(0 → 0.3 → 0.8 → 0.92)을 따르고, 터치를 막지 않는다.
- 아래쪽 안전 영역이 화면 안으로 들어온 만큼(`insets.bottom`, 유리일 때는 탭 바 포함), 다음 값에 모두 `insets.bottom`을 더한다.
  - 탐색, 내 정보, 바구니(빈 상태와 채운 상태 모두) 스크롤의 아래쪽 여백
  - 바구니 `Dock`의 아래쪽 패딩
  - 홈 `HomeDock`의 아래쪽 위치

**홈 (`HomeContent`, `HomeDock`, `DamiChat`)**
- `HomeDock`을 흐름에서 빼서 본문 위에 띄우고, 흰 바탕과 18px 페이드를 걷는다. 홈에서는 공통 아래쪽 그라데이션이 Dock 윗변까지 올라와, 하나의 층으로 이어져 보인다.
- 본문 스크롤의 아래쪽 여백은 `HomeDock`의 실제 높이(측정값) + `insets.bottom`(탭 바 포함)이다. 마지막 항목은 Dock 위에서 끝난다.
- **채팅 모드(`DamiChat`)**
  - 로그 스크롤의 위쪽 여백에 `insets.top + APP_BAR_HEIGHT`를 더하고, 아래쪽 여백은 위와 같은 규칙을 따른다.
  - 위쪽에 뜨는 안내(`Notice`, 지금 `top: 8`)는 앱 바 아래로 내린다. 그래서 `DamiChat`은 위쪽 오프셋을 받는다.
- **키보드**
  - 지금은 `KeyboardAvoidingView`(`behavior="padding"`, `keyboardVerticalOffset={-TAB_BAR_TOTAL}`)가 흐름 안의 Dock을 밀어 올린다. 절대 배치된 자식은 부모 패딩을 무시하므로(`ItineraryBottomBar` 주석 참고), Dock을 띄우면 이 방식은 더는 통하지 않는다.
  - 유리일 때는 키보드 높이를 직접 받아 Dock의 아래쪽 위치를 올린다(예: `MapHomeScreen`의 `bottomAvoidsKeyboard`·키보드 표시 훅 패턴).
  - 채팅 로그의 아래쪽 여백도 키보드 높이만큼 늘려서, 키보드가 열려도 마지막 말풍선이 보이고 자동 스크롤이 지금처럼 동작하게 한다.
  - 앱 바의 `HeaderSearch`에 입력할 때도 Dock이 키보드를 따라 올라온다. 지금 앱은 화면 전체를 감싼 `KeyboardAvoidingView`라서 어느 입력창의 키보드든 Dock이 올라가고, 이 동작을 그대로 지킨다(구현 중 확인해 고친 문장). Dock은 키보드와 같은 시간·곡선으로 움직인다.
- 대체 모양에서는 지금의 `KeyboardAvoidingView` 구조를 그대로 둔다.

**탐색 (`ContentExploreScreen`)**: 공통 규칙만 적용한다.

**바구니 (`BasketRefineContent`)**
- 공통 규칙을 적용한다.
- 하단 `Dock`의 그라데이션(`locations={[0, 0.26]}`, 아래 74%가 불투명 흰색)은 공통 아래쪽 그라데이션과 같은 단계로 바꾼다. 그래야 탭 바 뒤로 본문이 비친다. 주 버튼은 5.4의 그림자 규칙을 따른다.

**내 정보 (`ProfileContent`)**: 공통 규칙만 적용한다.

**상세 (`ContentDetailScreen`)**
- 사진 위 원형 버튼(뒤로, 찜, 공유)은 5.4대로 유리다. 사진 위쪽 그늘(`HeroTopShade`)은 그대로 둔다.
- 스크롤하면 나타나는 `TopBarBackground`(흰 판 + 아래 테두리)는 **유리로 바꾸지 않는다.** 그 위에 유리 버튼이 올라가서, 띠까지 유리면 유리끼리 겹쳐 탁해 보이기 때문이다.
  - 아래 테두리만 없애고, 흰 판을 약간 투명하게(약 0.9) 둔다.
  - 지금의 투명도 애니메이션은 유리가 아니므로 그대로 쓴다.
  - 실기기에서 본문 글자가 제목 뒤로 비쳐 읽기 어려우면 불투명 흰색으로 되돌린다.
- 하단 `Dock`은 이미 그라데이션이다. 보조 버튼(담김 상태)과 길찾기 버튼은 5.4를 따른다.

**일정 결과 (`ItineraryResultScreen`, `ItineraryBottomBar`)**
- 지도 위와 흰 바탕 위의 원형 버튼, `SharingIndicator`는 유리다.
- `ScreenContainer`(`edges={['bottom','left','right']}`)는 유리일 때 아래쪽 안전 영역을 처리하지 않는다. 그래서 시트 스크롤이 화면 맨 아래까지 이어진다.
- `ItineraryBottomBar`(`tone="white"`)의 흰 판은 걷고, 홈과 같은 아래로 진해지는 그라데이션으로 바꾼다. 저장(주 버튼)과 다시 만들기(보조 버튼)는 5.4를 따른다. `tone="gray"`는 바꾸지 않는다.
- 시트 스크롤의 아래쪽 여백(`SCROLL_BOTTOM_PADDING`, 지금은 고정값)은 유리일 때 바의 실제 높이(측정값) + `insets.bottom`으로 잡는다. 큰 글씨 설정에서도 마지막 항목이 가려지지 않게 하기 위해서다.
- 일정 시트(`Sheet`)는 본문이라 흰색을 유지한다. 지도가 없는 경우, 로딩, 오류 화면의 버튼도 같은 규칙을 따른다.

**지도 홈 (`MapHomeScreen`, `MapAskDock`)**
- 위쪽 그라데이션(`TopFade`)과 앱 바 배치는 그대로 둔다.
- 버튼, 검색창, 알약, 지도 컨트롤, 패널 토글, 질문 Dock의 칩과 입력창은 5.4대로 유리다.
- `MapSummaryCard`는 본문이라 흰색을 유지한다.

### 5.6 접근성

- 유리 위 글자와 아이콘은 5.4의 최소 색(`ink700`)을 지킨다. 사진(상세)과 지도(지도 홈, 일정) 위 버튼은 밝은 사진과 어두운 사진에서 모두 확인한다.
- iOS의 "투명도 줄이기"를 켜면 시스템이 유리를 불투명하게 바꾼다. 앱 실행 중에 켜고 꺼도 글자가 읽히는지 확인한다. 시스템이 바꿔 주는 것 외에 앱이 따로 보정하지는 않는다.
- "동작 줄이기"를 켜도 화면이 깨지지 않는지 확인한다.
- VoiceOver 레이블, 역할, 상태는 바꾸지 않는다. `TouchableOpacity`를 `Pressable`로 바꿀 때 빠뜨리지 않는다. 앱 바가 본문보다 먼저 읽히는지 확인한다.

## 6. 테스트와 확인

- **단위 테스트(vitest)**
  - `resolveLiquidGlass`
    - iOS에서 모듈이 있고 두 함수가 참이면 참이다.
    - 모듈이 없으면 거짓이다.
    - 함수 하나라도 거짓이거나 예외면 거짓이다.
    - Android면 다른 값과 관계없이 거짓이다.
    - `isDev`가 참이고 `forceFlat`이 참이면 거짓이다.
    - `isDev`가 거짓이면 `forceFlat`을 무시한다.
  - 유리 배치 여백 계산 함수(`utils/glassLayout.ts` 등): Dock 높이, 탭 바, `insets.bottom`, 키보드 높이를 조합한 결과.
- **확인 명령**: `bunx tsc --noEmit`, `bun run lint`, `bun run test:run`.
- **OTA 방어 확인**
  - 네이티브 모듈 확인이 `null`을 돌려주는 상황을 강제로 만든다(개발 빌드에서 일시적으로).
  - 그 상태에서 앱이 크래시 없이 대체 모양으로 뜨는지 한 번 확인한다.
  - 번들에서 `expo-glass-effect`를 값으로 정적 import하는 곳이 없는지 검색으로 확인한다.
- **실기기 확인**(이슈 완료 조건)
  - **iPhone 16 Pro, iOS 27, Release 빌드**
    - 7개 화면의 유리, 홈 Dock과 탭 바 뒤로 본문이 화면 맨 아래까지 비치는지, 첫 항목과 마지막 항목
    - 버튼 누름 반응과 `onPress`
    - 홈 채팅 모드(로그 스크롤, 안내 위치, 키보드, Dock 높이 변화), `HeaderSearch` 폭 애니메이션과 검색 키보드
    - 상세 화면의 밝은 사진과 어두운 사진, 찜 켜기·끄기와 바구니 담기·빼기 전환
    - 일정 결과의 지도 없음, 공유 중, 로딩, 오류 분기
    - 기기를 다크 모드로 둔 상태, "투명도 줄이기", "동작 줄이기", 큰 글씨
  - **Galaxy S20+, Release 빌드**: 모든 화면이 지금과 같은지 확인한다.
  - **iOS 26 미만 대체 모양**: iOS 18 시뮬레이터 런타임이 있으면 거기서, 없으면 개발용 강제 끄기로 확인한다.

## 7. 작업 순서 (커밋 단위 제안)

1. `expo-glass-effect` 설치, 빌드 환경 확인, `resolveLiquidGlass`와 테스트, `services/liquidGlass.ts`, `GlassSurface`, `Pressable`과 유리 겹침 순서 확인
2. 원형 버튼, 검색창, `SharingIndicator`
3. 탭 바, `MainTabNavigator` 아래쪽 안전 영역, `GlassBottomFade`, 유리 배치 여백 함수와 테스트 (2026-12-20: 탭 바는 시스템 탭 바로 바꿈)
4. 홈: 앱 바 띄우기, Dock 띄우기, 키보드, 채팅 모드
5. 탐색·바구니·내 정보: 앱 바 띄우기, 아래쪽 여백, 바구니 Dock
6. 상세: 상단 띠, 하단 버튼
7. 일정 결과: 아래쪽 안전 영역, 하단 바
8. 지도 홈: 알약, 컨트롤, 질문 Dock

## 8. 구현자에게 맡기는 것

- `GlassSurface` props의 이름과 세부 API, 파일 안의 구조
- 흰 테두리·그림자·틴트의 정확한 값 (실기기에서 시안과 비교해 정한다)
- 탭 바와 질문 Dock에 `'clear'`를 쓸지 여부 (기본은 `'regular'`)
- `GlassContainer` 사용 여부
- 키보드 높이를 받는 구체적인 방법 (결과는 5.5를 만족해야 한다)
- 개발용 강제 끄기의 값을 넣는 방법

## 9. 리뷰에서 정한 것

구현자 시점 검토와 agy(neon) 교차 검토에서 나온 지적 중, 설계자가 정한 것이다. 사용자가 확인하며 고칠 수 있다.

1. **날짜·시간 선택 시트는 범위에서 뺀다.**
   - 시안의 "바구니 조건 시트: 두꺼운 유리"는 구현하지 않는다.
   - 이유: 날짜 3열 피커와 시간 그리드는 읽어야 하는 내용이다. `TimeSelectModal`은 페이드 모달(`animationType="fade"`)이라 부모 투명도 제약과 충돌한다. `TripDatePickerModal`은 위쪽 모서리만 둥글다. 다른 모달(`ConfirmModal` 등)은 흰색 그대로다.
   - 사용자가 설계 문서 승인으로 확정했다(2026-12-19).
2. **네이티브 모듈 방어**: OTA로 옛 바이너리에 들어가도 크래시하지 않게, 정적 import를 금지하고 확인한 뒤에 불러온다(3장, 5.1).
3. **아래쪽 그라데이션**: 시안대로 네 탭 화면 모두 화면 맨 아래까지 잇는다. 그라데이션 층은 각 탭 화면 안, Dock 아래에 둔다(5.5).
4. **상세 상단 띠**: 유리 버튼과 겹치지 않게, 유리가 아닌 반투명 흰 판으로 둔다(5.5).
5. **유리 위 글자 최소 색**: `ink700`(5.4).
6. **`isInteractive`와 `colorScheme`**: `isInteractive`는 고정하고, 상태가 바뀌면 부품을 바꿔 끼운다. `colorScheme`은 `light`로 고정한다(3장, 5.4).
7. **범위 밖 요소를 명시**: 본문 안 요소, 모달, 시안에 없는 스택 화면, `ChatBack`(2장).

## 10. 범위 밖이지만 같이 알아야 할 것

- 앱 버전은 `1.0.3`인데, Expo SDK 58 업그레이드(#269, 병합됨)로 네이티브 런타임이 이미 바뀌었다.
- `runtimeVersion.policy: "appVersion"`이라, 지금 main에서 OTA를 내보내면 SDK 54로 만든 1.0.3 스토어 바이너리가 새 번들을 받을 수 있다.
- 이 문제는 이번 설계 전부터 있던 것이다. 다음 스토어 빌드나 OTA 전에 앱 버전을 올리는 별도 작업으로 다룬다. CI는 OTA를 자동으로 내보내지 않는다.
