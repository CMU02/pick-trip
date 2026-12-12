import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, ScrollView, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { CATEGORIES } from '../constants/categories';
import { COLORS } from '../constants/colors';
import { TAB_BAR_CLEARANCE } from '../constants/layout';
import { REGIONS } from '../constants/regions';
import { FONT } from '../constants/typography';
import { useContents } from '../hooks/useContents';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { shuffle } from '../utils/shuffle';

interface HomeContentProps {
  isGuest: boolean;
  selectedRegions: string[];
  selectedIds: string[];
  onBrowse: () => void;
  onPressDetail: (contentId: string) => void;
  // 지역 바로가기를 누르면 그 지역 하나로 선택을 바꾼다(단일 선택).
  onSelectRegion: (regionId: string) => void;
}

const SIDE_PADDING = 20;
const SLIDE_HEIGHT = 320;
const SLIDE_COUNT = 6;
// 선호 지역이 없는 새 사용자도 캐러셀이 비지 않게 지원 지역 전체로 조회한다.
const ALL_REGION_IDS = REGIONS.map((r) => r.id);

const Screen = styled(View)`
  flex: 1;
  background-color: ${COLORS.white};
`;

const AppBar = styled(View)<{ $topInset: number }>`
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding: ${({ $topInset }) => $topInset + 8}px ${SIDE_PADDING}px 8px;
`;

const Wordmark = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 24px;
  letter-spacing: -0.6px;
  color: ${COLORS.gray900};
`;

const WordmarkAccent = styled(Text)`
  color: ${COLORS.coral500};
`;

const RoundButton = styled(TouchableOpacity)`
  width: 40px;
  height: 40px;
  border-radius: 20px;
  border-width: 1px;
  border-color: ${COLORS.gray300};
  align-items: center;
  justify-content: center;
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
  onPressDetail,
  onSelectRegion,
}: HomeContentProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [slideIndex, setSlideIndex] = useState(0);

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
    <Screen>
      <AppBar $topInset={insets.top}>
        <Wordmark accessibilityRole="header" accessibilityLabel="PickTrip">
          Pick<WordmarkAccent>Trip</WordmarkAccent>
        </Wordmark>
        <RoundButton onPress={onBrowse} activeOpacity={0.7} accessibilityLabel="장소 검색">
          <Ionicons name="search-outline" size={19} color={COLORS.gray900} />
        </RoundButton>
      </AppBar>

      <Body
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: 6, paddingBottom: TAB_BAR_CLEARANCE }}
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
                    <PhotoShade colors={['transparent', COLORS.photoShade]} locations={[0.38, 1]} />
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
    </Screen>
  );
}
