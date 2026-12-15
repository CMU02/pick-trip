import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BackHandler,
  Image,
  KeyboardAvoidingView,
  ScrollView,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { ROUND_ICON_BUTTON_SIZE, RoundIconButton } from '../components/atoms/RoundIconButton';
import { DamiChat } from '../components/dami/DamiChat';
import { HomeDock } from '../components/dami/HomeDock';
import { HeaderSearch } from '../components/molecules/HeaderSearch';
import { CATEGORIES } from '../constants/categories';
import { COLORS } from '../constants/colors';
import { APP_BAR_HEIGHT, SCREEN_SIDE_PADDING, TAB_BAR_TOTAL } from '../constants/layout';
import { REGIONS } from '../constants/regions';
import { FONT } from '../constants/typography';
import { useContents } from '../hooks/useContents';
import { useCurrentUser } from '../hooks/useCurrentUser';
import type { useDamiChat } from '../hooks/useDamiChat';
import { useHideWhileSearching } from '../hooks/useHideWhileSearching';
import { useToast } from '../hooks/useToast';
import { shuffle } from '../utils/shuffle';

const WORDMARK = require('../assets/brand/wordmark.png');

interface HomeContentProps {
  isGuest: boolean;
  selectedRegions: string[];
  selectedIds: string[];
  onBrowse: () => void;
  // 헤더 검색에서 검색어를 제출하면 탐색 화면을 그 검색어로 연다.
  onSearch: (query: string) => void;
  onPressDetail: (contentId: string) => void;
  onOpenBasket: () => void;
  // 지역 바로가기를 누르면 그 지역 하나로 선택을 바꾼다(단일 선택).
  onSelectRegion: (regionId: string) => void;
  // 홈 화면 수준에서 한 번만 만든 대화 상태. 홈 본문으로 돌아가도 대화가 남는다.
  chat: ReturnType<typeof useDamiChat>;
  onPlan: () => void;
}

const SIDE_PADDING = 20;
const SLIDE_HEIGHT = 320;
const SLIDE_COUNT = 6;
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
  background-color: ${COLORS.white};
`;

// 시안 로고(심볼 + 워드마크)를 그대로 쓴 그림. 앱에 SVG 렌더러가 없어 PNG로 넣었다.
const Wordmark = styled(Animated.Image)`
  position: absolute;
  left: ${SCREEN_SIDE_PADDING}px;
  width: 117px;
  height: 34px;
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
  gap: 2px;
  margin-left: -8px;
`;

const ChatTitle = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 17px;
  color: ${COLORS.gray900};
`;

const Body = styled(ScrollView)`
  flex: 1;
`;

const Greeting = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 14px;
  color: ${COLORS.gray500};
  margin-bottom: 4px;
`;

const Headline = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 26px;
  line-height: 34px;
  letter-spacing: -0.4px;
  color: ${COLORS.gray900};
`;

const Section = styled(View)`
  margin-top: 26px;
`;

const SectionHead = styled(View)`
  flex-direction: row;
  align-items: baseline;
  justify-content: space-between;
  margin-bottom: 12px;
  padding-horizontal: ${SIDE_PADDING}px;
`;

const SectionTitle = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 17px;
  letter-spacing: -0.2px;
  color: ${COLORS.gray900};
`;

const SectionMeta = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  color: ${COLORS.gray400};
`;

const PhotoShade = styled(LinearGradient)`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
`;

const GlassTag = styled(View)`
  position: absolute;
  top: 10px;
  left: 10px;
  max-width: 90%;
  height: 22px;
  padding-horizontal: 8px;
  border-radius: 11px;
  justify-content: center;
  background-color: ${COLORS.glass};
`;

const GlassTagLabel = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 11px;
  color: ${COLORS.gray900};
`;

const PhotoFill = styled(Image)`
  width: 100%;
  height: 100%;
`;

// --- 이번 주 가볼 만한 곳 ---

const Slide = styled(TouchableOpacity)<{ $width: number }>`
  width: ${({ $width }) => $width}px;
  height: ${SLIDE_HEIGHT}px;
  background-color: ${COLORS.gray100};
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

const SlideRegion = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 13px;
  color: ${COLORS.white};
  opacity: 0.85;
`;

const SlideName = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 28px;
  line-height: 36px;
  letter-spacing: -0.4px;
  color: ${COLORS.white};
`;

const SlideIntro = styled(Text)`
  margin-top: 4px;
  font-family: ${FONT.regular};
  font-size: 15px;
  line-height: 22px;
  color: ${COLORS.white};
  opacity: 0.9;
`;

const Dots = styled(View)`
  flex-direction: row;
  justify-content: center;
  gap: 6px;
  margin-top: 12px;
`;

const Dot = styled(View)<{ $active: boolean }>`
  width: ${({ $active }) => ($active ? 18 : 6)}px;
  height: 6px;
  border-radius: 3px;
  background-color: ${({ $active }) => ($active ? COLORS.gray900 : COLORS.gray300)};
`;

// --- 지역 바로가기 ---

const RegionGrid = styled(View)`
  flex-direction: row;
  gap: 8px;
  padding-horizontal: ${SIDE_PADDING}px;
`;

const RegionCard = styled(TouchableOpacity)`
  flex: 1;
  height: 140px;
  border-radius: 18px;
  overflow: hidden;
  background-color: ${COLORS.gray100};
`;

const RegionName = styled(Text)`
  position: absolute;
  left: 12px;
  bottom: 10px;
  font-family: ${FONT.semibold};
  font-size: 15px;
  color: ${COLORS.white};
`;

export function HomeContent({
  isGuest,
  selectedRegions,
  selectedIds,
  onBrowse,
  onSearch,
  onPressDetail,
  onOpenBasket,
  onSelectRegion,
  chat,
  onPlan,
}: HomeContentProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [slideIndex, setSlideIndex] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const { showToast, toast } = useToast(insets.top + APP_BAR_HEIGHT + 8);
  const { style: wordmarkStyle, a11yProps: wordmarkA11y } = useHideWhileSearching(searchOpen);
  // 펼친 검색창은 오른쪽 알림 버튼(40 + 간격 8)을 가리지 않는 만큼만 늘어난다.
  const searchExpandedWidth = width - SCREEN_SIDE_PADDING * 2 - (ROUND_ICON_BUTTON_SIZE + 8);

  const handleSearch = (query: string) => {
    setSearchOpen(false);
    setSearchQuery('');
    onSearch(query);
  };
  // 보내거나 칩을 누르면 같은 화면 안에서 채팅으로 바뀐다. 대화가 리셋되면(로그아웃·새 일정) 홈 본문으로 돌아온다.
  const [chatOpen, setChatOpen] = useState(false);
  const showChat = chatOpen && (chat.messages.length > 0 || chat.pending);

  // 안드로이드 뒤로 가기도 ‹와 같이 홈 본문으로 돌아간다. 홈 탭이 보일 때만 가로챈다.
  useFocusEffect(
    useCallback(() => {
      if (!showChat) return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        setChatOpen(false);
        return true;
      });
      return () => subscription.remove();
    }, [showChat]),
  );

  const send = (text: string) => {
    // 펼친 검색창이 채팅에서 돌아왔을 때 다시 열리지 않도록 접는다.
    setSearchOpen(false);
    setSearchQuery('');
    setChatOpen(true);
    chat.send(text).catch((error) => console.warn('[dami] 전송 실패', error));
  };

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
  const slides = shuffledContents.filter((c) => !selectedIds.includes(c.id)).slice(0, SLIDE_COUNT);
  // 담기로 슬라이드 수가 줄어도 번호가 범위를 넘지 않게 한다.
  const currentSlide = Math.min(slideIndex, slides.length - 1);

  const { user } = useCurrentUser(!isGuest);
  // 로그인은 했는데 닉네임을 아직 못 받아왔으면(로딩·네트워크 실패) 게스트로 부르지 않는다.
  const greeting = isGuest
    ? '안녕하세요, 게스트님'
    : user?.nickname
      ? `안녕하세요, ${user.nickname} 여행자님`
      : '안녕하세요';

  return (
    // 입력창이 키보드에 가리지 않게 올린다. 키보드가 탭 바를 덮으므로 그 높이만큼은 덜 올린다.
    <Screen behavior="padding" keyboardVerticalOffset={-TAB_BAR_TOTAL}>
      <AppBar $topInset={insets.top}>
        {showChat ? (
          <ChatHead>
            <TouchableOpacity
              onPress={() => setChatOpen(false)}
              accessibilityLabel="홈으로 돌아가기"
              style={{ padding: 8 }}
            >
              <Ionicons name="chevron-back" size={22} color={COLORS.gray900} />
            </TouchableOpacity>
            <ChatTitle accessibilityRole="header">담이</ChatTitle>
          </ChatHead>
        ) : (
          <>
            <Wordmark
              source={WORDMARK}
              resizeMode="contain"
              accessible={!searchOpen}
              accessibilityRole="header"
              accessibilityLabel="PickTrip"
              style={[{ top: insets.top + (APP_BAR_HEIGHT - 34) / 2 }, wordmarkStyle]}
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
            </BarActions>
          </>
        )}
      </AppBar>
      {toast}

      {showChat ? (
        <DamiChat
          chat={chat}
          onPlan={onPlan}
          onExplore={onBrowse}
          onPressDetail={onPressDetail}
          onOpenBasket={onOpenBasket}
        />
      ) : (
        <Body
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingTop: 6, paddingBottom: 16 }}
        >
          <View style={{ paddingHorizontal: SIDE_PADDING }}>
            <Greeting>{greeting}</Greeting>
            <Headline>어떤 여행을 떠날까요?</Headline>
          </View>

          {slides.length > 0 && (
            <Section>
              <SectionHead>
                <SectionTitle>이번 주 가볼 만한 곳</SectionTitle>
                <SectionMeta>
                  {currentSlide + 1} / {slides.length}
                </SectionMeta>
              </SectionHead>
              <ScrollView
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                onMomentumScrollEnd={(event) =>
                  setSlideIndex(Math.round(event.nativeEvent.contentOffset.x / width))
                }
              >
                {slides.map((item) => {
                  const category = CATEGORIES.find((c) => c.id === item.category);
                  const region = REGIONS.find((r) => r.id === item.regionId);
                  return (
                    <Slide
                      key={item.id}
                      $width={width}
                      onPress={() => onPressDetail(item.id)}
                      activeOpacity={0.9}
                      accessibilityLabel={item.name}
                    >
                      {item.imageUrl ? (
                        <PhotoFill source={{ uri: item.imageUrl }} resizeMode="cover" />
                      ) : null}
                      <PhotoShade
                        colors={['transparent', COLORS.photoShade]}
                        locations={[0.38, 1]}
                      />
                      {category && (
                        <SlideTag>
                          <GlassTagLabel>{category.label}</GlassTagLabel>
                        </SlideTag>
                      )}
                      <SlideText>
                        {region && <SlideRegion>{region.name}</SlideRegion>}
                        <SlideName numberOfLines={1}>{item.name}</SlideName>
                        {item.summary ? (
                          <SlideIntro numberOfLines={2}>{item.summary}</SlideIntro>
                        ) : null}
                      </SlideText>
                    </Slide>
                  );
                })}
              </ScrollView>
              <Dots>
                {slides.map((item, index) => (
                  <Dot key={item.id} $active={index === currentSlide} />
                ))}
              </Dots>
            </Section>
          )}

          <Section>
            <SectionHead>
              <SectionTitle>지역 바로가기</SectionTitle>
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
                  accessibilityLabel={`${region.name} 둘러보기`}
                >
                  <PhotoFill source={{ uri: region.imageUrl }} resizeMode="cover" />
                  <PhotoShade colors={['transparent', COLORS.photoShade]} locations={[0.45, 1]} />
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
      <HomeDock
        pending={chat.pending}
        onSend={send}
        onResume={!showChat && chat.messages.length > 0 ? () => setChatOpen(true) : undefined}
      />
    </Screen>
  );
}
