# iOS Liquid Glass 적용 설계 (#273)

- 이슈: #273 [Feature] iOS 내비게이션·조작 요소 전체에 Liquid Glass 적용
- 스택: app (Expo SDK 58, React Native 0.88, styled-components, react-navigation 7)
- 기준 시안: 디자인 모음 아티팩트의 iOS 26+ 보기 (https://claude.ai/artifact/1h9qjc9k1TubkmT3DH7Eg6, `ios/glass.css`)

## 1. 의도와 이유

iOS 27 실기기에서 보면 PickTrip의 탭 바와 상단 버튼은 불투명한 흰색이라 시스템 앱들의 Liquid Glass와 어긋나 보인다. 탭 바, 원형 버튼, 검색창을 모두 RN으로 직접 그렸기 때문에, iOS가 시스템 컴포넌트에 주는 유리 효과를 받지 못한다. 앱 디자인은 이미 "유리 알약"(`HOME_THEME.glassFill`, `glassLine`)을 의도하고 있으므로, iOS 26 이상에서는 진짜 유리로 바꿔 시안과 시스템에 맞춘다.

화면마다 질감이 달라지지 않도록 시안에 있는 모든 화면의 조작 층을 한 번에 바꾼다(사용자 결정: 범위 B). 홈 하단 Dock이 불투명한 흰 판이라 스크롤할 때 본문이 갑자기 잘려 보이는 문제도 같이 고친다.

## 2. 목표 · 비목표 · 안티 목표

**목표**
- iOS 26 이상(Liquid Glass를 실제로 쓸 수 있는 기기)에서 내비게이션·조작 층에 유리를 쓴다. 대상은 탭 바, 앱 바의 원형 버튼과 검색창, 하단 입력·칩·보조 버튼, 지도 위 알약·컨트롤, 날짜·시간 선택 시트다.
- 하단 고정 영역의 흰 판을 걷어서, 본문이 버튼 뒤로 비치게 한다.
- 탭 화면(홈·탐색·바구니·내 정보)은 본문이 앱 바 아래까지 올라가게 한다.
- 첫 항목과 마지막 항목은 어떤 화면에서도 가려지지 않는다.

**비목표**
- Android와 iOS 26 미만은 지금 모양과 배치를 그대로 둔다. 흐림으로 흉내 내지 않는다.
- iOS 시스템 탭 바(`UITabBar`)로 바꾸지 않는다. 지금의 캡슐 탭 바 디자인을 유지한다.
- 다크 모드는 다루지 않는다(`userInterfaceStyle: light`).
- 본문 카드, 목록, 지도 요약 카드(`MapSummaryCard`), 상세 정보 시트(`ContentDetailScreen`의 `Sheet`), 일정 시트(`ItineraryResultScreen`의 `Sheet`)는 유리로 바꾸지 않는다. 읽어야 하는 내용이기 때문이다.

**안티 목표** (이렇게 되면 동작하더라도 실패다)
- 유리 위 글자나 아이콘이 배경(사진, 지도, 본문)에 묻혀 읽히지 않는다.
- 버튼을 누르는 순간 유리가 사라졌다 나타나며 깜빡인다.
- Android나 iOS 26 미만에서 레이아웃이 바뀌거나 깨진다.
- 스크롤 끝의 마지막 항목이나 첫 항목이 Dock, 탭 바, 앱 바에 가려진다.

## 3. 제약

- **라이브러리**: `expo-glass-effect` `~58.0.6`(SDK 58 번들 버전)을 `bun expo install expo-glass-effect`로 설치한다. 네이티브 모듈이라 설치한 뒤 prebuild와 네이티브 재빌드가 필요하다.
- **사용 가능 판단**: `isLiquidGlassAvailable()`(시스템·컴파일러·Info.plist 확인)와 `isGlassEffectAPIAvailable()`(일부 iOS 26 베타에는 API가 없어 크래시가 난다)이 둘 다 참이고 `Platform.OS === 'ios'`일 때만 유리를 쓴다. 이 값은 앱 실행 중에 바뀌지 않으므로 모듈을 불러올 때 한 번만 계산한다.
- **투명도**: Apple은 `GlassView`나 그 부모의 `opacity`를 1보다 낮게 두지 말라고 권한다. 값이 낮으면 유리가 그려지지 않는다.
  - 지금 버튼들은 `TouchableOpacity`(`activeOpacity` 0.7)라 누르는 동안 부모 투명도가 내려간다. 유리를 쓸 때는 `Pressable`로 바꾸고, 누름 반응은 `GlassView`의 `isInteractive`에 맡긴다.
  - 유리를 서서히 나타내거나 숨겨야 하면 `opacity` 대신 `glassEffectStyle`을 `'none'`과 `'regular'` 사이에서 바꾼다(`GlassEffectStyleConfig`의 `animate`, `animationDuration`).
- **OTA와 네이티브 모듈**: 앱은 `expo-updates`(`runtimeVersion.policy: "appVersion"`, 지금 `1.0.3`)로 OTA를 받는다. `expo-glass-effect`가 없는 바이너리에 이 JS가 OTA로 들어가도 크래시하지 않아야 한다. 그래서 `expo-glass-effect`는 모듈 최상위에서 바로 import하지 않는다. 네이티브 모듈이 있는지 먼저 확인하고(예: `requireOptionalNativeModule`), 있을 때만 불러온다. 없으면 `LIQUID_GLASS`는 `false`이고, `GlassSurface`는 대체 모양만 그린다. 앱 버전을 올리는 일은 이 설계 밖이다(10장 참고).
- **흐림 라이브러리 없음**: 앱에는 `expo-blur`가 없고 `expo-linear-gradient`만 있다. 화면 위쪽과 아래쪽의 "옅게 흐려지는" 영역은 그라데이션만으로 만든다. 흐림이 필요한 곳은 `GlassView`를 쓴다.
- **테스트 도구**: vitest는 node 환경에서만 돈다. RN 컴포넌트 렌더링 테스트는 없다. 그래서 판단·계산 로직은 순수 함수로 빼서 테스트하고, 화면은 실기기에서 확인한다.

## 4. 만드는 방법 (검토한 안)

| 안 | 내용 | 장점 | 단점 |
|---|---|---|---|
| **1. `GlassView`로 공통 유리 부품 (선택)** | `expo-glass-effect`로 `GlassSurface`를 만들고, 기존 부품의 바탕을 이것으로 바꾼다. 유리를 쓸 수 없으면 지금 스타일을 그린다 | 캡슐 탭 바와 시안을 그대로 살린다. 대체 모양이 자연스럽다. Expo 공식 모듈이다 | 시스템 탭 바의 스크롤 축소 같은 OS 동작은 없다 |
| 2. 탭 바만 시스템 탭 바 (`react-native-bottom-tabs`) | 탭 바는 `UITabBar`, 나머지는 1번 방식 | 스크롤 축소 같은 OS 동작을 얻는다 | 탭 바 모양이 시안과 달라지고, Android 탭 바도 바뀐다. 외부 네이티브 라이브러리가 늘고, 바구니 배지를 다시 맞춰야 한다 |
| 3. `expo-blur`로 흉내 | 흐림과 반투명으로 비슷하게 만든다 | iOS 26 미만에서도 보인다 | 굴절, 하이라이트, 누름 반응이 없다. 시스템과 맞춘다는 목적에 맞지 않는다 |

1번은 추천안이다. 사용자가 세 안을 본 뒤 설계 문서 작성을 요청해서 1번으로 진행한다.

## 5. 설계

### 5.1 유리 사용 판단 — `utils/liquidGlass.ts`

- `export const LIQUID_GLASS: boolean`: 3장의 조건을 모듈을 불러올 때 한 번 계산한다.
- 판단 로직은 `resolveLiquidGlass({ os, hasNativeModule, isLiquidGlassAvailable, isGlassEffectAPIAvailable })` 같은 순수 함수로 빼서 테스트한다. 네이티브 모듈이 없거나 네이티브 함수가 예외를 던지면 `false`로 본다.
- `GlassView`도 같은 확인을 거친 뒤에만 불러온다. `LIQUID_GLASS`가 `false`인 환경에서는 `expo-glass-effect`의 네이티브 뷰를 한 번도 만들지 않는다.
- 개발 중에 대체 모양을 확인할 수 있도록, `__DEV__`에서만 쓰는 강제 끄기 방법을 하나 둔다. 형태는 구현자가 정한다(예: 환경 변수 `EXPO_PUBLIC_FORCE_FLAT_GLASS`). 이 방법은 릴리스 빌드에 영향을 주지 않아야 한다.

### 5.2 공통 유리 부품 — `components/atoms/GlassSurface.tsx`

- 유리 바탕 하나를 그리는 부품이다. 자식은 유리 위에 놓인다.
- props(이름은 구현자 재량, 의미는 고정)
  - `radius`: 모서리 반지름. `GlassView`의 `style.borderRadius`로 전달한다.
  - `glassStyle`: `'regular'`(기본) 또는 `'clear'`.
  - `tint`: 선택. 유리에 섞을 색.
  - `interactive`: 누를 수 있는 요소면 `true`(`isInteractive`).
  - `fallback`: 유리를 쓸 수 없을 때 그릴 기존 스타일(바탕색, 테두리, 그림자). 지금 각 부품의 값을 그대로 넘긴다.
- `LIQUID_GLASS`가 참이면 `GlassView`를, 거짓이면 `fallback`을 적용한 `View`를 그린다.
- 유리일 때는 진한 회색 테두리(`roundButtonBorder` `#666`)를 쓰지 않는다. 대신 시안처럼 옅은 흰 테두리(`rgba(255,255,255,0.78)` 정도)와 옅은 그림자를 둔다. 정확한 값은 실기기에서 보고 정한다.
- 인접한 유리 버튼 묶음(앱 바 오른쪽 버튼들)을 `GlassContainer`로 감쌀지는 구현자 재량이다. 감싸지 않아도 완료 조건은 충족된다.

### 5.3 누름 반응

- 유리를 쓰는 버튼은 `Pressable`로 바꾼다. 유리일 때는 투명도를 바꾸지 않고 `interactive`로 누름을 표현한다.
- 대체 모양일 때는 지금처럼 투명도 0.7의 누름 반응을 유지한다(`Pressable` 스타일 함수로 구현).
- 접근성 속성(`accessibilityRole`, `accessibilityLabel`, `accessibilityState`, `hitSlop`)은 그대로 옮긴다.

### 5.4 부품별 적용

| 부품 | 유리일 때 | 대체 모양 |
|---|---|---|
| `RoundIconButton` | `GlassSurface`(`regular`, 원형, `interactive`). 아이콘은 검정 그대로 | 지금 그대로 |
| `CircleIconButton` `photo` | 위와 같다 | 지금 그대로 |
| `CircleIconButton` `solid` (상세 하단 길찾기) | `GlassSurface`, 시안의 `--lg-fill-strong`처럼 더 진한 흰 틴트 | 지금 그대로 |
| `CircleIconButton` `active` (찜 켜짐) | 유리를 쓰지 않고 브랜드색 단색 그대로 | 지금 그대로 |
| `HeaderSearch` | 닫힘: 원형 버튼과 같은 유리. 열림: 같은 유리에 흰 틴트를 더 진하게 (시안 `.is-searching` 0.76). 폭 애니메이션은 유지하고, 투명도는 애니메이션하지 않는다 | 지금 그대로 |
| `SharingIndicator` (일정 공유 중) | `RoundIconButton`과 같은 유리 | 지금 그대로 |
| `TabBar` `Bar` | 캡슐 전체를 `GlassSurface`(`regular`, 반지름 34)로. 흰 테두리와 그림자는 옅게 줄인다. 활성 알약(`ActivePill`)은 지금처럼 자식으로 두고 그 투명도만 애니메이션한다(유리의 부모가 아니므로 허용). 배지 흰 테두리는 유지한다 | 지금 그대로 |
| 홈 Dock 칩, 지도 질문 Dock 칩 | `GlassSurface`(`regular`, `interactive`). 눌린 칩은 브랜드색 단색 | 지금 그대로 |
| 홈 Dock·지도 질문 Dock 입력창(`Composer`) | `GlassSurface`(`regular`, 흰 틴트를 조금 더해 글자 대비 확보) | 지금 그대로 |
| 지도 `DistrictPill`, `TripPill`, `MapControlButton`, `PanelToggle` | `GlassSurface`(`regular`) | 지금 그대로 |
| 주 버튼(바구니 담기, 일정 만들기 등 코랄 버튼) | 유리를 쓰지 않는다. 브랜드색 단색을 유지하고, 유리일 때만 코랄 그림자를 더 진하게 준다(시안 `0 8px 20px rgba(218,67,57,0.28)`) | 지금 그대로 |
| 보조 버튼(담김 상태의 바구니 버튼 등 흰 버튼) | `GlassSurface`, 진한 흰 틴트 | 지금 그대로 |
| `TripDatePickerModal`, `TimeSelectModal` 시트 | 두꺼운 유리: `GlassSurface`(`regular`)에 흰 틴트를 진하게 줘서 날짜·시간 글자가 흰 시트에서와 같은 대비로 읽히게 한다 | 지금 그대로 |

### 5.5 화면별 배치 (유리일 때만 바뀐다)

**공통: 앱 바 아래로 본문 올리기 (홈·탐색·바구니·내 정보)**
- 앱 바(홈의 `AppBar`, 나머지의 `ScreenHeader`)를 레이아웃 흐름에서 빼서 본문 위에 띄운다. 앱 바의 흰 바탕은 걷는다.
- 화면 맨 위에 `insets.top + APP_BAR_HEIGHT`에 아래로 조금 더한 높이의 흰 그라데이션(위쪽 0.96 → 아래 0)을 깐다. 그래서 상태 바와 제목이 본문 위에서도 읽힌다(시안 `.phone-screen::before`).
- 스크롤 본문의 위쪽 여백을 `insets.top + APP_BAR_HEIGHT + 기존 위쪽 여백`으로 늘려서, 처음 상태에서는 지금과 같은 위치에서 시작하게 한다.
- `SafeAreaView edges={['top']}`를 쓰는 화면(탐색, 바구니, 내 정보)은 유리일 때 위쪽 안전 영역을 직접 계산한다. 대체 모양일 때는 지금 구조를 그대로 둔다.

**공통: 아래쪽 (네 탭 화면 모두)**
- 시안은 탭 바와 홈 인디케이터 영역까지 아래쪽 그라데이션이 화면 맨 아래로 이어진다. 유리 탭 바 뒤로도 본문이 비쳐야 유리가 의미가 있다.
- 지금은 `MainTabNavigator`의 `ScreenContainer`(`SafeAreaView edges={['bottom','left','right']}`, 흰 바탕)가 아래쪽 안전 영역을 흰 띠로 채운다. 그래서 탭 바 바로 아래에서 본문이 딱 잘린다.
- 유리일 때는 아래쪽 안전 영역 처리를 바꾼다. 탭 화면 본문은 화면 맨 아래까지 그려지고, 탭 바는 `insets.bottom` 위에 놓인다. 탭 바 위쪽 일정 높이부터 화면 맨 아래까지는, 탭 화면 공통으로 아래로 갈수록 진해지는 흰 그라데이션 층을 하나 깐다(시안 4번: 0 → 0.3 → 0.8 → 0.92). 이 층은 탭 바 뒤에 있고 터치를 막지 않는다.
- 각 탭 화면 스크롤의 아래쪽 여백은 이 변화만큼 늘려서, 마지막 항목이 탭 바 위에서 끝나게 한다. 여백 계산을 한 곳(예: `constants/layout.ts` 또는 훅)에 모아, 화면마다 다른 숫자를 쓰지 않게 한다.
- 대체 모양에서는 지금 구조(흰 안전 영역 띠)를 그대로 둔다.

**홈 (`HomeContent`, `HomeDock`)**
- `HomeDock`을 흐름에서 빼서 본문 위에 띄운다. 흰 바탕과 18px 페이드를 걷는다. Dock 뒤의 그라데이션은 위의 탭 공통 아래쪽 층과 끊김 없이 이어지는 하나의 층으로 보이게 한다(홈에서는 그 층이 Dock 윗변까지 올라온다).
- 본문 스크롤의 아래쪽 여백은 Dock의 실제 높이(측정값)에 탭 바 높이를 더한 값으로 잡는다. 그래야 마지막 항목이 Dock 위에서 끝난다.
- 채팅 모드의 `DamiChat` 로그 스크롤도 같은 아래쪽 여백 규칙을 따른다.
- 키보드: 지금은 `KeyboardAvoidingView`(`keyboardVerticalOffset={-TAB_BAR_TOTAL}`)가 흐름 안의 Dock을 올린다. Dock을 띄운 뒤에도 키보드가 열리면 입력창이 키보드 바로 위에 와야 한다. 구현 방법은 구현자가 정하되, 실기기에서 반드시 확인한다.

**탐색 (`ContentExploreScreen`)**
- 공통 규칙만 적용한다. 아래쪽 여백(`TAB_BAR_CLEARANCE`)은 그대로 둔다.

**바구니 (`BasketRefineContent`)**
- 공통 규칙을 적용한다. 하단 `Dock`은 이미 투명 → 흰색 그라데이션이라 그대로 두고, 주 버튼에만 5.4의 그림자 규칙을 적용한다.
- 날짜·시간 선택 시트는 5.4의 두꺼운 유리다.

**내 정보 (`ProfileContent`)**
- 공통 규칙만 적용한다.

**상세 (`ContentDetailScreen`)**
- 사진 위 원형 버튼(뒤로, 찜, 공유)은 5.4대로 유리다. 사진 위쪽 그늘(`HeroTopShade`)은 그대로 둔다.
- 스크롤해서 `scrolled`가 참이 되면 나타나는 `TopBarBackground`(흰 판 + 아래 테두리)는 **유리로 바꾸지 않는다**. 그 위에 유리 버튼(뒤로, 찜, 공유)이 올라가서, 띠까지 유리면 유리끼리 겹쳐 탁해 보이기 때문이다. 시안(흰 0.7 + 흐림)에 가깝게, 흰 판을 조금 투명하게(약 0.9) 바꾸고 아래 테두리만 없앤다. 지금의 투명도 애니메이션은 유리가 아니므로 그대로 쓴다.
- 하단 `Dock`은 이미 그라데이션이다. 보조 버튼(담김 상태)과 길찾기 버튼은 5.4를 따른다.

**일정 결과 (`ItineraryResultScreen`, `ItineraryBottomBar`)**
- 지도 위·흰 바탕 위의 원형 버튼과 `SharingIndicator`는 유리다.
- `ItineraryBottomBar`의 흰 판(`tone="white"`)은 걷고, 홈 Dock과 같은 아래로 진해지는 그라데이션으로 바꾼다. `tone="gray"`는 바꾸지 않는다. 일정 시트 스크롤의 아래쪽 여백(`SCROLL_BOTTOM_PADDING`)이 바의 실제 높이를 덮는지 확인한다.
- 일정 시트(`Sheet`)는 본문이라 흰색을 유지한다.

**지도 홈 (`MapHomeScreen`, `MapAskDock`)**
- 위쪽 그라데이션(`TopFade`)과 앱 바 배치는 그대로 둔다. 버튼, 검색창, 알약, 지도 컨트롤, 패널 토글, 질문 Dock 칩·입력창은 5.4대로 유리다.
- `MapSummaryCard`는 본문이라 흰색을 유지한다.

### 5.6 접근성

- 유리 위 글자와 아이콘의 대비는 지금과 같거나 나아야 한다. 사진(상세)과 지도(지도 홈, 일정) 위 버튼은 밝은 사진과 어두운 사진에서 모두 확인한다.
- iOS 설정의 "투명도 줄이기"를 켜면 시스템이 유리를 불투명하게 바꾼다. 이 상태에서도 글자가 읽히는지 확인한다.
- VoiceOver 레이블, 역할, 상태는 바꾸지 않는다. `TouchableOpacity`를 `Pressable`로 바꿀 때 빠뜨리지 않는다.

## 6. 테스트와 확인

- **단위 테스트(vitest)**
  - `resolveLiquidGlass`: iOS에서 두 함수가 모두 참이면 참, 하나라도 거짓이거나 예외면 거짓, Android면 함수 결과와 관계없이 거짓.
  - 스크롤 여백 계산을 순수 함수로 뺐다면(예: Dock 높이와 탭 바로 아래쪽 여백 계산) 그 계산.
- **확인 명령**: `bunx tsc --noEmit`, `bun run lint`, `bun run test:run`.
- **실기기 확인**(이슈 완료 조건)
  - iPhone 16 Pro, iOS 27, Release 빌드: 7개 화면의 유리, 홈 Dock 뒤로 본문이 비치는지, 첫 항목과 마지막 항목, 버튼 누름 반응, 키보드, "투명도 줄이기".
  - Galaxy S20+, Release 빌드: 모든 화면이 지금과 같은지.
  - iOS 26 미만 대체 모양: iOS 18 시뮬레이터 런타임이 있으면 거기서, 없으면 5.1의 개발용 강제 끄기로 확인한다.

## 7. 작업 순서 (커밋 단위 제안)

1. `expo-glass-effect` 설치, `utils/liquidGlass.ts`와 테스트, `GlassSurface`
2. 원형 버튼, 검색창, `SharingIndicator` (누름 반응 포함)
3. 탭 바, 탭 공통 아래쪽 안전 영역과 그라데이션 층
4. 홈: 앱 바 띄우기, Dock 띄우기, 키보드
5. 탐색·바구니·내 정보: 앱 바 띄우기
6. 상세: 상단 띠, 하단 버튼
7. 일정 결과: 하단 바
8. 지도 홈: 알약, 컨트롤, 질문 Dock
9. 날짜·시간 선택 시트

## 8. 구현자에게 맡기는 것

- `GlassSurface` props의 이름과 세부 API, 파일 안의 구조
- 흰 테두리·그림자·틴트의 정확한 값 (실기기에서 시안과 비교해 정한다)
- 탭 바와 질문 Dock에 `'clear'`를 쓸지 여부 (기본은 `'regular'`)
- `GlassContainer` 사용 여부
- 홈 Dock을 띄우는 구체적인 방법과 키보드 처리 방식 (결과는 5.5를 만족해야 한다)
- 개발용 강제 끄기의 형태

## 9. 리뷰에서 정한 것 (설계자 판단)

구현자 시점 검토에서 나온 질문 중, 설계자가 정한 것이다. 사용자가 확인하며 고칠 수 있다.

- **네이티브 모듈 방어**: OTA로 옛 바이너리에 들어가도 크래시하지 않도록 `expo-glass-effect`를 확인 후 불러온다(3장, 5.1).
- **아래쪽 그라데이션 범위**: 시안대로 네 탭 화면 모두 탭 바와 홈 인디케이터 영역까지 잇는다(5.5 "공통: 아래쪽").
- **상세 상단 띠**: 유리 버튼과 겹치지 않도록 띠는 유리가 아닌 반투명 흰 판으로 둔다(5.5 상세).

## 10. 범위 밖이지만 같이 알아야 할 것

- 앱 버전은 `1.0.3`인데, Expo SDK 58 업그레이드(#269, 병합됨)로 이미 네이티브 런타임이 바뀌었다. `runtimeVersion.policy: "appVersion"`이라, 지금 main에서 OTA를 내보내면 SDK 54로 만든 1.0.3 스토어 바이너리가 새 번들을 받을 수 있다. 이 문제는 이번 설계 이전부터 있던 것이며, 다음 스토어 빌드나 OTA 전에 앱 버전을 올리는 별도 작업으로 다룬다.
