import { Platform } from 'react-native';

// 하단 탭바는 화면 위에 떠 있어서(position: absolute) 콘텐츠 흐름에서 빠진다.
// 그래서 탭바가 가리는 만큼을 각 화면이 직접 여백으로 확보해야 한다.
// 여러 화면이 같은 수치를 알아야 하므로 한 곳에 둔다.
export const TAB_BAR_HEIGHT = 63; // 캡슐 높이(탭 49 + 안쪽 여백 6×2 + 테두리)
// 화면 하단에서 띄우는 거리. 탭 화면은 하단 안전 영역 위에서 시작하므로 iOS는 그 위에 바로 앉는다.
// Android는 제스처 막대 영역이 기기마다 얇아서 조금 띄운다.
export const TAB_BAR_BOTTOM = Platform.OS === 'android' ? 8 : 0;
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
export const SCREEN_SIDE_PADDING = 14;
