import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import {
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  type LayoutChangeEvent,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';
import styled from 'styled-components';
import { GlassSurface } from '../components/atoms/GlassSurface';
import { RoundIconButton } from '../components/atoms/RoundIconButton';
import { surfaceDateAction } from '../components/dami/a2ui/surfaceRules';
import { replyHeadline } from '../components/dami/damiCardRules';
import { cardStepOf } from '../components/dami/stepButtons';
import {
  cardsDrawn,
  foldedBar,
  movingRegionName,
  spokenAloud,
} from '../components/map/conversationRules';
import { MapRoundButton } from '../components/map/MapBubbles';
import { MapChatLog } from '../components/map/MapChatLog';
import { MapChatSheet } from '../components/map/MapChatSheet';
import { MapConditionEditor } from '../components/map/MapConditionEditor';
import { MapConversation } from '../components/map/MapConversation';
import { MAP_ERROR_TITLE, MapErrorCard } from '../components/map/MapErrorCard';
import { MapFoldedBar } from '../components/map/MapFoldedBar';
import { MapPlacePeek } from '../components/map/MapPlacePeek';
import { PassThroughScroll } from '../components/map/PassThroughScroll';
import { HeaderSearch } from '../components/molecules/HeaderSearch';
import { MapAskDock, type MapChip } from '../components/molecules/MapAskDock';
import { MapSummaryCard } from '../components/molecules/MapSummaryCard';
import { CircularReveal, type RevealPhase } from '../components/organisms/CircularReveal';
import { COLORS } from '../constants/colors';
import { HOME_THEME } from '../constants/homeTheme';
import { APP_BAR_HEIGHT, SCREEN_SIDE_PADDING, TAB_BAR_TOTAL } from '../constants/layout';
import { REGIONS } from '../constants/regions';
import { FONT } from '../constants/typography';
import { useAppState } from '../contexts/AppStateContext';
import { useCurrentMissing } from '../hooks/useCurrentMissing';
import {
  activeSurfaceReply,
  type DamiChatMessage,
  lastRetryBubble,
  type useDamiChat,
} from '../hooks/useDamiChat';
import { useDamiPlaceActions } from '../hooks/useDamiPlaceActions';
import { useHideWhileSearching } from '../hooks/useHideWhileSearching';
import { announceOnIos, useIosAnnouncement } from '../hooks/useIosAnnouncement';
import { useKeyboardVisible } from '../hooks/useKeyboardVisible';
import { useMapContents } from '../hooks/useMapContents';
import { useMapHomeWebView } from '../hooks/useMapHomeWebView';
import { useToast } from '../hooks/useToast';
import { LIQUID_GLASS } from '../services/liquidGlass';
import type { Content } from '../types/content';
import { toggleButtonCenter } from '../utils/circularReveal';
import { pickedDateText } from '../utils/damiConditions';
import type { MapHomePlace } from '../utils/kakaoMapHomeHtml';
import {
  latestExchange,
  latestMapAnswer,
  mapRegionOf,
  mentionedPlaces,
  onMap,
} from '../utils/mapAnswer';
import { type ConditionChange, dateChange } from '../utils/mapConditionEdit';
import { type MapDockChip, mapDockChips } from '../utils/mapDockChips';
import { bottomAvoidsKeyboard, dDayLabel, summarizePlaces, tripSpanLabel } from '../utils/mapHome';
import { mapHomeBottomInset } from '../utils/mapHomeMode';
import {
  INITIAL_MAP_HOME,
  mapHomeReducer,
  nothingToClose,
  peekOrigin,
} from '../utils/mapHomeState';
import { findPeekPlace, peekBackLabel, peekLeftBehind } from '../utils/placePeek';
import { visibleTrip } from '../utils/tripDecided';

const WORDMARK = require('../assets/brand/wordmark.png');

// 지도에 올릴 장소 수 상한. 목록 API는 20곳씩 주므로 최대 세 페이지까지 이어 받는다.
const MAX_PLACES = 60;
// 핀을 맞출 때 앱 바와 여행 일정 알약 줄에 가리지 않게 둘 위쪽 여백.
const FIT_PADDING_TOP = APP_BAR_HEIGHT + 72;
// 대화가 높이 올라와 자리가 모자라면 앱 바 바로 아래까지 쓴다. 그때는 지도 버튼도 숨는다.
const FIT_PADDING_TOP_MIN = APP_BAR_HEIGHT + 16;
// 아래쪽은 떠 있는 내용의 높이를 재서 준다. 재기 전에는 요약 카드·추천 질문·입력창의 대략값을 쓴다.
const FIT_PADDING_BOTTOM = 330;
// 핀 아래 이름표까지 보이게 더 띄우는 만큼
const PIN_ROOM = 24;
// 앱 바와 그 아래까지 올라온 대화 사이
const BOTTOM_AREA_GAP = 8;
// 앱 바 아래 여행 일정 알약과 지도 버튼의 자리. 대화가 여기까지 올라오면 겹치지 않게 숨긴다.
const PILL_TOP = 12;
const PILL_HEIGHT = 36;
const CONTROLS_TOP = 70;
const CONTROLS_HEIGHT = 132;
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
  justify-content: flex-end;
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
  background-color: ${COLORS.coral600};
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

// 위쪽은 앱 바 아래에서 멈춘다(화면에서 top을 준다). 키보드가 올라오면 대화가 그 안에서 줄어든다.
const BottomArea = styled(KeyboardAvoidingView)`
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  justify-content: flex-end;
`;

const BottomStack = styled(View)`
  flex-shrink: 1;
`;

const SummaryToggle = styled(View)`
  align-self: center;
`;

const Panel = styled(View)`
  flex-shrink: 1;
  padding: 0 ${SCREEN_SIDE_PADDING}px;
  gap: 10px;
`;

// 크게 볼 때의 흰 바탕. 입력창·탭 바 뒤와 키보드 뒤까지 이어지도록 하단 영역 전체에 깐다.
const SheetBackdrop = styled(View)`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  border-top-left-radius: 26px;
  border-top-right-radius: 26px;
  background-color: ${COLORS.white};
  shadow-color: #000;
  shadow-opacity: 0.14;
  shadow-radius: 24px;
  shadow-offset: 0px -6px;
  elevation: 6;
`;

// 유리(iOS 26 이상): 여행 일정 알약을 유리로 그린다. 크기·여백은 지금 값과 같다.
const GLASS_TRIP = {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 8,
  height: 36,
  paddingLeft: 14,
  paddingRight: 6,
} as const;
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
  // 대화 탭의 '지도 보기'처럼 지금 대화를 펼쳐 달라는 요청. 펼친 뒤 onChatRequestHandled를 부른다.
  chatRequested: boolean;
  onChatRequestHandled: () => void;
  onNewChat: () => void;
  onPlan: () => void;
  onBrowse: () => void;
  onOpenBasket: () => void;
  onLogin: () => void;
}

const HIDDEN = { display: 'none' } as const;
const SHRINK = { flexShrink: 1 } as const;

const toHomePlace = ({
  id,
  name,
  category,
  latitude,
  longitude,
  everydayStore,
}: Content): MapHomePlace => ({
  id,
  name,
  category,
  latitude,
  longitude,
  everydayStore,
});

// 홈 탭 안에서 대시보드 위에 펼치는 "지도 홈". 여행 지역의 장소를 지도에 올리고, 지도 기준으로 담이에게 묻는다.
// 질문을 보내면 지도는 그대로 두고 요약 카드 자리에서 대화를 이어 간다. 무엇이 펼쳐져 있는지는
// mapHomeReducer가 정하고, 지도(WebView)는 그동안 한 번도 다시 뜨지 않는다.
// 대시보드와는 같은 자리의 토글 버튼에서 원으로 펼쳐지고 접히며 바뀌고, 하단 탭은 그대로 남는다.
export function MapHomeScreen({
  phase,
  onClose,
  onRevealEnd,
  onSearch,
  onPressDetail,
  chat: sharedChat,
  chatRequested,
  onChatRequestHandled,
  onNewChat,
  onPlan,
  onBrowse,
  onOpenBasket,
  onLogin,
}: MapHomeScreenProps) {
  const insets = useSafeAreaInsets();
  const app = useAppState();
  const { damiEpoch } = app;
  const { selectedRegions, tripDate } = visibleTrip(app, app.decided);
  const { showToast, toast } = useToast(insets.top + APP_BAR_HEIGHT + 8);
  const { width, height } = useWindowDimensions();
  const [home, dispatch] = useReducer(mapHomeReducer, INITIAL_MAP_HOME);
  const { searchOpen } = home;
  const setSearchOpen = useCallback((open: boolean) => dispatch({ type: 'search', open }), []);
  const [searchQuery, setSearchQuery] = useState('');
  const { style: wordmarkStyle, a11yProps: wordmarkA11y } = useHideWhileSearching(searchOpen);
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
  }, [phase, setSearchOpen]);
  // 열린 것부터 하나씩 닫고, 마지막에 대시보드로 돌아간다.
  const goBack = useCallback(() => {
    if (nothingToClose(home)) close();
    else dispatch({ type: 'back' });
  }, [home, close]);
  useFocusEffect(
    useCallback(() => {
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        goBack();
        return true;
      });
      return () => sub.remove();
    }, [goBack]),
  );

  // 홈 검색과 같이 그 검색어로 탐색 탭을 연다. 홈 탭의 지도는 그대로 남는다.
  const handleSearch = (query: string) => {
    if (closingRef.current) return;
    setSearchOpen(false);
    setSearchQuery('');
    onSearch(query);
  };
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
  // 질문을 쓰는 동안에는 답을 한 줄로 줄이고 카드를 감춰 지도와 핀이 보이게 한다.
  const typing = avoidKeyboard && keyboardVisible;

  // 달력에서 떠나는 날만 고른 동안의 날짜. 대화의 달력과 조건 고치기의 달력은 따로 고른다.
  const [askedDate, setAskedDate] = useState<string | null>(null);
  const [editedDate, setEditedDate] = useState<string | null>(null);

  // 새 일정·로그아웃으로 대화가 비거나 다른 대화를 열면 첫 화면으로 돌아간다.
  const seenEpoch = useRef(damiEpoch);
  useEffect(() => {
    if (seenEpoch.current === damiEpoch) return;
    seenEpoch.current = damiEpoch;
    dispatch({ type: 'reset' });
    // 입력창도 새로 그리므로 포커스가 풀렸다는 신호가 오지 않는다.
    setAskFocused(false);
    setAskedDate(null);
    setEditedDate(null);
  }, [damiEpoch]);

  // 위의 reset보다 뒤에 둔다. 같은 렌더에서 돌면 방금 펼친 대화가 지워진다.
  useEffect(() => {
    if (!chatRequested) return;
    Keyboard.dismiss();
    setSearchQuery('');
    dispatch({ type: 'search', open: false });
    dispatch({ type: 'openChat' });
    onChatRequestHandled();
  }, [chatRequested, onChatRequestHandled]);

  const tripRegion = REGIONS.find((r) => r.id === selectedRegions[0]);
  // 지도는 정하지 않은 지난 여행의 지역이라도 그곳에서 시작한다.
  const region = mapRegionOf(app.selectedRegions[0]);

  const { contents, isLoading, isError, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useMapContents(region.id);
  // 지도 핀은 한 번에 그린다 — 페이지를 받을 때마다 그리면 지도가 여러 번 움직인다.
  const enoughPlaces = !hasNextPage || contents.length >= MAX_PLACES;
  useEffect(() => {
    if (!isLoading && !isError && !isFetchingNextPage && !enoughPlaces) fetchNextPage();
  }, [isLoading, isError, isFetchingNextPage, enoughPlaces, fetchNextPage]);
  // 다음 페이지를 못 받아도 받은 만큼은 보여 줄 준비가 된 것이다.
  const placesReady = !isLoading && !isFetchingNextPage && (enoughPlaces || isError);
  const places: MapHomePlace[] = placesReady ? contents.slice(0, MAX_PLACES).map(toHomePlace) : [];

  const placeActions = useDamiPlaceActions(sharedChat, showToast, (text) => send(text));
  // 대시보드의 대화는 처음 물은 그대로 둔다.
  const chat = useCurrentMissing(sharedChat, placeActions.missing);
  const { messages, awaitingReply } = chat;
  const hasChat = messages.length > 0 || chat.pending;
  const view = hasChat ? home.view : 'summary';
  const exchange = useMemo(() => latestExchange(messages), [messages]);
  // 지역을 옮겨도 되는지 묻는 동안에는 지도도 옮기지 않는다.
  const moving = movingRegionName(messages.at(-1), chat, placeActions.ctx) !== null;
  // 담이가 추천한 곳. 뒤이은 답에 장소가 없으면(날짜를 묻는 등) 지도 핀은 그대로 둔다.
  const answer = useMemo(
    () => latestMapAnswer(messages, { mapRegionId: region.id, moving }),
    [messages, region.id, moving],
  );
  const mentioned = useMemo(() => mentionedPlaces(messages), [messages]);
  const lastMessage = messages.at(-1);
  // 최근 질문의 답이 추천한 곳. 지난 질문의 추천은 핀만 남고 카드는 전체 대화에 있다.
  const shownAnswer = exchange.replies.some(
    (message) => message.role === 'dami' && message.reply === answer?.reply,
  )
    ? answer
    : null;

  const drawnCards = cardsDrawn(exchange.replies, shownAnswer);

  const seenReply = useRef(answer?.reply);
  useEffect(() => {
    if (seenReply.current === answer?.reply) return;
    seenReply.current = answer?.reply;
    dispatch({ type: 'answerChanged' });
  }, [answer?.reply]);
  const wasAwaiting = useRef(awaitingReply);
  useEffect(() => {
    if (wasAwaiting.current && !awaitingReply) dispatch({ type: 'replied' });
    wasAwaiting.current = awaitingReply;
  }, [awaitingReply]);

  const place = home.peek
    ? findPeekPlace(home.peek, answer, [...contents, ...mentioned.values()])
    : null;
  // 핀으로 열었어도 추천한 곳이면 추천 카드와 같은 버튼을 둔다.
  const peekRecommended =
    answer !== null &&
    [...answer.cards, ...answer.compared].some(({ content }) => content.id === place?.content.id);
  const peekStep = peekRecommended
    ? cardStepOf(answer.reply, messages, placeActions.ctx)
    : { step: null, blocked: false };
  const seenRegion = useRef(region.id);
  // 매 렌더 돌지만 지역이 바뀐 렌더에서만 닫는다. 두면 지도가 앞 지역으로 돌아간다.
  useEffect(() => {
    const leftBehind = peekLeftBehind(place, seenRegion.current, region.id);
    seenRegion.current = region.id;
    if (leftBehind) dispatch({ type: 'closePeek' });
  });
  // 더는 모르는 장소여도 닫는다.
  const lostPeek = home.peek !== null && place === null;
  useEffect(() => {
    if (lostPeek) dispatch({ type: 'closePeek' });
  }, [lostPeek]);

  const chatOpen = view === 'chat' && !place;
  const fullOpen = chatOpen && home.chatSize === 'full';
  const foldedOpen = chatOpen && !fullOpen && (home.chatSize === 'folded' || typing);
  const conversationOpen = chatOpen && !fullOpen && !foldedOpen;
  // 간단 정보를 보는 동안에도 기다리는 답이나 도착한 답은 위 줄로 알린다.
  const replyBarShown =
    view === 'chat' && place !== null && (awaitingReply || home.replyArrivedWhilePeek);

  // 아래쪽에 떠 있는 내용(카드·칩·입력창)의 자리. 핀 여백과 위쪽 버튼을 겹치지 않게 두는 데 쓴다.
  const bottomAreaTop = insets.top + APP_BAR_HEIGHT + BOTTOM_AREA_GAP;
  const [bottomStack, setBottomStack] = useState<{ top: number; height: number } | null>(null);
  const measureBottomStack = ({ nativeEvent: { layout } }: LayoutChangeEvent) => {
    // 키보드에 밀려 올라간 자리나 지도를 덮은 전체 대화에는 핀을 맞출 일이 없다.
    if (typing || fullOpen) return;
    setBottomStack({ top: Math.round(layout.y), height: Math.round(layout.height) });
  };
  const contentTop = fullOpen
    ? bottomAreaTop
    : bottomStack
      ? bottomAreaTop + bottomStack.top
      : height;

  const mapHeld = fullOpen || typing;
  const map = useMapHomeWebView({
    regionId: region.id,
    places,
    padding: {
      top: insets.top + FIT_PADDING_TOP,
      minTop: insets.top + FIT_PADDING_TOP_MIN,
      bottom: bottomStack ? bottomStack.height + PIN_ROOM : FIT_PADDING_BOTTOM + bottomInset,
    },
    answer,
    // 지역이나 날짜를 묻는 동안에는 카드가 가려진다. 짝이 되는 카드 없이 핀만 고른 모양으로 남기지 않는다.
    selectedId: home.peek || drawnCards.length ? home.selectedAnswerId : null,
    focus:
      place && !home.peek?.fromAnswer && onMap(place.content) ? toHomePlace(place.content) : null,
    // 답을 못 받았을 때도 다시 보내기 전까지는 기다리던 모양을 지킨다.
    dimmed: view === 'chat' && (awaitingReply || lastRetryBubble(messages) !== undefined),
    canFit: !place && !mapHeld,
    held: mapHeld,
  });
  const { bounds } = map;
  const mapFailed = map.status === 'failed';
  const boundsRef = useRef(bounds);
  useEffect(() => {
    boundsRef.current = bounds;
  });
  const placesShown = placesReady && !isError;
  const controlsShown =
    map.status === 'ready' &&
    (placesShown || answer !== null) &&
    !searchOpen &&
    !typing &&
    contentTop > insets.top + APP_BAR_HEIGHT + CONTROLS_TOP + CONTROLS_HEIGHT;

  const tripDday = tripDate ? dDayLabel(tripDate.startDate, new Date()) : null;
  const tripLabel = tripDate
    ? [tripRegion?.name, tripSpanLabel(tripDate.nights)].filter(Boolean).join(' ')
    : null;

  // 지도에서 보내는 말에는 지금 보이는 범위를 실어, 담이가 "이 근처"를 그 안에서 찾게 한다.
  const send = (text: string, withMapView = true) => {
    if (closingRef.current) return;
    Keyboard.dismiss();
    dispatch({ type: 'send' });
    chat
      .send(text, { mapView: withMapView ? boundsRef.current : null })
      .catch((error) => console.warn('[dami] 전송 실패', error));
  };

  // '이대로 일정 만들기'. 미리보기는 앱이 그리므로 보낼 말이 없다.
  const previewPlan = () => {
    if (closingRef.current) return;
    Keyboard.dismiss();
    dispatch({ type: 'send' });
    chat.previewPlan();
  };

  // 바뀐 조건을 적용한 뒤 담이에게 다시 골라 달라고 한다. 지역 변경을 그만두면 묻지 않는다.
  const applyCondition = ({ actions, prompt, withMapView }: ConditionChange) => {
    dispatch({ type: 'closeEdit' });
    chat
      .applyConditions(actions)
      .then((applied) => {
        if (applied) send(prompt, withMapView);
      })
      .catch((error) => console.warn('[dami] 조건 바꾸기 실패', error));
  };

  const editingDate = home.editing === 'TRIP_DATE';
  const hasPlaces = Boolean(shownAnswer?.cards.length);
  const pickNights = (startDate: string, nights: number) => {
    if (editingDate) {
      const change = dateChange(startDate, nights, tripDate, hasPlaces);
      if (change) applyCondition(change);
      else dispatch({ type: 'closeEdit' });
      return;
    }
    const reply = activeSurfaceReply(messages);
    if (!reply) return;
    chat
      .applyParts(reply, [surfaceDateAction(startDate, nights)])
      .then((applied) => {
        if (applied) send(pickedDateText(startDate, nights));
      })
      .catch((error) => console.warn('[dami] 날짜 적용 실패', error));
  };

  const toDockChip = (chip: MapDockChip): MapChip => {
    const { label } = chip;
    switch (chip.kind) {
      case 'fill':
        return { label, prompt: chip.text };
      case 'say':
        return {
          label,
          onPress: () => send(chip.text),
          hint: '담이에게 바로 보내요',
          disabled: chat.pending,
        };
      case 'openChat':
        return { label, onPress: () => dispatch({ type: 'openChat' }) };
      case 'showSummary':
        return { label, onPress: () => dispatch({ type: 'showSummary' }) };
      case 'nights':
        return {
          label,
          onPress: () => pickNights(chip.startDate, chip.nights),
          disabled: chat.pending,
        };
      case 'condition':
        return { label, onPress: () => applyCondition(chip.change), disabled: chat.pending };
    }
  };
  const chips = mapDockChips({
    view,
    full: fullOpen,
    typing,
    awaiting: awaitingReply,
    hasChat,
    regionName: region.name,
    hasTripRegion: tripRegion !== undefined,
    peek: place && {
      name: place.content.name,
      fromAnswer: home.peek?.fromAnswer ?? false,
    },
    replyBarShown,
    editing: home.editing,
    dateDraft: editingDate ? editedDate : askedDate,
    tripDate,
    replies: exchange.replies,
    hasPlaces,
    ctx: placeActions.ctx,
  }).map(toDockChip);

  const pressPlace = (id: string) =>
    dispatch({
      type: 'pressPlace',
      id,
      fromAnswer: [...(answer?.cards ?? []), ...(answer?.compared ?? [])].some(
        ({ content }) => content.id === id,
      ),
      hasCard: drawnCards.some(({ content }) => content.id === id),
      origin: peekOrigin(id, shownAnswer, lastMessage),
    });

  const handleMapMessage = (data: string) => {
    if (closingRef.current) return;
    const message = map.receive(data);
    if (!message) return;
    // 질문이나 검색어를 쓰던 중이면 키보드만 내린다. 쓰던 글은 입력창에 남는다.
    Keyboard.dismiss();
    if (message.type === 'tap') dispatch({ type: 'tapMap' });
    else pressPlace(message.id);
  };

  // 전체 대화를 열 때 맨 위에 둘 말풍선. 긴 답의 '더 보기'로 열 때만 있다.
  const [logStart, setLogStart] = useState<DamiChatMessage | null>(null);
  const openLog = (start: DamiChatMessage | null) => {
    setLogStart(start);
    dispatch({ type: 'expand' });
  };
  const shrink = useCallback(() => dispatch({ type: 'shrink' }), []);
  const pickDate = () => dispatch({ type: 'edit', condition: 'TRIP_DATE' });

  const replyBarOf = (arrived: boolean) =>
    foldedBar({
      replies: exchange.replies,
      answer: shownAnswer,
      awaiting: awaitingReply,
      typing,
      arrived,
    });
  useIosAnnouncement(mapFailed && view === 'summary' && !place ? MAP_ERROR_TITLE : null);
  const heard = awaitingReply || moving || view !== 'chat' ? undefined : exchange.replies.at(-1);
  const headline = heard && (heard.role === 'dami' ? replyHeadline(heard) : heard).text;
  const spoken = { count: messages.length, text: headline ?? null };
  const spokenRef = useRef(spoken);
  // 매 렌더 새 객체지만 같은 말이면 아무것도 하지 않는다.
  useEffect(() => {
    const isNew = spokenAloud(spokenRef.current, spoken) !== null;
    spokenRef.current = spoken;
    // 한 줄로 줄여 보여 주는 동안에는 그 줄에 적힌 말을 읽는다. 간단 정보를 보는 중에 온 답의 줄은 다음 렌더에 뜬다.
    if (isNew && spoken.text !== null && screenFocused) {
      announceOnIos(place || foldedOpen ? replyBarOf(place !== null).text : spoken.text);
    }
  });

  const barTop = insets.top;
  const overlayTop = insets.top + APP_BAR_HEIGHT;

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

  const renderSummary = () => {
    if (mapFailed) return <MapErrorCard onRetry={map.reload} onBrowse={onBrowse} />;
    const card = (
      <MapSummaryCard
        summary={summarizePlaces(places, bounds)}
        hasBounds={bounds !== null}
        regionName={region.name}
        placeCount={places.length}
        isLoading={!placesReady && !isError}
        isError={isError}
        onRetry={() => refetch()}
        onShowAll={() => map.call('fitAll')}
      />
    );
    // 불러오는 중이거나 실패했을 때는 접을 요약이 없다.
    if (!placesShown) return card;
    return (
      <>
        <SummaryToggle>
          <MapRoundButton
            icon={home.summaryOpen ? 'chevron-down' : 'chevron-up'}
            accessibilityLabel={`담이 요약 ${home.summaryOpen ? '접기' : '펼치기'}`}
            expanded={home.summaryOpen}
            onPress={() => dispatch({ type: 'toggleSummary' })}
          />
        </SummaryToggle>
        {home.summaryOpen && card}
      </>
    );
  };

  return (
    // accessibilityViewIsModal은 쓰지 않는다 — 형제인 하단 탭 바까지 VoiceOver에서 가린다.
    // 아래 대시보드는 홈 탭이 보조 기술에서 숨긴다.
    <Screen onAccessibilityEscape={goBack}>
      <CircularReveal
        phase={phase}
        centerX={revealX}
        centerY={revealY}
        backgroundColor={HOME_THEME.mapBg}
        onTransitionEnd={onRevealEnd}
      >
        <MapLayer
          accessibilityElementsHidden={fullOpen}
          importantForAccessibility={fullOpen ? 'no-hide-descendants' : 'auto'}
        >
          {map.source ? (
            // 무엇이 펼쳐지든 지우지 않는다. 못 불러왔을 때도 뒤늦게 준비될 수 있어 남겨 둔다.
            <WebView
              key={map.webViewKey}
              ref={map.webViewRef}
              originWhitelist={['*']}
              // baseUrl은 일부러 안 준다 — utils/kakaoMapHtml.ts 상단 주석 참고.
              source={map.source}
              onMessage={(event) => handleMapMessage(event.nativeEvent.data)}
              {...map.failureProps}
              style={{ backgroundColor: HOME_THEME.mapBg }}
              accessibilityLabel={`${region.name} 지도`}
            />
          ) : (
            <MapPlaceholder>
              <Ionicons name="map-outline" size={22} color={COLORS.gray400} />
              <MapPlaceholderText>
                카카오맵 키가 아직 설정되지 않았어요.{'\n'}
                EXPO_PUBLIC_KAKAO_MAP_JS_KEY를 .env에 추가해주세요.
              </MapPlaceholderText>
            </MapPlaceholder>
          )}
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
              expandedWidth={width - SCREEN_SIDE_PADDING * 2}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="장소, 지역, 축제 검색"
              onSubmit={handleSearch}
              sideButtons={[
                <RoundIconButton
                  key="notifications"
                  icon="notifications-outline"
                  accessibilityLabel="알림"
                  onPress={() => showToast('새 알림이 없어요')}
                />,
                <RoundIconButton
                  key="dashboard"
                  icon="grid-outline"
                  accessibilityLabel="대시보드로 보기"
                  onPress={close}
                />,
              ]}
            />
          </BarActions>
        </AppBar>
        {toast}

        <PillRow style={{ top: overlayTop + PILL_TOP }} pointerEvents="none">
          {tripLabel &&
            contentTop > overlayTop + PILL_TOP + PILL_HEIGHT &&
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

        {controlsShown && (
          <MapControls style={{ top: overlayTop + CONTROLS_TOP }}>
            <MapRoundButton
              icon="scan-outline"
              accessibilityLabel="모든 장소 보기"
              onPress={() => map.call('fitAll')}
            />
            <MapRoundButton
              icon="add"
              accessibilityLabel="지도 확대"
              onPress={() => map.call('zoomIn')}
            />
            <MapRoundButton
              icon="remove"
              accessibilityLabel="지도 축소"
              onPress={() => map.call('zoomOut')}
            />
          </MapControls>
        )}

        <BottomArea
          behavior="padding"
          keyboardVerticalOffset={-bottomInset}
          enabled={avoidKeyboard}
          pointerEvents="box-none"
          style={{ top: bottomAreaTop }}
        >
          {fullOpen && <SheetBackdrop />}
          <BottomStack
            style={fullOpen && { flex: 1 }}
            pointerEvents="box-none"
            onLayout={measureBottomStack}
          >
            {/* 장소를 봤다 돌아와도 읽던 자리가 남도록 지우지 않고 감춘다. */}
            {view === 'chat' && home.chatSize === 'full' && (
              <View style={fullOpen ? { flex: 1 } : HIDDEN}>
                <MapChatSheet onShrink={shrink} waiting={chat.pending} onNewChat={onNewChat}>
                  <MapChatLog
                    chat={chat}
                    placeActions={placeActions}
                    startAt={logStart}
                    onPeek={pressPlace}
                    onSend={send}
                    onPlan={onPlan}
                    onPreviewPlan={previewPlan}
                    onBrowse={onBrowse}
                    onOpenBasket={onOpenBasket}
                    onPicked={send}
                    onPickDate={pickDate}
                    onLogin={onLogin}
                  />
                </MapChatSheet>
              </View>
            )}
            {/* 칩 줄은 위쪽 여백을 6px 갖고 있다. 어느 쪽이든 입력창 묶음과 10px 띄운다. */}
            <Panel
              style={fullOpen ? HIDDEN : { paddingBottom: chips.length > 0 ? 4 : 10 }}
              pointerEvents="box-none"
            >
              {(replyBarShown || foldedOpen) && (
                <MapFoldedBar
                  {...replyBarOf(home.replyArrivedWhilePeek)}
                  onPress={() => {
                    Keyboard.dismiss();
                    dispatch({ type: 'openChat' });
                  }}
                />
              )}
              {/* 접거나 장소를 보는 동안에도 지우지 않는다 — 달력에서 고르던 날짜 같은 부품 상태가 사라진다. */}
              {hasChat && (
                <View style={conversationOpen ? SHRINK : HIDDEN} pointerEvents="box-none">
                  <MapConversation
                    // 다른 대화를 열면 넘기던 카드와 고르던 날짜를 이어 쓰지 않는다.
                    key={damiEpoch}
                    chat={chat}
                    exchange={exchange}
                    answer={shownAnswer}
                    placeActions={placeActions}
                    visible={conversationOpen}
                    selectedId={home.selectedAnswerId}
                    editingCondition={home.editing}
                    editor={
                      home.editing && (
                        <MapConditionEditor
                          condition={home.editing}
                          companionNote={chat.companionNote}
                          mapAvailable={bounds !== null}
                          hasPlaces={hasPlaces}
                          disabled={chat.pending}
                          onApply={applyCondition}
                          onClose={() => dispatch({ type: 'closeEdit' })}
                          onDateDraft={setEditedDate}
                        />
                      )
                    }
                    onPressCondition={(condition) => dispatch({ type: 'edit', condition })}
                    onSelect={(id) => dispatch({ type: 'selectCard', id })}
                    onPeek={pressPlace}
                    onExpand={() => openLog(null)}
                    onMore={openLog}
                    onFold={() => dispatch({ type: 'fold' })}
                    onSend={send}
                    onPlan={onPlan}
                    onPreviewPlan={previewPlan}
                    onBrowse={onBrowse}
                    onOpenBasket={onOpenBasket}
                    onPicked={send}
                    onDateDraft={setAskedDate}
                    onPickDate={pickDate}
                    onLogin={onLogin}
                  />
                </View>
              )}
              {home.peek && place && (
                <View style={typing ? HIDDEN : SHRINK} pointerEvents="box-none">
                  <PassThroughScroll accessibilityLabel={`${place.content.name} 간단 정보`}>
                    <MapPlacePeek
                      place={place}
                      backLabel={peekBackLabel({
                        returnTo: home.peek.returnTo,
                        // 지난 질문의 추천이면 돌아갈 카드가 없다.
                        place: shownAnswer ? place : { number: place.number, steps: null },
                        recommendedCount: shownAnswer?.cards.length ?? 0,
                        replyBarShown,
                      })}
                      ctx={placeActions.ctx}
                      step={peekStep.step}
                      // 휴무 답에 이어 말한 뒤에는 담이가 바구니를 바꿀 수 있어, 답이 올 때까지 담고 빼지 않는다.
                      disabled={chat.pending && (peekStep.blocked || !awaitingReply)}
                      onToggle={placeActions.toggleCard}
                      onSwap={placeActions.swap}
                      onPressDetail={onPressDetail}
                      onStep={(id) => dispatch({ type: 'stepPlace', id })}
                      onClose={() => dispatch({ type: 'closePeek' })}
                    />
                  </PassThroughScroll>
                </View>
              )}
              {view === 'summary' && !place && !typing && renderSummary()}
            </Panel>
            <MapAskDock
              // 로그아웃하면 쓰던 글도 비운다.
              key={damiEpoch}
              chips={chips}
              onSend={send}
              pending={chat.pending}
              awaiting={awaitingReply}
              bottomInset={bottomInset}
              onFocusChange={setAskFocused}
            />
          </BottomStack>
        </BottomArea>
      </CircularReveal>
    </Screen>
  );
}
