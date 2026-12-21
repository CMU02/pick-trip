import { Platform } from 'react-native';
import { tabBarMetrics } from '../utils/tabBarLayout';

// 하단 탭바는 화면 위에 떠 있어서(position: absolute) 콘텐츠 흐름에서 빠진다.
// 그래서 탭바가 가리는 만큼을 각 화면이 직접 여백으로 확보해야 한다.
// 여러 화면이 같은 수치를 알아야 하므로 한 곳에 둔다.
// iOS는 떠 있는 캡슐(63), Android는 바닥에 붙은 폭 전체 Material 하단 바(80)다.
// 탭 화면은 하단 안전 영역(시스템 버튼) 위에서 시작하므로 둘 다 그 위에 바로 앉는다.
const TAB_BAR_METRICS = tabBarMetrics(Platform.OS);
export const TAB_BAR_HEIGHT = TAB_BAR_METRICS.height;
// 화면 하단(안전 영역 윗변)에서 띄우는 거리
export const TAB_BAR_BOTTOM = TAB_BAR_METRICS.bottom;
// 탭바 위로 올리는 입력창·CTA 버튼과 탭바 사이 간격
export const TAB_BAR_GAP = 14;

// 탭바 윗변까지의 높이. 하단에 고정된 CTA 바·입력창을 탭바 위로 올릴 때 쓴다.
// 탭바와 띄워야 하는 요소는 여기에 TAB_BAR_GAP을 더한다.
export const TAB_BAR_TOTAL = TAB_BAR_HEIGHT + TAB_BAR_BOTTOM;

// 마지막 항목이 탭 바에 딱 붙지 않도록 조금 더 주는 여백.
// 유리(iOS 26 이상)에서는 시스템 탭 바 높이가 insets.bottom에 들어 있어서 이 값만 더한다.
export const SCROLL_END_GAP = 12;

// 스크롤 콘텐츠가 확보할 여백(캡슐 탭 바).
export const TAB_BAR_CLEARANCE = TAB_BAR_TOTAL + SCROLL_END_GAP;

// 탭 화면 상단 앱 바(제목·원형 버튼 줄)
export const APP_BAR_HEIGHT = 64;
// 앱 바 오른쪽 원형 버튼(RoundIconButton) 지름. 지도 홈 원형 전환이 버튼 중심을 계산할 때도 쓴다.
export const ROUND_ICON_BUTTON_SIZE = 40;
export const SCREEN_SIDE_PADDING = 14;

// 홈 머리 막대의 워드마크 크기. 시작 애니메이션(LaunchOverlay)이 스플래시 워드마크를 이 자리로 옮긴다.
export const HOME_WORDMARK_WIDTH = 117;
export const HOME_WORDMARK_HEIGHT = 34;

// 탭 바가 없는 스택 화면(찜, 저장한 여행, 약관 등)의 스크롤 아래 여백. 시스템 바는 SafeAreaView가
// 이미 비우므로 탭 바 높이(TAB_BAR_CLEARANCE)를 더하지 않는다.
export const STACK_SCROLL_END_PADDING = 40;
