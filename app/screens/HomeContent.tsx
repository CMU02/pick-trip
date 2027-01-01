import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useIsFocused } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { GlassBottomFade } from '../components/atoms/GlassBottomFade';
import { PlacePhoto } from '../components/atoms/PlacePhoto';
import { RoundIconButton } from '../components/atoms/RoundIconButton';
import { DamiChat } from '../components/dami/DamiChat';
import { HomeDock } from '../components/dami/HomeDock';
import { NewTalkButton } from '../components/dami/TalkHeadButtons';
import { FloatingAppBar } from '../components/molecules/FloatingAppBar';
import { HeaderSearch } from '../components/molecules/HeaderSearch';
import { CATEGORIES } from '../constants/categories';
import { COLORS } from '../constants/colors';
import { HOME_THEME } from '../constants/homeTheme';
import {
  APP_BAR_HEIGHT,
  HOME_WORDMARK_HEIGHT,
  HOME_WORDMARK_WIDTH,
  SCREEN_SIDE_PADDING,
  TAB_BAR_TOTAL,
} from '../constants/layout';
import { REGIONS } from '../constants/regions';
import { WORD_WRAP } from '../constants/textWrap';
import { FONT } from '../constants/typography';
import { useContents } from '../hooks/useContents';
import type { useDamiChat } from '../hooks/useDamiChat';
import { useHideWhileSearching } from '../hooks/useHideWhileSearching';
import { useKeyboardHeight } from '../hooks/useKeyboardHeight';
import { useToast } from '../hooks/useToast';
import { useTopFade } from '../hooks/useTopFade';
import { LIQUID_GLASS } from '../services/liquidGlass';
import {
  floatingDockBottom,
  floatingDockScrollBottom,
  glassTopContentInset,
} from '../utils/glassLayout';
import { shuffle } from '../utils/shuffle';

const WORDMARK = require('../assets/brand/wordmark.png');

interface HomeContentProps {
  selectedRegions: string[];
  selectedIds: string[];
  onBrowse: () => void;
  // 헤더 검색에서 검색어를 제출하면 탐색 화면을 그 검색어로 연다.
  onSearch: (query: string) => void;
  // 헤더의 지도 버튼: 지도 홈을 연다.
  onOpenMap: () => void;
  // 홈 탭이 지도 홈을 위에 덮고 있는지. 덮인 동안은 키보드·뒤로가기·자동 넘김에 반응하지 않는다
  // — 지도 입력창의 키보드에 대시보드가 다시 그려지거나, 뒤로가기를 가로채지 않게 한다.
  covered?: boolean;
  onPressDetail: (contentId: string) => void;
  onOpenBasket: () => void;
  // 지역 바로가기를 누르면 그 지역 하나로 선택을 바꾼다(단일 선택).
  onSelectRegion: (regionId: string) => void;
  // 홈 화면 수준에서 한 번만 만든 대화 상태. 홈 본문으로 돌아가도 대화가 남는다.
  chat: ReturnType<typeof useDamiChat>;
  // 채팅 머리의 '새 대화'. 대화가 비면 홈 본문으로 돌아온다.
  onNewChat: () => void;
  onPlan: () => void;
}

const SLIDE_HEIGHT = 320;
// 슬라이드 아래쪽 지역·이름·두 줄 소개가 차지하는 높이
const SLIDE_TEXT_AREA_HEIGHT = 124;
const SLIDE_COUNT = 6;
// 시안: 5초마다 다음 사진으로 넘기고, 손대면 멈춘다.
const AUTOPLAY_MS = 5000;
// 선호 지역이 없는 새 사용자도 캐러셀이 비지 않게 지원 지역 전체로 조회한다.
const ALL_REGION_IDS = REGIONS.map((r) => r.id);

const Screen = styled(KeyboardAvoidingView)`
  flex: 1;
  background-color: ${COLORS.white};
`;

const AppBar = styled(View)<{ $topInset: number }>`
  height: ${({ $topInset }) => $topInset + APP_BAR_HEIGHT}px;
  padding: ${({ $topInset }) => $topInset}px ${SCREEN_SIDE_PADDING}px 0;
  flex-direction: row;
  align-items: center;
  background-color: ${LIQUID_GLASS ? 'transparent' : COLORS.white};
`;

// 유리 화면은 앱 바가 상단 안전 영역 아래에 떠 있으므로(FloatingAppBar) 앱 바 자체는 인셋을 갖지 않는다.
const GLASS_BAR_INSET = 0;

// 시안 로고(심볼 + 워드마크)를 그대로 쓴 그림. 앱에 SVG 렌더러가 없어 PNG로 넣었다.
const Wordmark = styled(Animated.Image)`
  position: absolute;
  left: ${SCREEN_SIDE_PADDING}px;
  width: ${HOME_WORDMARK_WIDTH}px;
  height: ${HOME_WORDMARK_HEIGHT}px;
`;

const BarActions = styled(View)`
  margin-left: auto;
  flex-direction: row;
  align-items: center;
  gap: 8px;
`;

const ChatHead = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 6px;
  margin-left: -8px;
`;

const ChatBack = styled(TouchableOpacity)`
  width: 40px;
  height: 40px;
  border-radius: 20px;
  align-items: center;
  justify-content: center;
`;

const ChatTitle = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 17px;
  line-height: 24px;
  letter-spacing: -0.2px;
  color: ${COLORS.black};
`;

const Body = styled(ScrollView)`
  flex: 1;
`;

const Headline = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.bold};
  font-size: 26px;
  line-height: 34px;
  letter-spacing: -0.4px;
  color: ${COLORS.black};
`;

const Section = styled(View)`
  margin-top: 26px;
`;

const SectionHead = styled(View)`
  flex-direction: row;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 12px;
  padding-horizontal: ${SCREEN_SIDE_PADDING}px;
`;

const SectionTitle = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 17px;
  line-height: 24px;
  letter-spacing: -0.2px;
  color: ${COLORS.black};
`;

const SectionMeta = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;

const PhotoShade = styled(LinearGradient)`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
`;

// 사진 위 유리 알약 태그
const GlassTag = styled(View)`
  position: absolute;
  top: 8px;
  left: 8px;
  max-width: 90%;
  height: 22px;
  padding-horizontal: 8px;
  border-radius: 11px;
  justify-content: center;
  border-width: 1px;
  border-color: ${HOME_THEME.glassLine};
  background-color: ${COLORS.glass};
`;

const GlassTagLabel = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 11px;
  color: ${COLORS.ink900};
`;

const PhotoFill = styled(Image)`
  width: 100%;
  height: 100%;
`;

// --- 이번 주 가볼 만한 곳 ---

const Slide = styled(TouchableOpacity)<{ $width: number }>`
  width: ${({ $width }) => $width}px;
  height: ${SLIDE_HEIGHT}px;
  background-color: ${COLORS.bgSoft};
`;

const SlideTag = styled(GlassTag)`
  top: 14px;
  left: 14px;
`;

const SlideText = styled(View)`
  position: absolute;
  left: 18px;
  right: 18px;
  bottom: 20px;
`;

// 분류 그림은 바탕이 옅어 어두운 글자를 쓴다.
const slideTextColor = ({ $dark }: { $dark: boolean }) => ($dark ? COLORS.ink900 : COLORS.white);

const SlideRegion = styled(Text)<{ $dark: boolean }>`
  font-family: ${FONT.medium};
  font-size: 13px;
  line-height: 18px;
  color: ${slideTextColor};
  opacity: 0.82;
`;

const SlideName = styled(Text)<{ $dark: boolean }>`
  margin-top: 2px;
  font-family: ${FONT.bold};
  font-size: 28px;
  line-height: 36px;
  letter-spacing: -0.4px;
  color: ${slideTextColor};
`;

const SlideIntro = styled(Text).attrs(WORD_WRAP)<{ $dark: boolean }>`
  margin-top: 4px;
  font-family: ${FONT.regular};
  font-size: 15px;
  line-height: 22px;
  color: ${slideTextColor};
  opacity: 0.9;
`;

const Dots = styled(View)`
  flex-direction: row;
  justify-content: center;
  gap: 6px;
  margin-top: 12px;
`;

const Dot = styled(TouchableOpacity)<{ $active: boolean }>`
  width: ${({ $active }) => ($active ? 18 : 6)}px;
  height: 6px;
  border-radius: 3px;
  background-color: ${({ $active }) => ($active ? COLORS.coral500 : COLORS.lineStrong)};
`;

// --- 지역 바로가기 ---

const RegionGrid = styled(View)`
  flex-direction: row;
  gap: 8px;
  padding-horizontal: ${SCREEN_SIDE_PADDING}px;
`;

const RegionCard = styled(TouchableOpacity)`
  flex: 1;
  height: 140px;
  border-radius: 18px;
  overflow: hidden;
  background-color: ${COLORS.bgSoft};
`;

const RegionName = styled(Text)`
  position: absolute;
  left: 12px;
  bottom: 10px;
  font-family: ${FONT.semibold};
  font-size: 15px;
  line-height: 21px;
  color: ${COLORS.white};
`;

export function HomeContent({
  selectedRegions,
  selectedIds,
  onBrowse,
  onSearch,
  onOpenMap,
  covered = false,
  onPressDetail,
  onOpenBasket,
  onSelectRegion,
  chat,
  onNewChat,
  onPlan,
}: HomeContentProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // 유리 화면에서 본문 위에 떠 있는 앱 바·입력창의 실제 높이. 첫 측정 전에는 기본값을 쓴다.
  const [barHeight, setBarHeight] = useState(APP_BAR_HEIGHT);
  const [dockHeight, setDockHeight] = useState(0);
  const isFocused = useIsFocused();
  // 유리 화면에서만, 홈이 보일 때만 키보드를 듣는다. 다른 탭·화면의 키보드에 홈이 다시 그려지지 않게 한다.
  const keyboardHeight = useKeyboardHeight(LIQUID_GLASS && isFocused && !covered);
  // 지금처럼 어느 입력창의 키보드든 입력창 묶음이 키보드 바로 위로 따라 올라온다.
  const dockBottom = floatingDockBottom({
    keyboardHeight,
    followKeyboard: true,
    insetBottom: insets.bottom,
  });
  const barTopInset = LIQUID_GLASS ? GLASS_BAR_INSET : insets.top;
  const reduceMotion = useReducedMotion();
  const [slideIndex, setSlideIndex] = useState(0);
  const sliderRef = useRef<ScrollViewInstance>(null);
  const [autoplay, setAutoplay] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const { showToast, toast } = useToast(insets.top + APP_BAR_HEIGHT + 8);
  const { style: wordmarkStyle, a11yProps: wordmarkA11y } = useHideWhileSearching(searchOpen);

  const handleSearch = (query: string) => {
    setSearchOpen(false);
    setSearchQuery('');
    onSearch(query);
  };
  // 보내거나 칩을 누르면 같은 화면 안에서 채팅으로 바뀐다. 대화가 리셋되면(로그아웃·새 일정) 홈 본문으로 돌아온다.
  const [chatOpen, setChatOpen] = useState(false);
  const showChat = chatOpen && (chat.messages.length > 0 || chat.pending);
  // 홈 본문과 채팅은 서로 다른 스크롤이라 바뀌면 맨 위에서 다시 시작한다.
  const topFade = useTopFade(showChat);
  // 지도가 덮이면 펼친 검색을 접고 키보드를 내린다. 남아 있으면 지도 입력창이 그 키보드 위로 뜬다.
  // 채팅 모드도 풀어 둔다. 지도는 헤더 버튼으로도, 대화 탭의 '지도 보기'로도 열린다.
  useEffect(() => {
    if (!covered) return;
    setSearchOpen(false);
    setChatOpen(false);
    Keyboard.dismiss();
  }, [covered]);
  // 새 대화를 시작하거나 지난 대화를 열면 홈 본문으로 돌아온다. 남겨 두면 다른 곳에서 말이 붙는 순간
  // 대시보드가 저절로 채팅이 된다. 보내기는 세대를 바꾸지 않아 첫 말에는 닫히지 않는다.
  const seenEpoch = useRef(chat.epoch);
  useEffect(() => {
    if (seenEpoch.current === chat.epoch) return;
    seenEpoch.current = chat.epoch;
    setChatOpen(false);
  }, [chat.epoch]);

  // 안드로이드 뒤로 가기도 ‹와 같이 홈 본문으로 돌아가고, 본문에서는 펼친 검색을 먼저 접는다.
  // 홈 탭이 보일 때만 가로챈다.
  useFocusEffect(
    useCallback(() => {
      if ((!showChat && !searchOpen) || covered) return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        if (showChat) setChatOpen(false);
        else setSearchOpen(false);
        return true;
      });
      return () => subscription.remove();
    }, [showChat, searchOpen, covered]),
  );

  const resumeChat = () => {
    setSearchOpen(false);
    setChatOpen(true);
  };
  // 동의를 거절하면 홈 본문에 그대로 있도록, 화면은 보낼 때에만 바꾼다.
  const send = (text: string) =>
    chat.send(text, {
      onStart: () => {
        // 펼친 검색창이 채팅에서 돌아왔을 때 다시 열리지 않도록 접는다.
        setSearchOpen(false);
        setSearchQuery('');
        setChatOpen(true);
      },
    });

  const { contents } = useContents(selectedRegions.length > 0 ? selectedRegions : ALL_REGION_IDS);

  // 지역 선택이 바뀔 때마다(같은 지역을 다시 골라도) 추천 콘텐츠를 새로 섞는다.
  // contents는 useContents 안에서 매 렌더마다 새 배열로 만들어지므로, 그 자체를 의존성으로
  // 쓰면 렌더될 때마다 섞여서 스크롤 중에도 순서가 계속 바뀐다 — id 목록을 문자열로 묶어 비교한다.
  const contentIdsKey = contents.map((c) => c.id).join(',');
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const selectedRegionsKey = selectedRegions.join(',');
  const prevSelectedRegionsKey = useRef<string | null>(null);
  useEffect(() => {
    if (prevSelectedRegionsKey.current !== selectedRegionsKey) {
      prevSelectedRegionsKey.current = selectedRegionsKey;
      setShuffleSeed((seed) => seed + 1);
    }
  }, [selectedRegionsKey]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: contentIdsKey/shuffleSeed가 바뀔 때만 다시 섞으면 되고, contents 참조 자체는 매 렌더 새로 생겨 의존성에서 뺀다
  const shuffledContents = useMemo(() => shuffle(contents), [contentIdsKey, shuffleSeed]);
  const candidates = shuffledContents.filter(
    (c) => !c.everydayStore && !selectedIds.includes(c.id),
  );
  // 첫 화면의 큰 칸이라 사진 있는 곳부터 채운다.
  const slides = [
    ...candidates.filter((c) => c.imageUrl),
    ...candidates.filter((c) => !c.imageUrl),
  ].slice(0, SLIDE_COUNT);
  // 담기로 슬라이드 수가 줄어도 번호가 범위를 넘지 않게 한다.
  const currentSlide = Math.min(slideIndex, slides.length - 1);

  // 채팅으로 바뀌거나 목록이 비면 슬라이더가 내려갔다가 첫 사진(x=0)으로 다시 뜬다.
  // 번호·점도 첫 사진에 맞춰 둔다.
  const sliderMounted = !showChat && slides.length > 0;
  useEffect(() => {
    if (!sliderMounted) setSlideIndex(0);
  }, [sliderMounted]);

  const goToSlide = (index: number) => {
    sliderRef.current?.scrollTo({ x: index * width, animated: true });
    setSlideIndex(index);
  };

  // 화면을 보고 있고 채팅·검색 중이 아닐 때만 자동으로 넘긴다.
  const canAutoplay =
    autoplay && !covered && !reduceMotion && !showChat && !searchOpen && slides.length > 1;
  const goToSlideRef = useRef(goToSlide);
  goToSlideRef.current = goToSlide;
  const nextSlideRef = useRef(0);
  nextSlideRef.current = slides.length > 0 ? (currentSlide + 1) % slides.length : 0;
  useFocusEffect(
    useCallback(() => {
      if (!canAutoplay) return;
      const timer = setInterval(() => goToSlideRef.current(nextSlideRef.current), AUTOPLAY_MS);
      return () => clearInterval(timer);
    }, [canAutoplay]),
  );

  return (
    // 입력창이 키보드에 가리지 않게 올린다. 키보드가 탭 바를 덮으므로 그 높이만큼은 덜 올린다.
    // 유리 화면은 입력창을 키보드 높이로 직접 띄우므로 회피를 끈다.
    <Screen
      behavior="padding"
      keyboardVerticalOffset={-TAB_BAR_TOTAL}
      enabled={!LIQUID_GLASS && !covered}
    >
      {/* 앱 바는 JSX에서 본문보다 앞에 둔다. 유리일 때 본문 위에 떠도 VoiceOver가 먼저 읽는다. */}
      <FloatingAppBar scrolled={topFade.scrolled} onBarHeight={setBarHeight}>
        {/* 유리일 때 앱 바의 빈 곳은 터치를 본문으로 넘겨 거기서 시작한 드래그로도 스크롤된다. */}
        <AppBar $topInset={barTopInset} pointerEvents={LIQUID_GLASS ? 'box-none' : undefined}>
          {showChat ? (
            <>
              <ChatHead>
                <ChatBack
                  onPress={() => setChatOpen(false)}
                  accessibilityRole="button"
                  accessibilityLabel="홈으로 돌아가기"
                  activeOpacity={0.6}
                >
                  <Ionicons
                    name={Platform.OS === 'android' ? 'arrow-back' : 'chevron-back'}
                    size={22}
                    color={COLORS.black}
                  />
                </ChatBack>
                <ChatTitle accessibilityRole="header">담이</ChatTitle>
              </ChatHead>
              <BarActions>
                <NewTalkButton waiting={chat.pending} onPress={onNewChat} />
              </BarActions>
            </>
          ) : (
            <>
              <Wordmark
                source={WORDMARK}
                resizeMode="contain"
                accessible={!searchOpen}
                accessibilityRole="header"
                accessibilityLabel="PickTrip"
                style={[
                  { top: barTopInset + (APP_BAR_HEIGHT - HOME_WORDMARK_HEIGHT) / 2 },
                  wordmarkStyle,
                ]}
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
                      key="map"
                      icon="map-outline"
                      accessibilityLabel="지도로 보기"
                      onPress={onOpenMap}
                    />,
                  ]}
                />
              </BarActions>
            </>
          )}
        </AppBar>
      </FloatingAppBar>
      {toast}

      {showChat ? (
        <DamiChat
          chat={chat}
          onPlan={onPlan}
          onExplore={onBrowse}
          onPressDetail={onPressDetail}
          onOpenBasket={onOpenBasket}
          topInset={LIQUID_GLASS ? insets.top + barHeight : undefined}
          scrollProps={topFade.scrollProps}
          bottomInset={
            LIQUID_GLASS ? floatingDockScrollBottom(dockHeight, dockBottom, 32) : undefined
          }
        />
      ) : (
        <Body
          {...topFade.scrollProps}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={
            LIQUID_GLASS
              ? {
                  paddingTop: glassTopContentInset(insets.top, barHeight, 6),
                  paddingBottom: floatingDockScrollBottom(dockHeight, dockBottom, 24),
                }
              : { paddingTop: 6, paddingBottom: 24 }
          }
        >
          <View style={{ paddingHorizontal: SCREEN_SIDE_PADDING }}>
            <Headline accessibilityRole="header">어떤 여행을 떠날까요?</Headline>
          </View>

          {slides.length > 0 && (
            <Section>
              <SectionHead>
                <SectionTitle accessibilityRole="header">이번 주 가볼 만한 곳</SectionTitle>
                <SectionMeta>
                  {currentSlide + 1} / {slides.length}
                </SectionMeta>
              </SectionHead>
              <ScrollView
                ref={sliderRef}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onScrollBeginDrag={() => setAutoplay(false)}
                onMomentumScrollEnd={(event) =>
                  setSlideIndex(Math.round(event.nativeEvent.contentOffset.x / width))
                }
              >
                {slides.map((item, index) => {
                  const category = CATEGORIES.find((c) => c.id === item.category);
                  const region = REGIONS.find((r) => r.id === item.regionId);
                  return (
                    <Slide
                      key={item.id}
                      $width={width}
                      onPress={() => onPressDetail(item.id)}
                      activeOpacity={0.9}
                      accessibilityRole="button"
                      accessibilityLabel={`${index + 1} / ${slides.length}: ${item.name}`}
                    >
                      <PlacePhoto
                        uri={item.imageUrl}
                        category={item.category}
                        width={width}
                        height={SLIDE_HEIGHT}
                        placeholderBottomInset={SLIDE_TEXT_AREA_HEIGHT}
                      >
                        {(isPlaceholder) => (
                          <>
                            {!isPlaceholder && (
                              <PhotoShade
                                colors={['rgba(0, 0, 0, 0)', HOME_THEME.slideShade]}
                                locations={[0.38, 1]}
                              />
                            )}
                            {category && (
                              <SlideTag>
                                <GlassTagLabel>{category.label}</GlassTagLabel>
                              </SlideTag>
                            )}
                            <SlideText>
                              {region && (
                                <SlideRegion $dark={isPlaceholder}>{region.name}</SlideRegion>
                              )}
                              <SlideName $dark={isPlaceholder} numberOfLines={1}>
                                {item.name}
                              </SlideName>
                              {item.summary ? (
                                <SlideIntro $dark={isPlaceholder} numberOfLines={2}>
                                  {item.summary}
                                </SlideIntro>
                              ) : null}
                            </SlideText>
                          </>
                        )}
                      </PlacePhoto>
                    </Slide>
                  );
                })}
              </ScrollView>
              <Dots>
                {slides.map((item, index) => (
                  <Dot
                    key={item.id}
                    $active={index === currentSlide}
                    onPress={() => {
                      setAutoplay(false);
                      goToSlide(index);
                    }}
                    // 옆 점과 겹치지 않게 가로는 간격(6)의 절반만 넓힌다.
                    hitSlop={{ top: 16, bottom: 16, left: 3, right: 3 }}
                    accessibilityRole="button"
                    accessibilityLabel={`${index + 1}번째 사진 보기`}
                    accessibilityState={{ selected: index === currentSlide }}
                  />
                ))}
              </Dots>
            </Section>
          )}

          <Section>
            <SectionHead>
              <SectionTitle accessibilityRole="header">지역 바로가기</SectionTitle>
              <SectionMeta>경상도 소도시</SectionMeta>
            </SectionHead>
            <RegionGrid>
              {REGIONS.map((region) => (
                <RegionCard
                  key={region.id}
                  onPress={() => {
                    onSelectRegion(region.id);
                    onBrowse();
                  }}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel={`${region.name} 둘러보기`}
                >
                  <PhotoFill source={{ uri: region.imageUrl }} resizeMode="cover" />
                  <PhotoShade
                    colors={['rgba(0, 0, 0, 0)', COLORS.photoShade]}
                    locations={[0.45, 1]}
                  />
                  <GlassTag>
                    <GlassTagLabel numberOfLines={1}>{region.tags.join('·')}</GlassTagLabel>
                  </GlassTag>
                  <RegionName>{region.name}</RegionName>
                </RegionCard>
              ))}
            </RegionGrid>
          </Section>
        </Body>
      )}
      {LIQUID_GLASS && <GlassBottomFade height={dockBottom + dockHeight} />}
      <HomeDock
        pending={chat.pending}
        onSend={send}
        showExamples={!showChat}
        onResume={!showChat && chat.messages.length > 0 ? resumeChat : undefined}
        floatingBottom={LIQUID_GLASS ? dockBottom : undefined}
        paused={covered}
        onHeightChange={setDockHeight}
      />
    </Screen>
  );
}
