import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  FlatList,
  ScrollView,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { GlassBottomFade } from '../components/atoms/GlassBottomFade';
import { ExploreCategoryChips } from '../components/molecules/ExploreCategoryChips';
import { ExploreContentRow } from '../components/molecules/ExploreContentRow';
import {
  ExploreFestivalCard,
  FESTIVAL_CARD_WIDTH,
} from '../components/molecules/ExploreFestivalCard';
import { ExploreRowSkeleton } from '../components/molecules/ExploreRowSkeleton';
import { FloatingAppBar } from '../components/molecules/FloatingAppBar';
import { HeaderSearch } from '../components/molecules/HeaderSearch';
import { RegionSegment } from '../components/molecules/RegionSegment';
import { ScreenHeader } from '../components/molecules/ScreenHeader';
import { COLORS } from '../constants/colors';
import {
  APP_BAR_HEIGHT,
  SCREEN_SIDE_PADDING,
  SCROLL_END_GAP,
  TAB_BAR_CLEARANCE,
} from '../constants/layout';
import { REGIONS } from '../constants/regions';
import { WORD_WRAP } from '../constants/textWrap';
import { FONT } from '../constants/typography';
import { useContents } from '../hooks/useContents';
import { useToast } from '../hooks/useToast';
import { useTopFade } from '../hooks/useTopFade';
import { LIQUID_GLASS } from '../services/liquidGlass';
import type { Content, ContentCategory } from '../types/content';
import { planExploreRegionChange, shouldRecordRegionOnAdd } from '../utils/exploreRegion';
import { glassBottomClearance, glassTopContentInset } from '../utils/glassLayout';

interface ContentExploreScreenProps {
  selectedRegions: string[];
  // 한 지역만 고르는 세그먼트. 홈의 지역 카드와 같은 단일 선택 규칙(handleSelectRegion)을 쓴다.
  onSelectRegion: (regionId: string) => void;
  // 프로필에서 여러 지역을 고른 상태면 handleSelectRegion이 아무것도 안 해서, 그중 한 곳으로 좁힐 때 쓴다(setTripRegion).
  onNarrowRegion: (regionId: string) => Promise<void>;
  selectedIds: string[];
  // 담기/빼기. 성공했을 때만 토스트를 띄우려고 결과를 받는다.
  onToggle: (content: Content) => Promise<boolean>;
  onPressDetail: (contentId: string) => void;
  // 홈 헤더 검색에서 넘어온 검색어
  initialQuery?: string;
}

// top은 여기서 직접 처리한다 — MainTabNavigator의 공유 SafeAreaView는 각 탭이 top을
// 직접 다루도록 비워두기 때문.
const ScreenContainer = styled(SafeAreaView)`
  flex: 1;
  background-color: ${COLORS.white};
`;

const Header = styled(View)`
  padding-top: 6px;
  padding-bottom: 14px;
`;

const Section = styled(View)`
  margin-top: 24px;
`;

const SectionHead = styled(View)`
  flex-direction: row;
  align-items: baseline;
  justify-content: space-between;
  padding-horizontal: ${SCREEN_SIDE_PADDING}px;
`;

const SectionTitle = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 17px;
  line-height: 24px;
  color: ${COLORS.black};
`;

const SectionMeta = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;

const FestivalTrack = styled(ScrollView)`
  margin-top: 12px;
`;

const ChipRow = styled(View)`
  margin-top: 12px;
`;

const RowSeparator = styled(View)`
  height: 10px;
`;

const SkeletonList = styled(View)`
  gap: 10px;
`;

const EmptyText = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 14px;
  line-height: 21px;
  color: ${COLORS.ink500};
  text-align: center;
`;

const CenterBox = styled(View)`
  align-items: center;
  justify-content: center;
  padding-top: 48px;
  padding-horizontal: ${SCREEN_SIDE_PADDING}px;
  gap: 12px;
`;

const RetryButton = styled(TouchableOpacity)`
  height: 34px;
  padding-horizontal: 16px;
  border-radius: 17px;
  border-width: 1px;
  border-color: ${COLORS.lineStrong};
  align-items: center;
  justify-content: center;
`;

const RetryLabel = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 13px;
  color: ${COLORS.ink900};
`;

const FooterLoading = styled(View)`
  padding-vertical: 20px;
`;

// 초기 로딩 시 보여줄 스켈레톤 줄 개수 (화면 한 번에 보이는 줄 수 정도)
const SKELETON_COUNT = 6;
const FESTIVAL_CARD_GAP = 10;

export function ContentExploreScreen({
  selectedRegions,
  onSelectRegion,
  onNarrowRegion,
  selectedIds,
  onToggle,
  onPressDetail,
  initialQuery,
}: ContentExploreScreenProps) {
  const insets = useSafeAreaInsets();
  // 유리 화면에서 본문 위에 떠 있는 앱 바의 실제 높이. 첫 측정 전에는 기본값을 쓴다.
  const [barHeight, setBarHeight] = useState(APP_BAR_HEIGHT);
  const topFade = useTopFade();
  const { width } = useWindowDimensions();
  const { showToast, toast } = useToast(insets.top + APP_BAR_HEIGHT + 8);
  const [selectedCategory, setSelectedCategory] = useState<ContentCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState(initialQuery ?? '');
  // 검색어를 들고 들어왔거나 입력 중이면 앱 바 검색창이 펼쳐진 채로 있다.
  const [searchOpen, setSearchOpen] = useState(Boolean(initialQuery));

  // 세그먼트는 한 지역만 보여 준다. 전역 selectedRegions는 비어 있을 수도(아직 안 고름),
  // 여러 개일 수도(프로필 선호 지역은 복수 선택) 있어서 화면에 보이는 지역은 따로 든다.
  // 화면을 연 것만으로 전역 지역을 쓰지 않는다 — 지역을 바꾸면 바구니가 비워지기 때문이다.
  const [activeRegion, setActiveRegion] = useState(() => selectedRegions[0] ?? REGIONS[0].id);

  // 홈 지역 카드·담이·바구니 복원 등으로 전역 지역이 바뀌어 지금 지역이 빠지면 따라간다.
  useEffect(() => {
    if (selectedRegions.length > 0 && !selectedRegions.includes(activeRegion)) {
      setActiveRegion(selectedRegions[0]);
    }
  }, [selectedRegions, activeRegion]);

  // 이미 열려 있는 탐색 탭으로 홈 검색이 다시 넘어와도 새 검색어로 바꾼다.
  useEffect(() => {
    if (!initialQuery) return;
    setSearchQuery(initialQuery);
    setSearchOpen(true);
  }, [initialQuery]);

  // 안드로이드 뒤로 가기는 펼친 검색을 먼저 접는다. 검색어가 남으면 제목 아래 목록이 까닭 없이 걸러져 보여서 X처럼 비운다.
  useFocusEffect(
    useCallback(() => {
      if (!searchOpen) return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        setSearchQuery('');
        setSearchOpen(false);
        return true;
      });
      return () => subscription.remove();
    }, [searchOpen]),
  );

  const keyword = searchQuery.trim().toLowerCase();
  const isSearching = keyword !== '';

  // 고른 지역 하나만 받는다. 검색도 시안처럼 지금 세그먼트 지역 안에서 찾는다 — 세 지역 전체에서
  // 찾으면 세그먼트가 결과와 어긋나고, 다른 지역 장소를 담아 바구니에 지역이 섞일 수 있다.
  // 다른 지역 장소는 검색어를 둔 채 세그먼트를 바꿔 찾는다.
  const { contents, isLoading, isError, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } =
    useContents([activeRegion], { splitAcrossRegions: true });

  const filtered = useMemo(
    () =>
      contents.filter((c) => {
        const matchesCategory = selectedCategory === 'all' || c.category === selectedCategory;
        const matchesRegion = c.regionId === activeRegion;
        const matchesKeyword =
          !isSearching ||
          c.name.toLowerCase().includes(keyword) ||
          c.address.toLowerCase().includes(keyword);
        return matchesCategory && matchesRegion && matchesKeyword;
      }),
    [contents, selectedCategory, activeRegion, isSearching, keyword],
  );

  // 콘텐츠 API에 축제 날짜가 없어 "이번 달" 축제를 가려낼 수 없다. 지금 지역에서 불러온
  // 축제 카테고리 콘텐츠를 보여 준다(목록은 페이지로 나눠 받아서, 스크롤해 더 받으면 늘어날 수 있다).
  const festivals = useMemo(
    () => contents.filter((c) => c.regionId === activeRegion && c.category === 'festival'),
    [contents, activeRegion],
  );

  const regionName = REGIONS.find((r) => r.id === activeRegion)?.name ?? '';

  // 세그먼트를 바꾸면 전역 지역도 그 한 곳으로 맞춘다 — 다른 지역 장소가 한 바구니에 섞이거나
  // 일정 생성 지역(selectedRegions[0])이 담은 장소와 어긋나지 않게 한다. 규칙은 utils/exploreRegion.ts.
  const handleSelectRegion = (regionId: string) => {
    const change = planExploreRegionChange({
      selectedRegions,
      activeRegion,
      regionId,
      hasBasketItems: selectedIds.length > 0,
    });
    setActiveRegion(regionId);
    if (change.kind === 'select') onSelectRegion(regionId);
    if (change.kind === 'narrow') {
      onNarrowRegion(regionId).catch((error) => console.warn('[explore] 지역 좁히기 실패', error));
    }
    if (change.kind !== 'none' && change.clearsBasket) showToast('지역을 바꿔서 바구니를 비웠어요');
  };

  const handleToggleBasket = async (content: Content) => {
    const wasAdded = selectedIds.includes(content.id);
    // 첫 진입이라 전역 지역이 비어 있으면, 지금 보이는 지역을 여행 지역으로 기록하고 담는다.
    if (
      !wasAdded &&
      shouldRecordRegionOnAdd({ selectedRegions, hasBasketItems: selectedIds.length > 0 })
    ) {
      onSelectRegion(activeRegion);
    }
    const ok = await onToggle(content);
    if (ok) showToast(`${content.name} ${wasAdded ? '바구니에서 뺐어요' : '바구니에 담았어요'}`);
  };

  // 다음 페이지가 남아 있으면 개수가 계속 늘어나므로, 다 받았을 때만 개수를 보여 준다.
  const showCount = !isLoading && !isError && !hasNextPage && filtered.length > 0;

  const listHeader = (
    <Header>
      <RegionSegment selectedRegionId={activeRegion} onSelectRegion={handleSelectRegion} />
      {!isSearching && festivals.length > 0 && (
        <Section>
          <SectionHead>
            <SectionTitle accessibilityRole="header">{regionName} 축제</SectionTitle>
          </SectionHead>
          <FestivalTrack
            horizontal
            showsHorizontalScrollIndicator={false}
            // 바깥 FlatList처럼, 검색 키보드가 열려 있어도 첫 탭에 카드가 눌리게 한다.
            keyboardShouldPersistTaps="handled"
            snapToInterval={FESTIVAL_CARD_WIDTH + FESTIVAL_CARD_GAP}
            decelerationRate="fast"
            contentContainerStyle={{
              paddingHorizontal: SCREEN_SIDE_PADDING,
              gap: FESTIVAL_CARD_GAP,
            }}
          >
            {festivals.map((content) => (
              <ExploreFestivalCard
                key={content.id}
                content={content}
                added={selectedIds.includes(content.id)}
                onPress={() => onPressDetail(content.id)}
                onToggleBasket={() => handleToggleBasket(content)}
              />
            ))}
          </FestivalTrack>
        </Section>
      )}
      <Section>
        <SectionHead>
          <SectionTitle accessibilityRole="header">{regionName} 콘텐츠</SectionTitle>
          {showCount && <SectionMeta>{filtered.length}곳</SectionMeta>}
        </SectionHead>
        <ChipRow>
          <ExploreCategoryChips selected={selectedCategory} onSelect={setSelectedCategory} />
        </ChipRow>
      </Section>
    </Header>
  );

  return (
    // 유리 화면은 앱 바를 본문 위에 띄우고 위쪽 인셋을 직접 쓴다.
    <ScreenContainer edges={LIQUID_GLASS ? [] : ['top']}>
      <FloatingAppBar scrolled={topFade.scrolled} onBarHeight={setBarHeight}>
        <ScreenHeader
          title="탐색"
          hideTitle={searchOpen}
          actions={
            <HeaderSearch
              open={searchOpen}
              onOpenChange={setSearchOpen}
              expandedWidth={width - SCREEN_SIDE_PADDING * 2}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder="장소 이름이나 주소로 검색"
            />
          }
        />
      </FloatingAppBar>
      {/* FlatList는 화면 근처 줄만 그리고, 끝에 닿으면 다음 페이지를 자동으로 부른다. */}
      <FlatList
        {...topFade.scrollProps}
        data={isLoading || isError ? [] : filtered}
        keyExtractor={(content) => content.id}
        ListHeaderComponent={listHeader}
        renderItem={({ item: content }) => (
          <ExploreContentRow
            content={content}
            added={selectedIds.includes(content.id)}
            onPress={() => onPressDetail(content.id)}
            onToggleBasket={() => handleToggleBasket(content)}
          />
        )}
        ItemSeparatorComponent={RowSeparator}
        ListEmptyComponent={
          isLoading ? (
            <SkeletonList>
              {Array.from({ length: SKELETON_COUNT }, (_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 로딩 중 고정 개수의 자리표시자라 인덱스 키로 충분
                <ExploreRowSkeleton key={i} />
              ))}
            </SkeletonList>
          ) : isError ? (
            <CenterBox>
              <EmptyText>콘텐츠를 불러오지 못했어요. 다시 시도해 주세요.</EmptyText>
              <RetryButton
                onPress={() => refetch()}
                activeOpacity={0.8}
                hitSlop={{ top: 5, bottom: 5 }}
                accessibilityRole="button"
              >
                <RetryLabel>다시 시도</RetryLabel>
              </RetryButton>
            </CenterBox>
          ) : hasNextPage ? undefined : (
            // 검색·카테고리에 맞는 줄이 아직 없어도 다음 페이지가 남아 있으면 onEndReached가
            // 계속 불러오는 중이다(하단 스피너) — 그때 "없어요"를 띄우면 틀린 안내가 된다.
            <CenterBox>
              <EmptyText>
                {/* 검색은 지금 지역 안에서만 하므로, 홈 검색으로 다른 지역 장소를 찾았을 때 왜 없는지 알 수 있게 지역을 밝힌다. */}
                {isSearching
                  ? `${regionName}에는 검색어에 맞는 콘텐츠가 없어요`
                  : '조건에 맞는 콘텐츠가 없어요'}
              </EmptyText>
            </CenterBox>
          )
        }
        ListFooterComponent={
          isFetchingNextPage ? (
            <FooterLoading>
              <ActivityIndicator color={COLORS.coral500} />
            </FooterLoading>
          ) : undefined
        }
        // 검색·필터로 받아온 페이지가 화면을 못 채워도 멈추지 않는다 — 다음 페이지를 부르는 동안
        // 하단 로딩 표시가 붙었다 빠지며 목록 길이가 바뀌어 onEndReached가 다시 불린다.
        // 다음 페이지가 실패하면(isError) 같은 이유로 실패 요청을 끝없이 반복하므로 막고,
        // 오류 화면의 "다시 시도"로 넘긴다.
        onEndReached={() => {
          if (hasNextPage && !isFetchingNextPage && !isError) fetchNextPage();
        }}
        onEndReachedThreshold={0.6}
        initialNumToRender={10}
        windowSize={7}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={
          LIQUID_GLASS
            ? {
                paddingTop: glassTopContentInset(insets.top, barHeight, 0),
                paddingBottom: glassBottomClearance(40 + SCROLL_END_GAP, insets.bottom),
              }
            : { paddingBottom: 40 + TAB_BAR_CLEARANCE }
        }
      />
      {LIQUID_GLASS && <GlassBottomFade height={insets.bottom + 24} />}
      {toast}
    </ScreenContainer>
  );
}
