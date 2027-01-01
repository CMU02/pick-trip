import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { useQueryClient } from '@tanstack/react-query';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { type Edge, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { GlassPressable } from '../components/atoms/GlassPressable';
import { GlassSurface } from '../components/atoms/GlassSurface';
import {
  GLASS_SURFACE,
  ROUND_ICON_BUTTON_SIZE,
  RoundIconButton,
} from '../components/atoms/RoundIconButton';
import { ReportFlagButton } from '../components/dami/ReportFlagButton';
import { TRAVEL_MODE_OPTIONS } from '../components/molecules/BasketStartCard';
import { ConfirmModal } from '../components/molecules/ConfirmModal';
import {
  DEFAULT_STEP_INTERVAL_MS,
  GeneratingProgress,
} from '../components/molecules/GeneratingProgress';
import { ItineraryBottomBar } from '../components/molecules/ItineraryBottomBar';
import { ItineraryDayTabs } from '../components/molecules/ItineraryDayTabs';
import { ItineraryRouteMap } from '../components/molecules/ItineraryRouteMap';
import { ItineraryTitleModal } from '../components/molecules/ItineraryTitleModal';
import { ItineraryTimeline } from '../components/organisms/ItineraryTimeline';
import { COLORS } from '../constants/colors';
import { COMPANIONS } from '../constants/companions';
import { GLASS_CTA_SHADOW, GLASS_STRONG_TINT } from '../constants/glass';
import { KAKAO_MAP_JS_KEY } from '../constants/kakao';
import { APP_BAR_HEIGHT, SCREEN_SIDE_PADDING } from '../constants/layout';
import { REGIONS } from '../constants/regions';
import { WORD_WRAP } from '../constants/textWrap';
import { TIMELINE_COLORS } from '../constants/timelineTheme';
import { FONT } from '../constants/typography';
import { loadStayDurations } from '../hooks/useContentSummaries';
import { useContents } from '../hooks/useContents';
import { loadPlaceNames, useContentsByIds } from '../hooks/useContentsByIds';
import { loadStopsWithTravel, useItineraryRoutes } from '../hooks/useItineraryRoutes';
import { aiConsent, requestItineraryConsent } from '../services/aiConsent';
import { toErrorMessage } from '../services/apiError';
import { syncBasketToServer } from '../services/basketService';
import { generateItinerary } from '../services/generateItinerary';
import type { SavedItinerarySummary } from '../services/itineraryHistoryStorage';
import {
  generateItineraryPreview,
  saveItineraryPlan,
  updateItineraryPlan,
} from '../services/itineraryService';
import { LIQUID_GLASS } from '../services/liquidGlass';
import { reportSheet } from '../services/reportSheet';
import { swapStops, withTravelTimes } from '../services/scheduleActions';
import { shareItinerary } from '../services/shareItinerary';
import { createShareLink } from '../services/shareService';
import type { CompanionType, StylePreference } from '../types/companion';
import type { Content } from '../types/content';
import type {
  GenerateMode,
  ItineraryStop,
  ItinerarySuggestion,
  ItineraryVariant,
  TravelMode,
} from '../types/itinerary';
import type { RootStackParamList } from '../types/navigation';
import type { Priority } from '../types/priority';
import { itineraryGlassBarEstimate } from '../utils/bottomInsetPadding';
import { computeDayHops } from '../utils/geoDistance';
import { measuredScrollBottom } from '../utils/glassLayout';
import { formatDayDistance, hasDayWithRoute } from '../utils/itineraryLegLabel';
import { currentMetrics } from '../utils/itineraryTravel';
import { buildKakaoRouteLink } from '../utils/kakaoDirectionsLink';
import { ALREADY_REPORTED_ITINERARY, itineraryAiText } from '../utils/reportContent';
import { toSuggestionMessage } from '../utils/suggestionMessage';
import { formatDateRange, formatMinutesDuration } from '../utils/tripDate';
import {
  formatItinerarySourceLabel,
  formatNightsLabel,
  formatShortTripRange,
  type ItinerarySource,
} from '../utils/tripLabels';
import { pickStillUnplaced } from '../utils/unplacedPlaces';

interface ItineraryResultScreenProps {
  selectedRegions: string[];
  selectedIds: string[];
  // 바구니에 담을 때 저장한 장소 이름. 상세를 받기 전에도 있다.
  basketTitles: Record<string, string | null>;
  priorities: Record<string, Priority>;
  stayMinutesByContentId: Record<string, number | null>;
  // 일차별 하루 시작 시각("HH:mm"). 키는 일차 번호(1부터). 값이 없는 일차는 서버 기본값(09:00).
  dayStartTimesByDay: Record<number, string>;
  travelDate: string | null;
  duration: number | null;
  companion: CompanionType | null;
  stylePrefs: StylePreference[];
  travelModes: TravelMode[];
  generateMode: GenerateMode;
  startContentId: string | null;
  initialStops?: ItineraryStop[];
  initialItineraryId?: string;
  initialItineraryTitle?: string;
  isGuest: boolean;
  onRequireLogin: () => void;
  onSaved?: (summary: SavedItinerarySummary) => void;
  onGoHome: () => void;
  // "이 날에 장소 더하기"를 누르면 별도 화면(AddPlaceScreen)으로 이동한다. 고른 장소는 addPlaceBridge로 돌아온다.
  onOpenAddPlace: (params: { regionIds: string[]; excludeIds: string[] }) => void;
}

const GENERATING_STEPS = [
  { label: '담은 장소 분석', desc: '위치와 카테고리를 확인하고 있어요' },
  { label: '이동 시간 계산', desc: '가장 짧은 동선을 찾고 있어요' },
  { label: '운영 시간 확인', desc: '방문 가능한 시간을 맞추고 있어요' },
  { label: '일정 구성', desc: '우선순위와 흐름을 반영하고 있어요' },
  { label: '마무리', desc: '일정을 정리하고 있어요' },
];

// 실제 생성이 이보다 먼저 끝나도(드물게 아주 빠른 응답) GeneratingProgress가
// 마지막 단계("마무리")까지 보여줄 시간은 확보해준다 — 안 그러면 로딩 화면이
// 중간 단계에서 뚝 끊기고 바로 완성 화면으로 넘어가 버린다. 실제 서버 호출(1~2분)에
// 비하면 무시할 만한 대기라 로그인 사용자 경로에만 쓴다.
const MIN_LOADING_MS = GENERATING_STEPS.length * DEFAULT_STEP_INTERVAL_MS + 500;
// 게스트 경로(generateItinerary)는 바구니가 받아 둔 정보로 대개 즉시 끝난다 — 위
// MIN_LOADING_MS를 그대로 쓰면 "보통 30초 정도 걸려요" 링이 매번 8초 넘게 유지되는
// 불필요한 대기가 생긴다. 애니메이션이 어색하게 뚝 끊기지 않을 정도로만 짧게 잡는다.
const GUEST_MIN_LOADING_MS = DEFAULT_STEP_INTERVAL_MS;
// iOS에서 확인 창이 다 닫힐 때까지 기다리는 시간
const MODAL_CLOSE_MS = 400;

// 시안: 지도는 화면 맨 위(상태바 뒤 포함) 300px, 흰 시트가 그 아래 28px을 덮는다.
const MAP_HEIGHT_BELOW_STATUS_BAR = 246;
const SHEET_OVERLAP = 28;
const SHEET_RADIUS = 30;
// 시안 칩 높이(30~32px)는 그대로 두고 누르는 영역만 위아래로 넓힌다.
const CHIP_HIT_SLOP = { top: 7, bottom: 7 };
// 하단 고정 바(페이드 18 + 버튼 52 + 아래 여백. 아래 여백은 SafeAreaView가 이미 비운 만큼 겹치지 않는다) 위로 마지막 줄이 올라오게 한다.
const SCROLL_BOTTOM_PADDING = 18 + 52 + 8 + 32;
// 유리일 때 마지막 줄과 하단 바 사이 여유. 바 높이(안전 영역 포함)는 onLayout으로 잰다.
const GLASS_SCROLL_EXTRA = 32;
// 유리 본 화면은 아래쪽 안전 영역을 비우지 않아 시트가 화면 맨 아래까지 이어지고, 하단 바 그라데이션 뒤로 비친다.
const MAIN_EDGES: Edge[] = LIQUID_GLASS ? ['left', 'right'] : ['bottom', 'left', 'right'];
// 다시 만들기(보조 버튼) 유리: 바깥 배치는 지금 RegenerateButton 값, 안쪽은 내용 배치다.
const GLASS_REGENERATE_OUTER = { minWidth: 132, maxWidth: '50%', minHeight: 52 } as const;
// flexGrow: 큰 글씨로 저장 버튼이 52보다 커지면 같은 줄 높이까지 유리도 늘어나게 한다.
const GLASS_REGENERATE_INNER = {
  flexGrow: 1,
  minHeight: 52,
  paddingHorizontal: 12,
  flexDirection: 'row',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 6,
} as const;

// 상태바 아래 영역은 지도(또는 앱 바)가 직접 채우므로 top은 비워 둔다.
const ScreenContainer = styled(SafeAreaView)`
  flex: 1;
  background-color: ${COLORS.white};
`;

const TopBar = styled(View)`
  height: ${APP_BAR_HEIGHT}px;
  padding-horizontal: ${SCREEN_SIDE_PADDING}px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
`;

const FloatingTopBar = styled(TopBar)`
  position: absolute;
  left: 0;
  right: 0;
  z-index: 15;
`;

const Hero = styled(View)`
  overflow: hidden;
`;

const HeroFade = styled(LinearGradient)`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  height: 130px;
`;

// 시안 .sheet: 지도 위로 올라오는 흰 시트. 지도가 없으면 앱 바 아래에 그냥 붙는다.
// Android elevation은 쓰지 않는다 — 그림자가 아래로만 떨어져 시안의 위쪽 그림자가 안 나오고,
// elevation이 높은 시트가 뒤에 오는 하단 고정 바(형제)를 덮어 버튼을 가린다.
const Sheet = styled(View)<{ $overMap: boolean }>`
  flex: 1;
  background-color: ${COLORS.white};
  margin-top: ${({ $overMap }) => ($overMap ? -SHEET_OVERLAP : 0)}px;
  border-top-left-radius: ${({ $overMap }) => ($overMap ? SHEET_RADIUS : 0)}px;
  border-top-right-radius: ${({ $overMap }) => ($overMap ? SHEET_RADIUS : 0)}px;
  shadow-color: #000;
  shadow-opacity: ${({ $overMap }) => ($overMap ? 0.09 : 0)};
  shadow-radius: 10px;
  shadow-offset: 0px -2px;
`;

// 그림자는 바깥 Sheet에 두고, 스크롤 내용(고정되는 일차 세그먼트 포함)은 이 안쪽 층에서 둥근 모서리로
// 자른다. 같은 뷰에 overflow: hidden을 주면 iOS 그림자까지 잘린다.
const SheetClip = styled(View)<{ $overMap: boolean }>`
  flex: 1;
  overflow: hidden;
  border-top-left-radius: ${({ $overMap }) => ($overMap ? SHEET_RADIUS : 0)}px;
  border-top-right-radius: ${({ $overMap }) => ($overMap ? SHEET_RADIUS : 0)}px;
`;

const SheetHandle = styled(View)`
  align-self: center;
  width: 36px;
  height: 4px;
  border-radius: 2px;
  background-color: ${TIMELINE_COLORS.chipBorder};
  margin-bottom: 14px;
`;

// 깃발의 누르는 영역이 아래 제목과 겹치므로 그 위에 둔다.
const Eyebrow = styled(View)`
  z-index: 1;
  flex-direction: row;
  align-items: center;
  gap: 6px;
`;

// 누르는 영역은 그대로 두고 줄 높이가 늘지 않게 한다.
const EYEBROW_FLAG = { marginLeft: 'auto', marginRight: -13, marginVertical: -12 } as const;

const EyebrowText = styled(Text)`
  flex-shrink: 1;
  font-family: ${FONT.medium};
  font-size: 12px;
  color: ${COLORS.ink500};
`;

const TripTitle = styled(Text).attrs(WORD_WRAP)`
  margin-top: 6px;
  font-family: ${FONT.bold};
  font-size: 26px;
  line-height: 34px;
  letter-spacing: -0.4px;
  color: ${COLORS.black};
`;

const TripMeta = styled(Text)`
  margin-top: 4px;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 18px;
  color: ${COLORS.ink500};
`;

const ChipRow = styled(View)`
  margin-top: 14px;
  flex-direction: row;
  flex-wrap: wrap;
  gap: 6px;
`;

const Chip = styled(TouchableOpacity)<{ $active: boolean }>`
  height: 32px;
  padding-horizontal: 14px;
  border-radius: 16px;
  justify-content: center;
  border-width: 1px;
  border-color: ${({ $active }) => ($active ? COLORS.coral500 : TIMELINE_COLORS.chipBorder)};
  background-color: ${({ $active }) => ($active ? COLORS.coral500 : COLORS.white)};
`;

const ChipLabel = styled(Text)<{ $active: boolean }>`
  font-family: ${FONT.medium};
  font-size: 13px;
  color: ${({ $active }) => ($active ? COLORS.white : TIMELINE_COLORS.chipText)};
`;

const NoteBox = styled(View)`
  margin-top: 14px;
  padding: 10px 12px;
  border-radius: 14px;
  background-color: ${COLORS.bgSoft};
  flex-direction: row;
  align-items: flex-start;
  gap: 6px;
`;

const NoteText = styled(Text).attrs(WORD_WRAP)`
  flex: 1;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink700};
`;

// 시안 .seg-wrap: 스크롤해도 일차 세그먼트가 시트 위에 붙어 있게 한다.
const SegmentWrap = styled(View)`
  padding: 16px 0 10px;
  background-color: ${COLORS.white};
`;

const DaySummaryRow = styled(View)`
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin: 4px 0 12px;
`;

const DaySummaryText = styled(Text)`
  flex-shrink: 1;
  font-family: ${FONT.regular};
  font-size: 12px;
  color: ${COLORS.ink500};
`;

const DaySummaryStrong = styled(Text)`
  font-family: ${FONT.semibold};
  color: ${COLORS.ink700};
`;

const DirectionsLink = styled(TouchableOpacity)`
  flex-direction: row;
  align-items: center;
  gap: 2px;
`;

const DirectionsLabel = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 12px;
  color: ${COLORS.ink900};
`;

// 시안 .memo: AI가 남긴 안내(보정 내역·순서 바꾸기 제안)를 모은다.
const Memo = styled(View)`
  margin-top: 24px;
  padding: 12px 14px 14px;
  border-radius: 14px;
  background-color: ${COLORS.bgSoft};
`;

const MemoHead = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 6px;
`;

const MemoTitle = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.bold};
  font-size: 13px;
  color: ${COLORS.black};
`;

const MemoList = styled(View)`
  margin-top: 8px;
  gap: 10px;
`;

const MemoItem = styled(View)`
  flex-direction: row;
  gap: 8px;
`;

const MemoBullet = styled(View)`
  margin-top: 9px;
  width: 4px;
  height: 4px;
  border-radius: 2px;
  background-color: ${COLORS.ink500};
`;

const MemoBody = styled(View)`
  flex: 1;
`;

const MemoText = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 14px;
  line-height: 21px;
  color: ${COLORS.ink700};
`;

const MemoActions = styled(View)`
  margin-top: 8px;
  flex-direction: row;
  gap: 6px;
`;

const MemoAction = styled(TouchableOpacity)`
  height: 30px;
  padding-horizontal: 12px;
  border-radius: 15px;
  border-width: 1px;
  border-color: ${COLORS.lineStrong};
  background-color: ${COLORS.white};
  flex-direction: row;
  align-items: center;
  gap: 5px;
`;

const MemoActionLabel = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 12px;
  color: ${COLORS.ink900};
`;

const ActionRow = styled(View)`
  flex-direction: row;
  gap: 8px;
`;

// 두 버튼 모두 높이·너비를 시안 값(52, 다시 만들기 132)에 고정하지 않고 최소값으로 둔다 — 360dp 화면이나
// 큰 글씨에서 글자가 잘리거나 버튼 밖으로 넘치지 않게 한다. 기본 글씨에서는 시안과 같은 크기다.
// 다시 만들기는 커져도 줄의 절반까지만 차지해 저장 버튼 자리를 남기고, 넘치는 글자는 말줄임한다.
// 저장 버튼 좌우 여백은 360dp에서도 "로그인하고 일정 저장"이 기본 글씨로 다 들어가도록 10px만 준다.
const SaveButton = styled(TouchableOpacity)<{ $disabled: boolean }>`
  flex: 1;
  min-height: 52px;
  padding-horizontal: 10px;
  border-radius: 26px;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 6px;
  background-color: ${({ $disabled }) => ($disabled ? COLORS.lineStrong : COLORS.coral500)};
`;

const SaveLabel = styled(Text)`
  flex-shrink: 1;
  font-family: ${FONT.semibold};
  font-size: 16px;
  color: ${COLORS.white};
`;

const RegenerateButton = styled(TouchableOpacity)`
  min-width: 132px;
  max-width: 50%;
  min-height: 52px;
  padding-horizontal: 12px;
  border-radius: 26px;
  border-width: 1px;
  border-color: ${COLORS.lineStrong};
  background-color: ${COLORS.white};
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 6px;
`;

const RegenerateLabel = styled(Text)`
  flex-shrink: 1;
  font-family: ${FONT.semibold};
  font-size: 15px;
  color: ${COLORS.ink900};
`;

const LoadingFooterNote = styled(Text)`
  padding: 0 28px 12px;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 18px;
  text-align: center;
  color: ${COLORS.ink500};
`;

const ErrorBody = styled(View)`
  flex: 1;
  align-items: center;
  justify-content: center;
  padding: 24px;
  gap: 16px;
`;

const ErrorText = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 15px;
  line-height: 22px;
  text-align: center;
  color: ${COLORS.ink500};
`;

const RetryButton = styled(TouchableOpacity)`
  height: 44px;
  padding-horizontal: 22px;
  border-radius: 22px;
  border-width: 1px;
  border-color: ${COLORS.lineStrong};
  align-items: center;
  justify-content: center;
`;

const RetryLabel = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 14px;
  color: ${COLORS.ink900};
`;

// 공유 링크를 만드는 동안 공유 버튼 자리에 띄운다(RoundIconButton과 같은 크기·모양).
const SharingIndicator = styled(View)`
  width: ${ROUND_ICON_BUTTON_SIZE}px;
  height: ${ROUND_ICON_BUTTON_SIZE}px;
  border-radius: ${ROUND_ICON_BUTTON_SIZE / 2}px;
  border-width: 1px;
  border-color: ${COLORS.roundButtonBorder};
  background-color: ${COLORS.roundButtonBg};
  align-items: center;
  justify-content: center;
`;

const BACK_ICON = Platform.OS === 'android' ? 'arrow-back' : 'chevron-back';
const SHARE_ICON = Platform.OS === 'android' ? 'share-social-outline' : 'share-outline';

export function ItineraryResultScreen({
  selectedRegions,
  selectedIds,
  basketTitles,
  priorities,
  stayMinutesByContentId,
  dayStartTimesByDay,
  travelDate,
  duration,
  companion,
  stylePrefs,
  travelModes,
  generateMode,
  startContentId,
  initialStops,
  initialItineraryId,
  initialItineraryTitle,
  isGuest,
  onRequireLogin,
  onSaved,
  onGoHome,
  onOpenAddPlace,
}: ItineraryResultScreenProps) {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const [status, setStatus] = useState<'loading' | 'done' | 'error'>(
    initialStops ? 'done' : 'loading',
  );
  const [errorMessage, setErrorMessage] = useState('');
  const [stops, setStops] = useState<ItineraryStop[]>(initialStops ?? []);
  // stops를 실제로 만든 쪽. 게스트가 만든 예시 일정은 로그인하고 돌아와도(이 화면은 그대로 남는다)
  // 다시 만들기 전까지 예시 그대로라, 머리글 문구는 isGuest가 아니라 이 값으로 고른다.
  // 생성을 거치지 않고 initialStops로 들어오면 출처를 모르므로 null로 둔다.
  const [stopsSource, setStopsSource] = useState<ItinerarySource | null>(null);
  // 로그인 사용자가 이동수단을 2개 이상 골랐을 때만 여러 안이 들어온다(게스트는 항상 빈 배열).
  // stops는 그중 선택된 하나를 그대로 담고 있으므로, 지도·일차별 목록·저장 등 나머지 로직은
  // variants를 몰라도 stops만 보고 그대로 동작한다.
  const [variants, setVariants] = useState<ItineraryVariant[]>([]);
  const [selectedVariantIndex, setSelectedVariantIndex] = useState(0);
  // 혼잡 기반 순서변경 제안. 수락/거절한 제안은 이 목록에서 바로 지운다(다시 안 보여줌).
  const [suggestions, setSuggestions] = useState<ItinerarySuggestion[]>([]);
  const [plan, setPlan] = useState<{
    itineraryId: string | null;
    title: string;
    region: string;
    travelDate: string | null;
    duration: number | null;
  } | null>(null);
  // 이 화면에서 신고한 안. 안마다 AI 글이 달라 따로 표시하고, 다시 만들면 비운다.
  const [reportedVariants, setReportedVariants] = useState<number[]>([]);
  // 일차 세그먼트 하나로 지도·타임라인이 함께 갱신된다.
  const [selectedDay, setSelectedDay] = useState(1);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  // 유리일 때 하단 바 실제 높이(큰 글씨·안전 영역 포함). 0이면 아직 재지 못한 것이다.
  const [bottomBarHeight, setBottomBarHeight] = useState(0);
  const [showSaveModal, setShowSaveModal] = useState(false);
  // 다시 만들기는 지금 일정(바꾼 순서 포함)을 버리고 1~2분 걸리는 생성을 다시 하므로 한 번 묻는다.
  const [showRegenerateModal, setShowRegenerateModal] = useState(false);

  const handleBack = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
  };

  const runGenerate = async () => {
    setStatus('loading');
    // 실제 생성이 아무리 빨리 끝나도, 진행 단계 체크리스트 애니메이션이 끝까지 재생될
    // 시간은 확보해준다(그래야 화면이 애니메이션 도중에 뚝 끊기지 않는다). 게스트는
    // 앱 안에서 바로 만들어서 훨씬 짧은 지연만 준다(위 GUEST_MIN_LOADING_MS 참고).
    const minDelay = new Promise((resolve) =>
      setTimeout(resolve, isGuest ? GUEST_MIN_LOADING_MS : MIN_LOADING_MS),
    );
    try {
      if (isGuest) {
        // 백엔드 AI 일정 생성은 로그인이 필요하다. 게스트는 로그인 없이도 바로 일정을
        // 볼 수 있도록 프론트 규칙 기반 생성기를 대신 쓴다.
        const result = generateItinerary({
          selectedIds,
          priorities,
          totalDays: (duration ?? 0) + 1,
          stayMinutes: stayMinutesByContentId,
          stayDurations: await loadStayDurations(queryClient, selectedIds),
          dayStartTimes: dayStartTimesByDay,
        });
        await minDelay;
        setVariants([]);
        setSelectedVariantIndex(0);
        setSuggestions([]);
        setStops(result.stops);
        setStopsSource('preview');
        setPlan({
          itineraryId: null,
          title: '나만의 여행 일정',
          region: selectedRegions[0] ?? '',
          travelDate,
          duration,
        });
      } else {
        // 바구니를 서버로 올리기 전에 막는다. 묻는 것은 이 화면으로 오는 버튼이 먼저 한다.
        await aiConsent.require();
        const items = selectedIds.map((contentId) => ({
          contentId,
          priority: priorities[contentId] ?? 'good',
        }));
        const contentById = Object.fromEntries(selectedContents.map((c) => [c.id, c]));
        // 화면이 막 열린 때라 selectedContents는 대개 비어 있다. 이름은 바구니에 저장된 것을 쓴다.
        const names = await loadPlaceNames(queryClient, selectedIds, basketTitles);
        // syncBasketToServer는 여전히 필요하다 — /itineraries/generate는 region/travelDate/
        // duration/companion/stylePrefs/담은 콘텐츠를 요청 바디로 받지 않고(services/
        // itineraryService.ts 참고) 서버에 저장된 바구니만 그대로 읽으므로, 생성을 요청하기
        // 전에 로컬 바구니를 먼저 동기화해야 한다.
        await syncBasketToServer({
          region: (selectedRegions[0] ?? '').toUpperCase(),
          travelDate,
          duration,
          companion,
          stylePrefs,
          items: items.map((item) => ({
            contentId: item.contentId,
            priority: item.priority,
            title: names[item.contentId],
            thumbnailUrl: contentById[item.contentId]?.imageUrl ?? null,
            desiredStayMinutes: stayMinutesByContentId[item.contentId] ?? null,
          })),
        });
        // dayStartTimesByDay는 1부터 시작하는 일차 번호가 키다 — 요청 배열은 0번째가 1일차라
        // 인덱스를 맞춰서 채운다. 값이 없는 일차는 null로 둬서 서버 기본값(09:00)을 쓰게 한다.
        const totalGenerateDays = duration != null ? duration + 1 : 1;
        const dayStartTimes = Array.from(
          { length: totalGenerateDays },
          (_, i) => dayStartTimesByDay[i + 1] ?? null,
        );
        const preview = await generateItineraryPreview({
          travelModes,
          mode: generateMode,
          startContentId: startContentId ?? undefined,
          dayStartTimes,
        });
        await minDelay;
        setVariants(preview.variants);
        setSelectedVariantIndex(0);
        setSuggestions(preview.suggestions);
        // 첫 안(요청한 travelModes 중 첫 번째)을 기본으로 보여준다. 이후 탭을 눌러 다른
        // 안으로 바꾸면 handleSelectVariant가 stops를 그 안의 것으로 갈아끼운다.
        const primary = preview.variants[0];
        setStops(primary?.stops ?? []);
        setStopsSource('ai');
        setReportedVariants([]);
        setPlan({
          itineraryId: null,
          title: primary?.title ?? '나만의 여행 일정',
          region: preview.region,
          travelDate: preview.travelDate,
          duration: preview.duration,
        });
      }
      setStatus('done');
    } catch (error) {
      // 원인을 남기지 않으면 타임아웃인지 서버 에러인지 구분할 수 없다.
      console.warn('[itinerary] 일정 생성 실패', error);
      setErrorMessage('일정 생성에 실패했습니다. 컨텐츠를 추가하거나 다시 시도해주세요.');
      setStatus('error');
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: 마운트 시 1회만 생성 요청
  useEffect(() => {
    if (initialStops) return;
    void runGenerate();
  }, []);

  const handleRegenerate = async () => {
    setShowRegenerateModal(false);
    // iOS는 확인 창이 닫히는 동안 다른 창을 띄우지 못한다.
    if (Platform.OS === 'ios' && !isGuest && !aiConsent.getState().granted) {
      await new Promise((resolve) => setTimeout(resolve, MODAL_CLOSE_MS));
    }
    // 거절하면 보던 일정을 그대로 둔다.
    if (!(await requestItineraryConsent(isGuest))) return;
    setSelectedDay(1);
    setSaveState('idle');
    void runGenerate();
  };

  const handleRetry = async () => {
    if (await requestItineraryConsent(isGuest)) void runGenerate();
  };

  // 안 탭을 누르면 stops를 그 안의 것으로 통째로 갈아끼운다 — 지도·일차별 목록은 stops만
  // 보고 그리므로 이 한 줄이면 화면 전체가 그 안 기준으로 바뀐다. 다른 안으로 넘어가면
  // 편집 중이던 순서 변경 등은 버려진다(서로 다른 두 일정이니 자연스러운 동작).
  const handleSelectVariant = (index: number) => {
    const variant = variants[index];
    if (!variant) return;
    setSelectedVariantIndex(index);
    setStops(variant.stops);
  };

  // 수락하면 로컬 stops 순서만 바꾼다 — 이 시점(저장 전 미리보기)엔 PATCH할 itineraryId가
  // 없으므로 서버에는 반영하지 않는다. "일정 저장"을 눌러야 실제로 저장된다.
  const handleAcceptSuggestion = (suggestion: ItinerarySuggestion) => {
    const swapWithContentId = suggestion.swapWithContentId;
    if (!swapWithContentId) return;
    setStops((prev) =>
      swapStops(prev, suggestion.dayIndex, suggestion.contentId, swapWithContentId),
    );
    setSuggestions((prev) => prev.filter((s) => s !== suggestion));
  };

  const handleRejectSuggestion = (suggestion: ItinerarySuggestion) => {
    setSuggestions((prev) => prev.filter((s) => s !== suggestion));
  };

  // 안(variant)을 바꾸면 stops가 통째로 교체되므로, 지금 stops와 안 맞는 제안은 걸러낸다.
  // contentId가 stops 어딘가에 있다는 것만으로는 부족하다 — swapStops는 (dayIndex,
  // contentId, swapWithContentId) 세 개가 "같은 날"에 다 있어야 실제로 바뀐다. 예를 들어
  // CAR 안에서 A·B가 1일차였다가 TRANSIT 안에서 B가 2일차로 옮겨가면, contentId만 보는
  // 검사는 여전히 "보이는" 제안으로 남지만 수락해도 dayStops에서 둘 다 못 찾아 아무 일도
  // 안 일어난다(그런데 제안 카드는 사라져서 마치 처리된 것처럼 보인다).
  const visibleSuggestions = suggestions.filter((s) => {
    const dayStops = stops.filter((stop) => stop.day === s.dayIndex);
    const hasContent = dayStops.some((stop) => stop.contentId === s.contentId);
    const hasSwapTarget =
      s.swapWithContentId == null ||
      dayStops.some((stop) => stop.contentId === s.swapWithContentId);
    return hasContent && hasSwapTarget;
  });

  const { contents: selectedContents } = useContentsByIds(selectedIds);

  // 저장 버튼을 누르면 바로 저장하지 않고, 이름을 정할 수 있게 모달부터 띄운다.
  const handleSaveButtonPress = () => {
    if (isGuest) {
      onRequireLogin();
      return;
    }
    // days[].items는 서버에서 빈 배열을 거부한다(@NotEmpty). 모든 장소를 지운 채로
    // 저장하면 그대로 검증 실패로 이어지므로, 요청을 보내기 전에 미리 막는다.
    if (stops.length === 0) {
      Alert.alert('저장할 장소가 없어요', '일정에서 장소를 모두 지우면 저장할 수 없어요.');
      return;
    }
    setShowSaveModal(true);
  };

  // 실제 저장 요청. 성공하면 저장된 결과를, 실패하면 null을 돌려준다.
  const submitSave = async (title: string) => {
    setSaveState('saving');
    try {
      const itineraryId = plan?.itineraryId ?? initialItineraryId;
      // plan은 AI가 새로 생성할 때만 채워진다. 저장된 일정을 다시 열어 편집하는 흐름은
      // runGenerate를 건너뛰어 plan이 계속 null이므로, 화면이 이미 갖고 있는
      // travelDate/duration prop을 fallback으로 써야 값이 비어 저장되지 않는다.
      const input = {
        title,
        // 지역이 비면 ''.toUpperCase()가 나가 서버 enum 검증에서 400이 난다 — 일정의 첫 장소 지역으로 채운다.
        // ''도 걸러야 해서 ??가 아니라 ||로 잇는다.
        region:
          plan?.region || selectedRegions[0] || contentById[stops[0]?.contentId]?.regionId || '',
        travelDate: plan?.travelDate ?? travelDate,
        duration: plan?.duration ?? duration,
        stops: await loadStopsWithTravel(queryClient, stops, contentById, isLoadingStopContents),
        titleByContentId,
        // 지금 보고 있는 안의 이동 수단. 안이 없는 일정(비로그인 예시 등)은 모르므로 보내지 않는다.
        travelMode: variants[selectedVariantIndex]?.travelMode,
        source: variants[selectedVariantIndex],
      };
      const saved = itineraryId
        ? await updateItineraryPlan(itineraryId, input)
        : await saveItineraryPlan(input);
      setPlan({
        itineraryId: saved.itineraryId,
        title: saved.title,
        region: saved.region,
        travelDate: saved.travelDate,
        duration: saved.duration,
      });
      if (saved.itineraryId) {
        onSaved?.({
          itineraryId: saved.itineraryId,
          title: saved.title,
          region: saved.region,
          travelDate: saved.travelDate,
          duration: saved.duration,
          savedAt: new Date().toISOString(),
        });
      }
      setSaveState('saved');
      return saved;
    } catch (error) {
      // 원인을 남기지 않으면 서버 응답인지 네트워크 문제인지 구분할 수 없다.
      console.warn('[itinerary] 일정 저장 실패', error);
      setSaveState('error');
      Alert.alert('저장 실패', toErrorMessage(error, '잠시 후 다시 시도해주세요.'));
      return null;
    }
  };

  const handleConfirmSave = async (title: string) => {
    const saved = await submitSave(title);
    // 모달은 성공했을 때만 닫는다 — 실패하면 열어둬서 이름 다시 안 치고 바로 재시도할 수 있게.
    if (saved) {
      setShowSaveModal(false);
      onGoHome();
    }
  };

  const [isSharing, setIsSharing] = useState(false);

  const handleShare = async () => {
    if (isGuest) {
      onRequireLogin();
      return;
    }
    if (isSharing) return;
    const itineraryId = plan?.itineraryId ?? initialItineraryId;
    if (!itineraryId) {
      Alert.alert('저장이 필요해요', '공유하려면 먼저 일정을 저장해주세요.');
      return;
    }
    setIsSharing(true);
    try {
      const link = await createShareLink(itineraryId);
      await shareItinerary(plan?.title ?? initialItineraryTitle ?? '나만의 여행 일정', link);
    } catch (error) {
      // 원인을 남기지 않으면 서버 응답인지 네트워크 문제인지 구분할 수 없다.
      console.warn('[share] 공유 링크 생성 실패', { itineraryId, error });
      Alert.alert('공유 링크 생성 실패', toErrorMessage(error, '잠시 후 다시 시도해주세요.'));
    } finally {
      setIsSharing(false);
    }
  };

  const { contents: regionContents } = useContents(selectedRegions);
  // AUGMENT 모드에서 AI가 바구니 밖에서 추가한 장소(stop.addedByAi)는 selectedIds에도
  // 없고 지역 콘텐츠 첫 페이지(regionContents)에도 없을 수 있다 — 그러면 이름·좌표를
  // 못 찾아 스톱 이름이 비고 지도·구간 거리에서도 빠진다. stops에 실제 등장하는
  // contentId 전부를 별도로 조회해 채운다.
  const { contents: stopContents, isLoading: isLoadingStopContents } = useContentsByIds(
    stops.map((s) => s.contentId),
  );
  const contentById = useMemo(() => {
    const map: Record<string, Content | undefined> = Object.fromEntries(
      regionContents.map((c) => [c.id, c]),
    );
    for (const content of selectedContents) map[content.id] = content;
    for (const content of stopContents) map[content.id] = content;
    return map;
  }, [regionContents, selectedContents, stopContents]);
  // 저장 시 stops의 contentId → title 매핑. selectedContents만 보면 AUGMENT로 추가된
  // 장소(바구니 밖)는 이름을 못 찾아 title: null로 저장돼버린다 — contentById로 봐야 한다.
  const titleByContentId = useMemo(
    () => Object.fromEntries(stops.map((s) => [s.contentId, contentById[s.contentId]?.name ?? ''])),
    [stops, contentById],
  );

  // totalDays는 지도·일차 탭(useItineraryRoutes)에도 필요해서, 로딩/에러 조기 return보다
  // 앞에 둬야 훅 호출 순서가 렌더마다 흔들리지 않는다.
  const planDurationForDays = plan?.duration ?? duration;
  const totalDays =
    planDurationForDays != null ? planDurationForDays + 1 : Math.max(1, ...stops.map((s) => s.day));
  const { routeByDay, isLoading: isLoadingRoutes } = useItineraryRoutes(
    stops,
    contentById,
    totalDays,
    isLoadingStopContents,
  );
  const activeDay = Math.min(selectedDay, totalDays);

  if (status === 'loading') {
    // 아직 plan이 없는 생성 전 단계라, 저장된 결과가 아니라 화면에 넘어온 props(선택 지역·
    // 날짜·담은 수)로 메타 문구를 만든다.
    const loadingRegionName = REGIONS.find((r) => r.id === selectedRegions[0])?.name ?? null;
    const loadingDateRange = formatDateRange(travelDate, duration);
    const loadingMetaText = [loadingRegionName, `${selectedIds.length}곳`, loadingDateRange]
      .filter(Boolean)
      .join(' · ');
    const photos = selectedContents.filter((content) => content.imageUrl);

    return (
      <ScreenContainer edges={['bottom', 'left', 'right']} style={{ paddingTop: insets.top }}>
        <TopBar>
          <RoundIconButton
            icon="close"
            accessibilityLabel="일정 만들기 그만하기"
            onPress={handleBack}
          />
        </TopBar>
        <GeneratingProgress
          steps={GENERATING_STEPS}
          metaText={loadingMetaText}
          title={isGuest ? '담은 곳으로\n일정을 짜고 있어요' : 'AI가 일정을\n조립하고 있어요'}
          photos={photos}
        />
        <LoadingFooterNote>보통 30초 정도 걸려요.</LoadingFooterNote>
      </ScreenContainer>
    );
  }

  if (status === 'error') {
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']} style={{ paddingTop: insets.top }}>
        <TopBar>
          <RoundIconButton icon={BACK_ICON} accessibilityLabel="뒤로 가기" onPress={handleBack} />
        </TopBar>
        <ErrorBody>
          <ErrorText>{errorMessage}</ErrorText>
          <RetryButton onPress={handleRetry} activeOpacity={0.8} accessibilityRole="button">
            <RetryLabel>다시 시도</RetryLabel>
          </RetryButton>
        </ErrorBody>
      </ScreenContainer>
    );
  }

  const selectedVariant = variants[selectedVariantIndex] ?? null;
  const planRegion = plan?.region ?? selectedRegions[0] ?? null;
  const planTravelDate = plan?.travelDate ?? travelDate;
  const planDuration = planDurationForDays;
  const regionName = REGIONS.find((r) => r.id === planRegion)?.name ?? null;
  const companionLabel = COMPANIONS.find((c) => c.id === companion)?.label ?? null;

  // 시안 제목("하동 1박 2일 · 아이와 함께")은 고른 조건으로 만든다. 지역을 모르면 일정 이름을 쓴다.
  const tripTitle = regionName
    ? [
        planDuration != null ? `${regionName} ${formatNightsLabel(planDuration)}` : regionName,
        companionLabel,
      ]
        .filter(Boolean)
        .join(' · ')
    : (plan?.title ?? initialItineraryTitle ?? '나만의 여행 일정');
  const tripMeta = [
    planTravelDate ? formatShortTripRange(planTravelDate, planDuration) : null,
    `${stops.length}곳`,
    TRAVEL_MODE_OPTIONS.find((option) => option.id === selectedVariant?.travelMode)?.label ?? null,
  ]
    .filter(Boolean)
    .join(' · ');
  // 저장할 때처럼 이동 시간을 넣은 시각으로 견줘야 고친 날을 똑같이 가린다.
  const shownMetrics =
    selectedVariant &&
    currentMetrics(withTravelTimes(stops, routeByDay), routeByDay, selectedVariant);
  // 서버 합계가 없거나 고친 뒤라 길을 받아야 아는 동안에도 줄을 비우지 않아야 아래 목록이 위아래로 움직이지 않는다.
  const isTravelPending =
    selectedVariant?.travelMode === 'CAR' &&
    selectedVariant.metrics.totalTravelMinutes !== 0 &&
    shownMetrics?.totalTravelMinutes === null &&
    (isLoadingRoutes || isLoadingStopContents);
  // 못 구했거나 고친 뒤로 맞지 않는 지표(null)와 0분은 빼고 보여 준다.
  const metrics = shownMetrics
    ? [
        isTravelPending ? '이동 시간 계산 중' : null,
        shownMetrics.totalTravelMinutes
          ? `이동 ${formatMinutesDuration(shownMetrics.totalTravelMinutes)}`
          : null,
        shownMetrics.totalWalkingMinutes
          ? `도보 ${formatMinutesDuration(shownMetrics.totalWalkingMinutes)}`
          : null,
        shownMetrics.totalTransitCost != null
          ? `교통비 ${shownMetrics.totalTransitCost.toLocaleString('ko-KR')}원`
          : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  const adjustments = selectedVariant?.adjustments ?? [];
  const suggestionMemos = visibleSuggestions.flatMap((suggestion) => {
    const message = toSuggestionMessage(
      suggestion,
      (id) => titleByContentId[id] || basketTitles[id],
    );
    return message ? [{ suggestion, message }] : [];
  });
  // 게스트 예시 일정은 앱이 규칙으로 만들어 AI 글이 없다. 저장한 일정은 AI가 쓴 이유가 남아 있어 신고할 수 있다.
  const aiText =
    stopsSource === 'preview'
      ? ''
      : itineraryAiText(stops, [...adjustments, ...suggestionMemos.map(({ message }) => message)]);
  const reported = reportedVariants.includes(selectedVariantIndex);
  const handleReport = () => {
    if (reported) {
      reportSheet.notify(ALREADY_REPORTED_ITINERARY);
      return;
    }
    reportSheet.open({
      target: 'ITINERARY',
      content: aiText,
      question: null,
      onReported: () => setReportedVariants((prev) => [...prev, selectedVariantIndex]),
    });
  };
  const unplaced = pickStillUnplaced(selectedVariant?.unplaced ?? [], stops);

  const activeDayStops = stops.filter((stop) => stop.day === activeDay);
  const activeRoute = routeByDay[activeDay] ?? null;
  // route(카카오 실도로 거리)가 아직 없으면 좌표로 즉석 계산한 직선거리로 채운다. 잴 수 없는 구간이
  // 있으면(장소 정보를 아직 못 불러옴) 거리를 숨긴다.
  const activeDayDistance = formatDayDistance({
    routeKm: activeRoute?.totalDistanceKm ?? null,
    isRoad: activeRoute?.distanceBasis === 'ROAD',
    straightHopKms: activeRoute
      ? []
      : computeDayHops(activeDayStops, contentById).map((hop) => hop.distanceKm),
    stopCount: activeDayStops.length,
  });
  const directionsLink = buildKakaoRouteLink(
    activeDayStops
      .map((stop) => contentById[stop.contentId])
      .filter((content): content is Content => content != null)
      .map((content) => ({
        name: content.name,
        latitude: content.latitude,
        longitude: content.longitude,
      })),
  );

  const showMap = !!KAKAO_MAP_JS_KEY && hasDayWithRoute(stops);
  const heroHeight = insets.top + MAP_HEIGHT_BELOW_STATUS_BAR;
  const hasSegment = totalDays > 1;

  const topButtons = (
    <>
      <RoundIconButton icon={BACK_ICON} accessibilityLabel="뒤로 가기" onPress={handleBack} />
      {isSharing ? (
        LIQUID_GLASS ? (
          <View accessible accessibilityLabel="공유 링크 만드는 중">
            <GlassSurface
              radius={ROUND_ICON_BUTTON_SIZE / 2}
              style={GLASS_SURFACE}
              fallbackStyle={null}
            >
              <ActivityIndicator size="small" color={COLORS.ink900} />
            </GlassSurface>
          </View>
        ) : (
          <SharingIndicator accessible accessibilityLabel="공유 링크 만드는 중">
            <ActivityIndicator size="small" color={COLORS.ink900} />
          </SharingIndicator>
        )
      ) : (
        <RoundIconButton
          icon={SHARE_ICON}
          accessibilityLabel={isGuest ? '로그인하고 공유하기' : '일정 공유하기'}
          onPress={handleShare}
        />
      )}
    </>
  );

  return (
    <ScreenContainer edges={MAIN_EDGES}>
      {showMap ? (
        <Hero style={{ height: heroHeight }}>
          <ItineraryRouteMap
            variant="hero"
            heroHeight={heroHeight}
            heroCoveredTop={insets.top + APP_BAR_HEIGHT}
            heroCoveredBottom={SHEET_OVERLAP}
            stops={stops}
            contentById={contentById}
            routeByDay={routeByDay}
            totalDays={totalDays}
            selectedDay={activeDay}
            dayLabel={`${activeDay}일차`}
            dayDistanceText={null}
          />
          <HeroFade
            pointerEvents="none"
            colors={[TIMELINE_COLORS.mapFadeTop, TIMELINE_COLORS.mapFadeBottom]}
          />
        </Hero>
      ) : (
        <TopBar style={{ marginTop: insets.top }}>{topButtons}</TopBar>
      )}
      {showMap && (
        <FloatingTopBar style={{ top: insets.top }} pointerEvents="box-none">
          {topButtons}
        </FloatingTopBar>
      )}

      <Sheet $overMap={showMap}>
        <SheetClip $overMap={showMap}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            stickyHeaderIndices={hasSegment ? [1] : undefined}
            contentContainerStyle={{
              // 깃발의 누르는 영역이 위에서 잘리지 않게 한다.
              paddingTop: showMap ? 10 : aiText === '' ? 4 : 12,
              paddingHorizontal: SCREEN_SIDE_PADDING,
              paddingBottom: LIQUID_GLASS
                ? measuredScrollBottom(
                    bottomBarHeight,
                    itineraryGlassBarEstimate(insets.bottom, Platform.OS),
                    GLASS_SCROLL_EXTRA,
                  )
                : SCROLL_BOTTOM_PADDING,
            }}
          >
            <View>
              {showMap && <SheetHandle />}
              <Eyebrow>
                <Ionicons
                  name={stopsSource === 'preview' ? 'sparkles-outline' : 'git-branch-outline'}
                  size={14}
                  color={COLORS.ink500}
                />
                <EyebrowText>{formatItinerarySourceLabel(stopsSource, stops.length)}</EyebrowText>
                {aiText !== '' && (
                  <ReportFlagButton
                    label="이 일정 설명 신고하기"
                    reportedLabel="신고한 일정 설명"
                    reported={reported}
                    style={EYEBROW_FLAG}
                    onPress={handleReport}
                  />
                )}
              </Eyebrow>
              <TripTitle accessibilityRole="header">{tripTitle}</TripTitle>
              {tripMeta !== '' && <TripMeta>{tripMeta}</TripMeta>}
              {metrics !== '' && <TripMeta>{metrics}</TripMeta>}

              {variants.length > 1 && (
                <ChipRow>
                  {variants.map((variant, index) => {
                    const active = index === selectedVariantIndex;
                    return (
                      <Chip
                        key={variant.travelMode}
                        $active={active}
                        onPress={() => handleSelectVariant(index)}
                        activeOpacity={0.8}
                        hitSlop={CHIP_HIT_SLOP}
                        accessibilityRole="button"
                        // 묶음(ChipRow)은 접근성 요소가 아니라 거기 단 라벨은 읽히지 않는다 — 맥락은 버튼마다 넣는다.
                        accessibilityLabel={`이동 수단별 일정안, ${variant.label}`}
                        accessibilityState={{ selected: active }}
                      >
                        <ChipLabel $active={active}>{variant.label}</ChipLabel>
                      </Chip>
                    );
                  })}
                </ChipRow>
              )}

              {unplaced.length > 0 && (
                <Memo>
                  <MemoHead>
                    <Ionicons name="alert-circle-outline" size={16} color={COLORS.black} />
                    <MemoTitle accessibilityRole="header">일정에 넣지 못한 장소</MemoTitle>
                  </MemoHead>
                  <MemoList>
                    {unplaced.map((place) => (
                      <MemoItem key={place.contentId}>
                        <MemoBullet />
                        <MemoBody accessible>
                          <MemoTitle>{place.title}</MemoTitle>
                          <MemoText>{place.message}</MemoText>
                        </MemoBody>
                      </MemoItem>
                    ))}
                  </MemoList>
                </Memo>
              )}

              {isGuest && (
                <NoteBox>
                  <Ionicons name="information-circle-outline" size={14} color={COLORS.ink700} />
                  <NoteText>
                    지금 보시는 일정은 담아주신 콘텐츠를 기반으로 만든 예시입니다. 로그인하면 실제
                    AI 일정 생성/저장 기능을 이용할 수 있어요.
                  </NoteText>
                </NoteBox>
              )}
            </View>

            {hasSegment ? (
              <SegmentWrap>
                <ItineraryDayTabs
                  variant="segment"
                  totalDays={totalDays}
                  activeDay={activeDay}
                  stops={stops}
                  travelDate={planTravelDate}
                  onSelectDay={setSelectedDay}
                  marginTop={0}
                />
              </SegmentWrap>
            ) : (
              <View style={{ height: 16 }} />
            )}

            <DaySummaryRow>
              <DaySummaryText numberOfLines={1}>
                <DaySummaryStrong>{activeDay}일차</DaySummaryStrong>
                {` · ${activeDayStops.length}곳`}
                {activeDayDistance ? ` · ${activeDayDistance}` : ''}
              </DaySummaryText>
              {directionsLink && (
                <DirectionsLink
                  onPress={() => Linking.openURL(directionsLink)}
                  activeOpacity={0.7}
                  hitSlop={8}
                  accessibilityRole="link"
                  accessibilityLabel={`${activeDay}일차 카카오맵 길찾기`}
                >
                  <DirectionsLabel>길찾기</DirectionsLabel>
                  <Ionicons name="arrow-forward" size={12} color={COLORS.ink900} />
                </DirectionsLink>
              )}
            </DaySummaryRow>

            <ItineraryTimeline
              stops={stops}
              onChangeStops={setStops}
              contentById={contentById}
              route={activeRoute}
              activeDay={activeDay}
              // 구간 거리는 이동수단과 무관하게 항상 카카오 자동차 경로 조회 결과다(TRANSIT용 실제
              // 경로 데이터는 아직 없다) — 자동차 안일 때만 "차로"를 붙인다.
              travelMode={selectedVariant?.travelMode ?? null}
              source={selectedVariant}
              addPlaceRegionIds={selectedRegions}
              onOpenAddPlace={onOpenAddPlace}
              onPressDetail={(contentId) => navigation.navigate('ContentDetail', { contentId })}
            />

            {(adjustments.length > 0 || suggestionMemos.length > 0) && (
              <Memo accessibilityLabel="AI 메모">
                <MemoHead>
                  <Ionicons name="sparkles-outline" size={16} color={COLORS.black} />
                  <MemoTitle>AI 메모</MemoTitle>
                </MemoHead>
                <MemoList>
                  {adjustments.map((note) => (
                    <MemoItem key={note}>
                      <MemoBullet />
                      <MemoBody>
                        <MemoText>{note}</MemoText>
                      </MemoBody>
                    </MemoItem>
                  ))}
                  {suggestionMemos.map(({ suggestion, message }) => (
                    <MemoItem key={`${suggestion.dayIndex}-${suggestion.contentId}`}>
                      <MemoBullet />
                      <MemoBody>
                        <MemoText>
                          {totalDays > 1 ? `${suggestion.dayIndex}일차 · ` : ''}
                          {message}
                        </MemoText>
                        <MemoActions>
                          {suggestion.swapWithContentId && (
                            <MemoAction
                              onPress={() => handleAcceptSuggestion(suggestion)}
                              activeOpacity={0.8}
                              hitSlop={CHIP_HIT_SLOP}
                              accessibilityRole="button"
                            >
                              <Ionicons name="swap-vertical" size={14} color={COLORS.ink900} />
                              <MemoActionLabel>순서 바꾸기</MemoActionLabel>
                            </MemoAction>
                          )}
                          <MemoAction
                            onPress={() => handleRejectSuggestion(suggestion)}
                            activeOpacity={0.8}
                            hitSlop={CHIP_HIT_SLOP}
                            accessibilityRole="button"
                          >
                            <MemoActionLabel>괜찮아요</MemoActionLabel>
                          </MemoAction>
                        </MemoActions>
                      </MemoBody>
                    </MemoItem>
                  ))}
                </MemoList>
              </Memo>
            )}
          </ScrollView>
        </SheetClip>
      </Sheet>

      <ItineraryBottomBar tone="white" onHeightChange={setBottomBarHeight}>
        <ActionRow pointerEvents="box-none">
          <SaveButton
            onPress={handleSaveButtonPress}
            activeOpacity={0.85}
            disabled={saveState === 'saving' || stops.length === 0}
            $disabled={stops.length === 0}
            accessibilityRole="button"
            style={LIQUID_GLASS && stops.length > 0 ? GLASS_CTA_SHADOW : undefined}
          >
            {stops.length > 0 && saveState !== 'saving' && (
              <Ionicons
                name={saveState === 'saved' ? 'checkmark' : 'bookmark-outline'}
                size={19}
                color={COLORS.white}
              />
            )}
            <SaveLabel numberOfLines={1}>
              {stops.length === 0
                ? '저장할 장소가 없어요'
                : saveState === 'saving'
                  ? '저장 중...'
                  : saveState === 'saved'
                    ? '저장 완료'
                    : saveState === 'error'
                      ? '저장 실패 · 다시 시도'
                      : isGuest
                        ? '로그인하고 일정 저장'
                        : '일정 저장'}
            </SaveLabel>
          </SaveButton>
          {LIQUID_GLASS ? (
            <GlassPressable
              radius={26}
              tint={GLASS_STRONG_TINT}
              style={GLASS_REGENERATE_INNER}
              outerStyle={GLASS_REGENERATE_OUTER}
              fallbackStyle={null}
              fallbackActiveOpacity={0.8}
              onPress={() => setShowRegenerateModal(true)}
              disabled={saveState === 'saving'}
              accessibilityRole="button"
            >
              <Ionicons name="refresh" size={19} color={COLORS.ink900} />
              <RegenerateLabel numberOfLines={1}>다시 만들기</RegenerateLabel>
            </GlassPressable>
          ) : (
            <RegenerateButton
              onPress={() => setShowRegenerateModal(true)}
              disabled={saveState === 'saving'}
              activeOpacity={0.8}
              accessibilityRole="button"
            >
              <Ionicons name="refresh" size={19} color={COLORS.ink900} />
              <RegenerateLabel numberOfLines={1}>다시 만들기</RegenerateLabel>
            </RegenerateButton>
          )}
        </ActionRow>
      </ItineraryBottomBar>

      <ItineraryTitleModal
        visible={showSaveModal}
        initialTitle={plan?.title ?? initialItineraryTitle ?? '나만의 여행 일정'}
        isSaving={saveState === 'saving'}
        heading="여행 이름을 정해주세요"
        subtitle="나중에 '저장한 여행' 목록에서 이 이름으로 보여요"
        onConfirm={handleConfirmSave}
        onClose={() => setShowSaveModal(false)}
      />
      <ConfirmModal
        visible={showRegenerateModal}
        title="일정을 다시 만들까요?"
        message="지금 일정과 바꾼 순서는 사라지고, 담은 곳과 같은 조건으로 새로 만들어요."
        confirmLabel="다시 만들기"
        onConfirm={handleRegenerate}
        onCancel={() => setShowRegenerateModal(false)}
      />
    </ScreenContainer>
  );
}
