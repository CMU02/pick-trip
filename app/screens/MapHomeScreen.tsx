import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { type ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import styled from 'styled-components';
import { GlassPressable } from '../components/atoms/GlassPressable';
import { GlassSurface } from '../components/atoms/GlassSurface';
import { ROUND_ICON_BUTTON_SIZE, RoundIconButton } from '../components/atoms/RoundIconButton';
import { DamiChat } from '../components/dami/DamiChat';
import { HeaderSearch } from '../components/molecules/HeaderSearch';
import { MapAskDock, type MapQuestion } from '../components/molecules/MapAskDock';
import { MapSummaryCard } from '../components/molecules/MapSummaryCard';
import { CircularReveal, type RevealPhase } from '../components/organisms/CircularReveal';
import { COLORS } from '../constants/colors';
import { HOME_THEME } from '../constants/homeTheme';
import { KAKAO_MAP_JS_KEY } from '../constants/kakao';
import { APP_BAR_HEIGHT, SCREEN_SIDE_PADDING, TAB_BAR_TOTAL } from '../constants/layout';
import { REGIONS } from '../constants/regions';
import { FONT } from '../constants/typography';
import { useAppState } from '../contexts/AppStateContext';
import type { useDamiChat } from '../hooks/useDamiChat';
import { useHideWhileSearching } from '../hooks/useHideWhileSearching';
import { useKeyboardVisible } from '../hooks/useKeyboardVisible';
import { useMapContents } from '../hooks/useMapContents';
import { useToast } from '../hooks/useToast';
import { LIQUID_GLASS } from '../services/liquidGlass';
import type { IoniconName } from '../types/icon';
import { toggleButtonCenter } from '../utils/circularReveal';
import {
  buildKakaoMapHomeHtml,
  type MapHomePlace,
  parseMapHomeMessage,
} from '../utils/kakaoMapHomeHtml';
import {
  bottomAvoidsKeyboard,
  dDayLabel,
  type MapBounds,
  summarizePlaces,
  tripSpanLabel,
} from '../utils/mapHome';
import { mapChatHeight, mapHomeBottomInset } from '../utils/mapHomeMode';

const WORDMARK = require('../assets/brand/wordmark.png');

// 지도에 올릴 장소 수 상한. 목록 API는 20곳씩 주므로 최대 세 페이지까지 이어 받는다.
const MAX_PLACES = 60;
// 장소를 처음 맞출 때 위·아래에 둘 여백. 위는 앱 바(64)와 지역 알약 줄, 아래는 요약 카드와
// 추천 질문·입력창이 덮는 높이에 맞춘 대략값이다.
const FIT_PADDING_TOP = APP_BAR_HEIGHT + 72;
const FIT_PADDING_BOTTOM = 330;
// 앱 바 아래 알약 줄(위 여백 12 + 높이 36)과 대화 패널 사이까지. 패널은 이 위로 올라가지 않는다.
const PILL_ROW_SPACE = 56;
// 지도 위 상단 흐림 띠 높이(앱 바 아래로 조금 더). 시안 140px 중 상태바를 뺀 높이다.
const TOP_FADE_BELOW_STATUS = 86;

// 바탕은 투명하다 — 원형 전환 동안 원 바깥으로 아래 대시보드가 보여야 한다. 지도 바탕색은
// CircularReveal의 원 안쪽이 칠한다.
const Screen = styled(View)`
  flex: 1;
`;

const MapLayer = styled(View)`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
`;

// 카카오맵 JS 키가 없을 때(EXPO_PUBLIC_KAKAO_MAP_JS_KEY 미설정) 지도 자리 안내.
// 상세·일정 지도와 같은 문구를 쓰고, 나머지 요소(지역·요약·입력창)는 그대로 둔다.
const MapPlaceholder = styled(View)`
  position: absolute;
  top: 34%;
  left: 24px;
  right: 24px;
  align-items: center;
  gap: 8px;
`;

const MapPlaceholderText = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 18px;
  color: ${COLORS.gray500};
  text-align: center;
`;

const TopFade = styled(LinearGradient)`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
`;

// 하단 영역이 키보드를 피해 올라와도 앱 바(검색창)를 덮지 않도록 위에 그린다(토스트 z-index 50보다는 아래).
const AppBar = styled(View)`
  position: absolute;
  z-index: 1;
  left: 0;
  right: 0;
  height: ${APP_BAR_HEIGHT}px;
  padding: 0 ${SCREEN_SIDE_PADDING}px;
  flex-direction: row;
  align-items: center;
`;

// 홈 앱 바와 같이 로고를 띄워 두어, 검색이 펼쳐지면 그 자리를 덮고 로고는 숨긴다.
const Wordmark = styled(Animated.Image)`
  position: absolute;
  left: ${SCREEN_SIDE_PADDING}px;
  top: ${(APP_BAR_HEIGHT - 34) / 2}px;
  width: 117px;
  height: 34px;
`;

// 펼친 검색은 오른쪽 원형 버튼 두 개(알림·대시보드)를 가리지 않고, 시안 최대 폭을 넘지 않는다(홈과 같은 계산).
const SEARCH_MAX_WIDTH = 278;
const BAR_BUTTONS_WIDTH = (ROUND_ICON_BUTTON_SIZE + 8) * 2;

const BarActions = styled(View)`
  margin-left: auto;
  flex-direction: row;
  align-items: center;
  gap: 8px;
`;

const PillRow = styled(View)`
  position: absolute;
  left: ${SCREEN_SIDE_PADDING}px;
  right: ${SCREEN_SIDE_PADDING}px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`;

const DistrictPill = styled(View)`
  flex-shrink: 1;
  flex-direction: row;
  align-items: center;
  gap: 6px;
  padding: 8px 13px;
  border-radius: 24px;
  border-width: 1px;
  border-color: ${HOME_THEME.glassLine};
  background-color: ${HOME_THEME.glassFill};
  shadow-color: #000;
  shadow-opacity: 0.12;
  shadow-radius: 5px;
  shadow-offset: 0px 2px;
  elevation: 2;
`;

const DistrictDot = styled(View)`
  width: 6px;
  height: 6px;
  border-radius: 3px;
  background-color: ${COLORS.black};
`;

const DistrictLabel = styled(Text)`
  flex-shrink: 1;
  font-family: ${FONT.semibold};
  font-size: 13px;
  line-height: 16px;
  color: ${COLORS.black};
`;

const TripPill = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 8px;
  height: 36px;
  padding: 0 6px 0 14px;
  border-radius: 18px;
  border-width: 1px;
  border-color: ${HOME_THEME.glassLine};
  background-color: ${HOME_THEME.glassFill};
  shadow-color: #000;
  shadow-opacity: 0.08;
  shadow-radius: 14px;
  shadow-offset: 0px 4px;
  elevation: 2;
`;

const TripLabel = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 12.5px;
  color: ${COLORS.ink900};
`;

const DdayBadge = styled(View)`
  padding: 5px 9px;
  border-radius: 999px;
  background-color: ${COLORS.black};
`;

const DdayLabel = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 12px;
  color: ${COLORS.white};
`;

const MapControls = styled(View)`
  position: absolute;
  right: ${SCREEN_SIDE_PADDING}px;
  gap: 12px;
`;

const MapControlButton = styled(TouchableOpacity)`
  width: 36px;
  height: 36px;
  border-radius: 18px;
  align-items: center;
  justify-content: center;
  border-width: 1px;
  border-color: ${HOME_THEME.glassLine};
  background-color: ${HOME_THEME.mapControlBg};
  shadow-color: #000;
  shadow-opacity: 0.08;
  shadow-radius: 6px;
  shadow-offset: 0px 2px;
  elevation: 2;
`;

// 대화 중에는 위쪽을 앱 바와 알약 줄 아래에서 멈춘다(화면에서 top을 준다). 키보드가 올라오면
// 대화 패널이 그 안에서 줄어든다.
const BottomArea = styled(KeyboardAvoidingView)`
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  justify-content: flex-end;
`;

const ChatPanel = styled(View)<{ $shrink: boolean }>`
  flex-shrink: ${({ $shrink }) => ($shrink ? 1 : 0)};
  padding: 0 ${SCREEN_SIDE_PADDING}px 8px;
`;

// 지도 위 대화 카드. 답에는 사진 카드·달력까지 들어가 지도가 비치면 읽기 어려워 흰 바탕을 깐다.
// 그림자가 잘리지 않게 모서리 자르기는 안쪽(ChatClip)에서 한다.
const ChatCard = styled(View)<{ $height: number }>`
  height: ${({ $height }) => $height}px;
  flex-shrink: 1;
  border-radius: 22px;
  background-color: ${COLORS.white};
  shadow-color: #000;
  shadow-opacity: 0.12;
  shadow-radius: 24px;
  shadow-offset: 0px 8px;
  elevation: 6;
`;

const ChatClip = styled(View)`
  flex: 1;
  border-radius: 22px;
  overflow: hidden;
`;

const PanelToggle = styled(TouchableOpacity)`
  align-self: center;
  width: 36px;
  height: 36px;
  border-radius: 18px;
  margin-bottom: 8px;
  align-items: center;
  justify-content: center;
  border-width: 1px;
  border-color: ${HOME_THEME.glassLine};
  background-color: ${HOME_THEME.glassFill};
  shadow-color: #000;
  shadow-opacity: 0.1;
  shadow-radius: 14px;
  shadow-offset: 0px 4px;
  elevation: 2;
`;

// 유리(iOS 26 이상): 지도 위 알약·컨트롤·패널 토글을 유리로 그린다. 크기·여백은 지금 값과 같다.
const GLASS_DISTRICT = {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 6,
  paddingVertical: 8,
  paddingHorizontal: 13,
} as const;
const GLASS_TRIP = {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 8,
  height: 36,
  paddingLeft: 14,
  paddingRight: 6,
} as const;
const GLASS_ROUND_36 = {
  width: 36,
  height: 36,
  alignItems: 'center',
  justifyContent: 'center',
} as const;
const GLASS_PANEL_TOGGLE_OUTER = { alignSelf: 'center', marginBottom: 8 } as const;
// 유리 위 아이콘은 최소 ink700이다(지금 #777777은 지도가 비치면 흐려진다).
const MAP_CONTROL_ICON = LIQUID_GLASS ? COLORS.ink700 : HOME_THEME.mapControlIcon;

interface MapControlProps {
  icon: IoniconName;
  iconSize: number;
  accessibilityLabel: string;
  onPress: () => void;
}

// 지도 확대·축소·전체 보기 버튼 하나. 유리가 아니면 지금 버튼 그대로다.
function MapControl({ icon, iconSize, accessibilityLabel, onPress }: MapControlProps) {
  const iconNode = <Ionicons name={icon} size={iconSize} color={MAP_CONTROL_ICON} />;
  if (LIQUID_GLASS) {
    return (
      <GlassPressable
        radius={18}
        style={GLASS_ROUND_36}
        fallbackStyle={null}
        fallbackActiveOpacity={0.7}
        onPress={onPress}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
      >
        {iconNode}
      </GlassPressable>
    );
  }
  return (
    <MapControlButton
      onPress={onPress}
      activeOpacity={0.7}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
    >
      {iconNode}
    </MapControlButton>
  );
}

interface MapHomeScreenProps {
  // 원형 전환 단계. 홈 탭(MainTabNavigator)이 mapModeReducer로 정한다.
  phase: RevealPhase;
  // 대시보드로 돌아가기(대시보드 아이콘·Android 뒤로가기·VoiceOver 닫기 제스처).
  onClose: () => void;
  onRevealEnd: (phase: 'opening' | 'closing') => void;
  onSearch: (query: string) => void;
  onPressDetail: (contentId: string) => void;
  // 대시보드와 같은 담이 대화. 지도에서 나눈 말도 대시보드의 '담이 대화 이어보기'로 이어진다.
  chat: ReturnType<typeof useDamiChat>;
  onPlan: () => void;
  onBrowse: () => void;
  onOpenBasket: () => void;
}

// 홈 탭 안에서 대시보드 위에 펼치는 "지도 홈". 여행 지역의 장소를 지도에 올리고, 지도 기준으로 담이에게 묻는다.
// 질문을 보내면 지도는 그대로 두고 요약 카드 자리에서 대화를 이어 간다.
// 대시보드와는 같은 자리의 토글 버튼에서 원으로 펼쳐지고 접히며 바뀌고, 하단 탭은 그대로 남는다.
export function MapHomeScreen({
  phase,
  onClose,
  onRevealEnd,
  onSearch,
  onPressDetail,
  chat,
  onPlan,
  onBrowse,
  onOpenBasket,
}: MapHomeScreenProps) {
  const insets = useSafeAreaInsets();
  const { selectedRegions, tripDate } = useAppState();
  const { showToast, toast } = useToast(insets.top + APP_BAR_HEIGHT + 8);
  const { width, height } = useWindowDimensions();
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const { style: wordmarkStyle, a11yProps: wordmarkA11y } = useHideWhileSearching(searchOpen);
  const searchExpandedWidth = Math.min(
    width - SCREEN_SIDE_PADDING * 2 - BAR_BUTTONS_WIDTH,
    SEARCH_MAX_WIDTH,
  );
  // 닫기를 시작하면 그 뒤의 입력(질문·검색·핀)은 받지 않는다. phase는 다음 렌더에야 바뀌므로
  // 같은 틱의 연타·핀 신호를 막으려고 ref로도 바로 표시한다.
  const closingRef = useRef(false);
  const { x: revealX, y: revealY } = toggleButtonCenter(width, insets.top);
  const close = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    onClose();
  }, [onClose]);
  // 홈 탭 재탭처럼 밖에서 닫아도 검색을 접고 키보드를 내린다.
  useEffect(() => {
    if (phase !== 'closing') return;
    closingRef.current = true;
    setSearchOpen(false);
    Keyboard.dismiss();
  }, [phase]);
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        if (searchOpen) {
          setSearchOpen(false);
          return true;
        }
        close();
        return true;
      });
      return () => sub.remove();
    }, [searchOpen, close]),
  );

  // 홈 검색과 같이 그 검색어로 탐색 탭을 연다. 홈 탭의 지도는 그대로 남는다.
  const handleSearch = (query: string) => {
    if (closingRef.current) return;
    setSearchOpen(false);
    setSearchQuery('');
    onSearch(query);
  };
  const webViewRef = useRef<ComponentRef<typeof WebView>>(null);
  const [bounds, setBounds] = useState<MapBounds | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  // 하단 패널에 요약 카드 대신 대화를 보여 준다. 대화가 리셋되면(로그아웃·새 일정) 요약으로 돌아온다.
  const [chatOpen, setChatOpen] = useState(false);
  const hasChat = chat.messages.length > 0 || chat.pending;
  const showChat = chatOpen && hasChat;
  // 요약 카드·입력창은 하단 탭 위에 놓는다. 키보드가 뜨면 탭 바를 덮으므로 그 높이만큼은 덜 올린다
  // (홈 대시보드와 같은 계산 — 키보드가 탭 바보다 낮은 하드웨어 키보드 막대도 탭 바 위에 남는다).
  const bottomInset = mapHomeBottomInset({
    glass: LIQUID_GLASS,
    insetBottom: insets.bottom,
    tabBarTotal: TAB_BAR_TOTAL,
  });
  const keyboardVisible = useKeyboardVisible();
  // 하단은 질문 입력창이 띄운 키보드에만 올린다. 앱 바 검색이 띄운 키보드는 검색을 닫은 뒤
  // 내려갈 때까지 기억해 두어, 닫는 순간 하단이 한 번 튀어 오르지 않게 한다.
  const [askFocused, setAskFocused] = useState(false);
  const [searchKeyboardLingering, setSearchKeyboardLingering] = useState(false);
  useEffect(() => {
    if (searchOpen) setSearchKeyboardLingering(true);
    else if (!keyboardVisible) setSearchKeyboardLingering(false);
  }, [searchOpen, keyboardVisible]);
  const screenFocused = useIsFocused();
  const avoidKeyboard = bottomAvoidsKeyboard({
    screenFocused,
    askFocused,
    searchOpen,
    searchKeyboardLingering,
  });

  // 지원 지역끼리는 200km 넘게 떨어져 있어 한 지역만 본다. 여행 지역이 없으면 첫 지역을 보여 준다.
  const tripRegion = REGIONS.find((r) => r.id === selectedRegions[0]);
  const region = tripRegion ?? REGIONS[0];

  const { contents, isLoading, isError, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useMapContents(region.id);
  // 지도 핀은 한 번에 그린다 — 페이지를 받을 때마다 HTML을 바꾸면 지도가 다시 뜬다.
  const enoughPlaces = !hasNextPage || contents.length >= MAX_PLACES;
  useEffect(() => {
    if (!isLoading && !isError && !isFetchingNextPage && !enoughPlaces) fetchNextPage();
  }, [isLoading, isError, isFetchingNextPage, enoughPlaces, fetchNextPage]);
  const placesReady = !isLoading && !isFetchingNextPage && enoughPlaces;

  const places: MapHomePlace[] = contents.slice(0, MAX_PLACES).map((c) => ({
    id: c.id,
    name: c.name,
    category: c.category,
    latitude: c.latitude,
    longitude: c.longitude,
  }));
  const placesKey = places.map((p) => p.id).join(',');
  // 처음 맞출 때 앱 바·알약(위)과 요약 카드·입력창(아래)에 가리지 않게 여백을 둔다.
  const fitTop = insets.top + FIT_PADDING_TOP;
  // 지도는 탭 화면 아래 끝까지 깔린다(유리는 탭 바 뒤까지, 캡슐 탭 바는 시스템 버튼 위 탭 화면 끝까지).
  // 탭 바·입력창 아래에 핀이 가리지 않게 그 높이를 더한다.
  const fitBottom = FIT_PADDING_BOTTOM + bottomInset;
  // biome-ignore lint/correctness/useExhaustiveDependencies: places는 매 렌더 새 배열이라 id 목록이 바뀔 때만 HTML을 다시 만든다
  const html = useMemo(
    () =>
      KAKAO_MAP_JS_KEY
        ? buildKakaoMapHomeHtml({
            appKey: KAKAO_MAP_JS_KEY,
            places,
            fitPadding: { top: fitTop, bottom: fitBottom },
          })
        : null,
    [placesKey, fitTop, fitBottom],
  );
  const showMap = html !== null && placesReady && !isError;
  // 지역·장소 목록이 바뀌면 지도를 새로 띄우므로, 새 지도가 범위를 알려 줄 때까지 이전 범위로 세지 않는다.
  // biome-ignore lint/correctness/useExhaustiveDependencies: 지역·장소 목록이 바뀔 때만 범위를 비운다
  useEffect(() => {
    setBounds(null);
  }, [region.id, placesKey]);
  const summary = summarizePlaces(places, showMap ? bounds : null);

  const tripDday = tripDate ? dDayLabel(tripDate.startDate, new Date()) : null;
  const tripLabel = tripDate
    ? [tripRegion?.name, tripSpanLabel(tripDate.nights)].filter(Boolean).join(' ')
    : null;

  // 추천 질문은 지금 보는 지역 이름을 넣어 담이가 지도 기준으로 답하게 한다.
  const questions: MapQuestion[] = [
    { label: '이 근처 맛집', prompt: `${region.name} 맛집 추천해 줘` },
    { label: '이번 달 축제', prompt: `${region.name} 이번 달 축제 알려 줘` },
    { label: '아이랑 갈 만한 곳', prompt: `${region.name}에서 아이랑 갈 만한 곳 알려 줘` },
  ];

  const runOnMap = (call: 'zoomIn' | 'zoomOut' | 'fitAll') => {
    webViewRef.current?.injectJavaScript(`window.mapHome && window.mapHome.${call}();true;`);
  };

  const openChat = () => {
    setPanelOpen(true);
    setChatOpen(true);
  };
  const showSummary = () => {
    setPanelOpen(true);
    setChatOpen(false);
  };
  const summaryChip = { label: '지도 요약 보기', onPress: showSummary };
  const resumeChip = { label: '담이 대화 이어보기', onPress: openChat };
  const resumableChip = hasChat ? resumeChip : undefined;

  const handleSend = (text: string) => {
    if (closingRef.current) return;
    Keyboard.dismiss();
    openChat();
    chat.send(text).catch((error) => console.warn('[dami] 전송 실패', error));
  };

  const handleMessage = (data: string) => {
    if (closingRef.current) return;
    const message = parseMapHomeMessage(data);
    if (!message) return;
    if (message.type === 'bounds') setBounds(message);
    else onPressDetail(message.id);
  };

  const barTop = insets.top;
  const overlayTop = insets.top + APP_BAR_HEIGHT;

  const districtContent = (
    <>
      <DistrictDot />
      <DistrictLabel numberOfLines={1}>{region.name} 보는 중</DistrictLabel>
    </>
  );
  const tripA11yLabel = `이번 여행 ${tripLabel}${tripDday ? `, ${tripDday}` : ''}`;
  const tripContent = (
    <>
      <TripLabel>{tripLabel}</TripLabel>
      {tripDday && (
        <DdayBadge>
          <DdayLabel>{tripDday}</DdayLabel>
        </DdayBadge>
      )}
    </>
  );
  const togglePanel = () => setPanelOpen((open) => !open);
  const panelToggleLabel = `담이 ${showChat ? '대화' : '요약'} ${panelOpen ? '접기' : '펼치기'}`;
  const panelToggleIcon = (
    <Ionicons name={panelOpen ? 'chevron-down' : 'chevron-up'} size={18} color={COLORS.ink900} />
  );

  return (
    // accessibilityViewIsModal은 쓰지 않는다 — 형제인 하단 탭 바까지 VoiceOver에서 가린다.
    // 아래 대시보드는 홈 탭이 보조 기술에서 숨긴다.
    <Screen onAccessibilityEscape={close}>
      <CircularReveal
        phase={phase}
        centerX={revealX}
        centerY={revealY}
        backgroundColor={HOME_THEME.mapBg}
        onTransitionEnd={onRevealEnd}
      >
        <MapLayer>
          {showMap ? (
            <WebView
              ref={webViewRef}
              originWhitelist={['*']}
              // baseUrl은 일부러 안 준다 — utils/kakaoMapHtml.ts 상단 주석 참고.
              source={{ html }}
              onMessage={(event) => handleMessage(event.nativeEvent.data)}
              style={{ backgroundColor: HOME_THEME.mapBg }}
              accessibilityLabel={`${region.name} 지도`}
            />
          ) : !KAKAO_MAP_JS_KEY ? (
            <MapPlaceholder>
              <Ionicons name="map-outline" size={22} color={COLORS.gray400} />
              <MapPlaceholderText>
                카카오맵 키가 아직 설정되지 않았어요.{'\n'}
                EXPO_PUBLIC_KAKAO_MAP_JS_KEY를 .env에 추가해주세요.
              </MapPlaceholderText>
            </MapPlaceholder>
          ) : null}
        </MapLayer>
        <TopFade
          colors={[HOME_THEME.mapTopFade, 'rgba(255, 255, 255, 0)']}
          style={{ height: insets.top + TOP_FADE_BELOW_STATUS }}
          pointerEvents="none"
        />

        <AppBar style={{ top: barTop }}>
          <Wordmark
            source={WORDMARK}
            resizeMode="contain"
            accessible={!searchOpen}
            accessibilityRole="header"
            accessibilityLabel="PickTrip 지도"
            style={wordmarkStyle}
            {...wordmarkA11y}
          />
          <BarActions>
            <HeaderSearch
              open={searchOpen}
              onOpenChange={setSearchOpen}
              expandedWidth={searchExpandedWidth}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="장소, 지역, 축제 검색"
              onSubmit={handleSearch}
            />
            <RoundIconButton
              icon="notifications-outline"
              accessibilityLabel="알림"
              onPress={() => showToast('새 알림이 없어요')}
            />
            <RoundIconButton
              icon="grid-outline"
              accessibilityLabel="대시보드로 보기"
              onPress={close}
            />
          </BarActions>
        </AppBar>
        {toast}

        <PillRow style={{ top: overlayTop + 12 }} pointerEvents="none">
          {LIQUID_GLASS ? (
            <View
              accessible
              accessibilityLabel={`${region.name} 지도를 보는 중`}
              style={{ flexShrink: 1 }}
            >
              <GlassSurface radius={24} style={GLASS_DISTRICT} fallbackStyle={null}>
                {districtContent}
              </GlassSurface>
            </View>
          ) : (
            <DistrictPill accessible accessibilityLabel={`${region.name} 지도를 보는 중`}>
              {districtContent}
            </DistrictPill>
          )}
          {tripLabel &&
            (LIQUID_GLASS ? (
              <View accessible accessibilityLabel={tripA11yLabel}>
                <GlassSurface radius={18} style={GLASS_TRIP} fallbackStyle={null}>
                  {tripContent}
                </GlassSurface>
              </View>
            ) : (
              <TripPill accessible accessibilityLabel={tripA11yLabel}>
                {tripContent}
              </TripPill>
            ))}
        </PillRow>

        {showMap && (
          <MapControls style={{ top: overlayTop + 70 }}>
            <MapControl
              icon="scan-outline"
              iconSize={17}
              accessibilityLabel="모든 장소 보기"
              onPress={() => runOnMap('fitAll')}
            />
            <MapControl
              icon="add"
              iconSize={19}
              accessibilityLabel="지도 확대"
              onPress={() => runOnMap('zoomIn')}
            />
            <MapControl
              icon="remove"
              iconSize={19}
              accessibilityLabel="지도 축소"
              onPress={() => runOnMap('zoomOut')}
            />
          </MapControls>
        )}

        <BottomArea
          behavior="padding"
          keyboardVerticalOffset={-bottomInset}
          enabled={avoidKeyboard}
          pointerEvents="box-none"
          style={showChat ? { top: overlayTop + PILL_ROW_SPACE } : undefined}
        >
          <ChatPanel $shrink={showChat && panelOpen} pointerEvents="box-none">
            {LIQUID_GLASS ? (
              <GlassPressable
                radius={18}
                style={GLASS_ROUND_36}
                outerStyle={GLASS_PANEL_TOGGLE_OUTER}
                fallbackStyle={null}
                fallbackActiveOpacity={0.7}
                onPress={togglePanel}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={panelToggleLabel}
                accessibilityState={{ expanded: panelOpen }}
              >
                {panelToggleIcon}
              </GlassPressable>
            ) : (
              <PanelToggle
                onPress={togglePanel}
                activeOpacity={0.7}
                hitSlop={4}
                accessibilityRole="button"
                accessibilityLabel={panelToggleLabel}
                accessibilityState={{ expanded: panelOpen }}
              >
                {panelToggleIcon}
              </PanelToggle>
            )}
            {panelOpen && showChat && (
              <ChatCard $height={mapChatHeight(height)}>
                <ChatClip>
                  <DamiChat
                    chat={chat}
                    onPlan={onPlan}
                    onExplore={onBrowse}
                    onPressDetail={onPressDetail}
                    onOpenBasket={onOpenBasket}
                    compact
                  />
                </ChatClip>
              </ChatCard>
            )}
            {panelOpen && !showChat && (
              <MapSummaryCard
                summary={summary}
                hasBounds={showMap && bounds !== null}
                regionName={region.name}
                isLoading={!placesReady && !isError}
                isError={isError}
                onRetry={() => refetch()}
              />
            )}
          </ChatPanel>
          <MapAskDock
            questions={questions}
            onSend={handleSend}
            pending={chat.pending}
            leadChip={showChat ? summaryChip : resumableChip}
            bottomInset={bottomInset}
            onFocusChange={setAskFocused}
          />
        </BottomArea>
      </CircularReveal>
    </Screen>
  );
}
