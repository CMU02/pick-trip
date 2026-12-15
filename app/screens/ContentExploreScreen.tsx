import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  ScrollView,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { ExploreCategoryChips } from '../components/molecules/ExploreCategoryChips';
import { ExploreContentRow } from '../components/molecules/ExploreContentRow';
import {
  ExploreFestivalCard,
  FESTIVAL_CARD_WIDTH,
} from '../components/molecules/ExploreFestivalCard';
import { ExploreRowSkeleton } from '../components/molecules/ExploreRowSkeleton';
import { HeaderSearch } from '../components/molecules/HeaderSearch';
import { RegionSegment } from '../components/molecules/RegionSegment';
import { ScreenHeader } from '../components/molecules/ScreenHeader';
import { COLORS } from '../constants/colors';
import { APP_BAR_HEIGHT, SCREEN_SIDE_PADDING, TAB_BAR_CLEARANCE } from '../constants/layout';
import { REGIONS } from '../constants/regions';
import { FONT } from '../constants/typography';
import { useContents } from '../hooks/useContents';
import { useToast } from '../hooks/useToast';
import type { Content, ContentCategory } from '../types/content';

interface ContentExploreScreenProps {
  selectedRegions: string[];
  // 한 지역만 고르는 세그먼트. 홈의 지역 카드와 같은 단일 선택 규칙(handleSelectRegion)을 쓴다.
  onSelectRegion: (regionId: string) => void;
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

const EmptyText = styled(Text)`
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
const ALL_REGION_IDS = REGIONS.map((r) => r.id);

export function ContentExploreScreen({
  selectedRegions,
  onSelectRegion,
  selectedIds,
  onToggle,
  onPressDetail,
  initialQuery,
}: ContentExploreScreenProps) {
  const insets = useSafeAreaInsets();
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

  const keyword = searchQuery.trim().toLowerCase();
  const isSearching = keyword !== '';

  // 지역 목록은 고른 지역 하나만 받는다. 검색은 세 지역 전체에서 찾는다 — 홈 검색으로 들어온
  // 검색어가 지금 세그먼트 지역 밖의 장소일 수 있어서다. 검색 중이 아니면 전체 조회는 꺼 둔다.
  const regionQuery = useContents([activeRegion], { splitAcrossRegions: true });
  const searchQueryResult = useContents(isSearching ? ALL_REGION_IDS : [], {
    splitAcrossRegions: true,
  });
  const { contents, isLoading, isError, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } =
    isSearching ? searchQueryResult : regionQuery;

  const filtered = useMemo(
    () =>
      contents.filter((c) => {
        const matchesCategory = selectedCategory === 'all' || c.category === selectedCategory;
        const matchesRegion = isSearching || c.regionId === activeRegion;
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
    () =>
      regionQuery.contents.filter((c) => c.regionId === activeRegion && c.category === 'festival'),
    [regionQuery.contents, activeRegion],
  );

  const regionName = REGIONS.find((r) => r.id === activeRegion)?.name ?? '';

  const handleSelectRegion = (regionId: string) => {
    if (regionId === activeRegion) return;
    // 전역에 없던 지역을 고르면 handleSelectRegion이 다른 지역과 섞이지 않게 바구니를 비운다.
    const clearsBasket = selectedIds.length > 0 && !selectedRegions.includes(regionId);
    setActiveRegion(regionId);
    onSelectRegion(regionId);
    if (clearsBasket) showToast('지역을 바꿔서 바구니를 비웠어요');
  };

  const handleToggleBasket = async (content: Content) => {
    const wasAdded = selectedIds.includes(content.id);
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
          <SectionTitle accessibilityRole="header">
            {isSearching ? '검색 결과' : `${regionName} 콘텐츠`}
          </SectionTitle>
          {showCount && <SectionMeta>{filtered.length}곳</SectionMeta>}
        </SectionHead>
        <ChipRow>
          <ExploreCategoryChips selected={selectedCategory} onSelect={setSelectedCategory} />
        </ChipRow>
      </Section>
    </Header>
  );

  return (
    <ScreenContainer edges={['top']}>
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
      {/* FlatList는 화면 근처 줄만 그리고, 끝에 닿으면 다음 페이지를 자동으로 부른다. */}
      <FlatList
        data={isLoading || isError ? [] : filtered}
        keyExtractor={(content) => content.id}
        ListHeaderComponent={listHeader}
        renderItem={({ item: content }) => (
          <ExploreContentRow
            content={content}
            added={selectedIds.includes(content.id)}
            onPress={() => onPressDetail(content.id)}
            onToggleBasket={() => handleToggleBasket(content)}
            showRegion={isSearching}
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
              <RetryButton onPress={() => refetch()} activeOpacity={0.8}>
                <RetryLabel>다시 시도</RetryLabel>
              </RetryButton>
            </CenterBox>
          ) : hasNextPage ? null : (
            // 검색·카테고리에 맞는 줄이 아직 없어도 다음 페이지가 남아 있으면 onEndReached가
            // 계속 불러오는 중이다(하단 스피너) — 그때 "없어요"를 띄우면 틀린 안내가 된다.
            <CenterBox>
              <EmptyText>
                {isSearching ? '검색어에 맞는 콘텐츠가 없어요' : '조건에 맞는 콘텐츠가 없어요'}
              </EmptyText>
            </CenterBox>
          )
        }
        ListFooterComponent={
          isFetchingNextPage ? (
            <FooterLoading>
              <ActivityIndicator color={COLORS.coral500} />
            </FooterLoading>
          ) : null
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
        contentContainerStyle={{ paddingBottom: 40 + TAB_BAR_CLEARANCE }}
      />
      {toast}
    </ScreenContainer>
  );
}
