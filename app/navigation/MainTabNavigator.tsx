import type { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { type RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { ConfirmModal } from '../components/molecules/ConfirmModal';
import { TabBar } from '../components/molecules/TabBar';
import { COLORS } from '../constants/colors';
import { useAppState } from '../contexts/AppStateContext';
import { useDamiChat } from '../hooks/useDamiChat';
import { useOpenSavedItinerary } from '../hooks/useOpenSavedItinerary';
import { BasketRefineContent } from '../screens/BasketRefineContent';
import { ContentExploreScreen } from '../screens/ContentExploreScreen';
import { HomeContent } from '../screens/HomeContent';
import { ProfileContent } from '../screens/ProfileContent';
import { fetchRecommendations } from '../services/recommendationService';
import { startNewItinerary } from '../services/startNewItinerary';
import type { Content } from '../types/content';
import type { MainTabParamList, RootStackParamList } from '../types/navigation';
import { toDateString } from '../utils/tripDate';
import { routeNameToTabKey, tabKeyToRouteName } from './tabRoutes';

const ScreenContainer = styled(SafeAreaView)`
  flex: 1;
  background-color: ${COLORS.white};
`;

const Tab = createBottomTabNavigator<MainTabParamList>();

function CustomTabBar({ state, navigation }: BottomTabBarProps) {
  const { selectedIds } = useAppState();
  const activeRouteName = state.routes[state.index].name as keyof MainTabParamList;

  return (
    <TabBar
      active={routeNameToTabKey(activeRouteName)}
      onChange={(key) => navigation.navigate(tabKeyToRouteName(key))}
      basketCount={selectedIds.length}
    />
  );
}

function HomeTabScreen() {
  const {
    isGuest,
    selectedRegions,
    selectedIds,
    handleSelectRegion,
    setInitialStops,
    setInitialItineraryId,
    setInitialItineraryTitle,
    resetDamiChat,
  } = useAppState();
  const navigation = useNavigation<StackNavigationProp<RootStackParamList & MainTabParamList>>();
  // 홈 탭 수준에서 한 번만 만든다. 채팅에서 홈 본문으로 돌아가거나 다른 탭에 다녀와도 대화가 남는다.
  const chat = useDamiChat();

  return (
    <HomeContent
      isGuest={isGuest}
      selectedRegions={selectedRegions}
      selectedIds={selectedIds}
      onBrowse={() => navigation.navigate('Explore')}
      onSearch={(query) => navigation.navigate('Explore', { query })}
      onPressDetail={(contentId) => navigation.navigate('ContentDetail', { contentId })}
      onOpenBasket={() => navigation.navigate('Basket')}
      onSelectRegion={handleSelectRegion}
      chat={chat}
      onPlan={() =>
        startNewItinerary({
          setInitialStops,
          setInitialItineraryId,
          setInitialItineraryTitle,
          resetDamiChat,
          navigate: () => navigation.navigate('Itinerary'),
        })
      }
    />
  );
}

function ExploreTabScreen() {
  const {
    selectedRegions,
    handleToggleRegion,
    selectedIds,
    handleToggleContent,
    favoriteIds,
    handleToggleFavorite,
    recentlyViewedIds,
  } = useAppState();
  const navigation = useNavigation<StackNavigationProp<RootStackParamList & MainTabParamList>>();
  const route = useRoute<RouteProp<MainTabParamList, 'Explore'>>();
  const initialQuery = route.params?.query;

  // 검색어는 한 번 넘겨받으면 비운다. 그래야 홈에서 같은 검색어로 다시 들어와도 새로 적용된다.
  useEffect(() => {
    if (initialQuery) navigation.setParams({ query: undefined });
  }, [initialQuery, navigation]);

  return (
    <ContentExploreScreen
      selectedRegions={selectedRegions}
      onToggleRegion={handleToggleRegion}
      selectedIds={selectedIds}
      onToggle={handleToggleContent}
      onContinue={() => navigation.navigate('Basket')}
      favoriteIds={favoriteIds}
      onToggleFavorite={handleToggleFavorite}
      onPressDetail={(contentId) => navigation.navigate('ContentDetail', { contentId })}
      recentlyViewedIds={recentlyViewedIds}
      initialQuery={initialQuery}
    />
  );
}

function BasketTabScreen() {
  const {
    selectedIds,
    basketItems,
    priorities,
    stayMinutesByContentId,
    itemIdByContentId,
    updateItemPriority,
    updateItemStayMinutes,
    addItem,
    removeItem,
    selectedRegions,
    tripDate,
    handleChangeTripDate,
    companion,
    stylePrefs,
    travelModes,
    handleToggleTravelMode,
    startContentId,
    setStartContentId,
    dayStartTimesByDay,
    setDayStartTimesByDay,
    handleToggleContent,
    favoriteIds,
    handleToggleFavorite,
    setInitialStops,
    setInitialItineraryId,
    setInitialItineraryTitle,
    resetDamiChat,
  } = useAppState();
  const navigation = useNavigation<StackNavigationProp<RootStackParamList & MainTabParamList>>();
  // 이번에 바구니에서 뺀 장소. 바꾸기(↻) 추천에 다시 나오지 않게 한다(기기에 저장하지 않음).
  const removedThisSession = useRef<string[]>([]);
  // 로그아웃·지역 변경으로 바구니가 새로 시작되면 이전 기록을 비운다.
  const prevRegions = useRef(selectedRegions);
  useEffect(() => {
    if (selectedIds.length === 0 || prevRegions.current !== selectedRegions)
      removedThisSession.current = [];
    prevRegions.current = selectedRegions;
  }, [selectedIds.length, selectedRegions]);

  const handleReplace = async (content: Content): Promise<'replaced' | 'none' | 'error'> => {
    const oldItemId = itemIdByContentId[content.id];
    const priority = priorities[content.id] ?? 'good';
    try {
      const [recommended] = await fetchRecommendations({
        regionId: content.regionId,
        nights: tripDate?.nights ?? 0,
        travelDate: tripDate ? toDateString(tripDate.startDate) : null,
        companion,
        stylePrefs,
        size: 1,
        category: content.category,
        excludeContentIds: [...selectedIds, ...removedThisSession.current],
      });
      if (!recommended) return 'none';
      // 담기가 실패해도 원래 장소가 사라지지 않게 새 장소를 먼저 담고 뺀다.
      await addItem(recommended.content, priority);
      if (oldItemId) await removeItem(oldItemId);
      // 바꾼 장소가 다음 바꾸기에서 다시 나오면 두 장소 사이를 오가게 된다.
      removedThisSession.current.push(content.id);
      return 'replaced';
    } catch {
      return 'error';
    }
  };

  return (
    <BasketRefineContent
      selectedIds={selectedIds}
      basketTitles={Object.fromEntries(basketItems.map((item) => [item.contentId, item.title]))}
      priorities={priorities}
      stayMinutes={stayMinutesByContentId}
      selectedRegions={selectedRegions}
      companion={companion}
      stylePrefs={stylePrefs}
      tripDate={tripDate}
      onChangeDate={handleChangeTripDate}
      travelModes={travelModes}
      onToggleTravelMode={handleToggleTravelMode}
      startContentId={startContentId}
      onSelectStartContent={setStartContentId}
      dayStartTimes={dayStartTimesByDay}
      onChangePriority={(contentId, priority) => {
        const itemId = itemIdByContentId[contentId];
        if (!itemId) return;
        updateItemPriority(itemId, priority).catch((error) =>
          console.warn('[basket] 우선순위 저장 실패', error),
        );
      }}
      onChangeStayMinutes={(contentId, minutes) => {
        const itemId = itemIdByContentId[contentId];
        if (!itemId) return;
        updateItemStayMinutes(itemId, minutes).catch((error) =>
          console.warn('[basket] 머무는 시간 저장 실패', error),
        );
      }}
      onChangeDayStartTimes={setDayStartTimesByDay}
      onRemove={async (content) => {
        // 실패하면 handleToggleContent가 이미 Alert을 띄우고 false를 돌려준다.
        const removed = await handleToggleContent(content);
        if (removed) removedThisSession.current.push(content.id);
        return removed;
      }}
      onReplace={handleReplace}
      onAddMore={() => navigation.navigate('Explore')}
      onGoHome={() => navigation.navigate('Home')}
      onPressDetail={(contentId) => navigation.navigate('ContentDetail', { contentId })}
      favoriteIds={favoriteIds}
      onToggleFavorite={handleToggleFavorite}
      onContinue={() =>
        startNewItinerary({
          setInitialStops,
          setInitialItineraryId,
          setInitialItineraryTitle,
          resetDamiChat,
          navigate: () => navigation.navigate('Itinerary'),
        })
      }
    />
  );
}

// 탈퇴는 되돌릴 수 없는 동작이라 확인 모달을 한 번 더 거친다 — 실제로는 30일
// 유예 기간이 있지만(같은 계정으로 재로그인하면 자동 복구), 그 안내는 모달 문구로 대신한다.
function useWithdraw() {
  const { handleWithdraw } = useAppState();
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const [withdrawConfirmVisible, setWithdrawConfirmVisible] = useState(false);

  const confirmWithdraw = async () => {
    setWithdrawConfirmVisible(false);
    const result = await handleWithdraw();
    if (result.success) {
      navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
    } else {
      Alert.alert('탈퇴에 실패했어요', result.message);
    }
  };

  const withdrawModal = (
    <ConfirmModal
      visible={withdrawConfirmVisible}
      title="정말 탈퇴하시겠어요?"
      message="탈퇴 후 30일 안에 같은 계정으로 다시 로그인하면 자동으로 복구돼요. 그 기간이 지나면 계정과 모든 데이터가 완전히 삭제돼요."
      confirmLabel="탈퇴하기"
      destructive
      onConfirm={confirmWithdraw}
      onCancel={() => setWithdrawConfirmVisible(false)}
    />
  );

  return { requestWithdraw: () => setWithdrawConfirmVisible(true), withdrawModal };
}

function ProfileTabScreen() {
  const {
    isGuest,
    companion,
    stylePrefs,
    selectedRegions,
    setCompanion,
    handleToggleStylePref,
    handleToggleRegion,
    favoriteIds,
    handleToggleFavorite,
    handleLogout,
    tripReminderEnabled,
    handleToggleTripReminder,
  } = useAppState();
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const { itineraryHistory, openingItineraryId, openItinerary, deleteItinerary, deleteModal } =
    useOpenSavedItinerary();
  const { requestWithdraw, withdrawModal } = useWithdraw();

  return (
    <>
      <ProfileContent
        isGuest={isGuest}
        companion={companion}
        stylePrefs={stylePrefs}
        selectedRegions={selectedRegions}
        itineraryHistory={itineraryHistory}
        openingItineraryId={openingItineraryId}
        onOpenItinerary={openItinerary}
        onDeleteItinerary={deleteItinerary}
        onOpenSavedTrips={() => navigation.navigate('SavedTrips')}
        onChangeCompanion={setCompanion}
        onToggleStylePref={handleToggleStylePref}
        onToggleRegion={handleToggleRegion}
        favoriteIds={favoriteIds}
        onToggleFavorite={handleToggleFavorite}
        onOpenFavorites={() => navigation.navigate('Favorites')}
        onPressContent={(contentId) => navigation.navigate('ContentDetail', { contentId })}
        onLogin={() => navigation.navigate('Login')}
        onLogout={() => {
          handleLogout();
          navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
        }}
        onWithdraw={requestWithdraw}
        tripReminderEnabled={tripReminderEnabled}
        onToggleTripReminder={handleToggleTripReminder}
        onOpenTerms={() => navigation.navigate('Terms')}
        onOpenPrivacy={() => navigation.navigate('Privacy')}
      />
      {deleteModal}
      {withdrawModal}
    </>
  );
}

export function MainTabNavigator() {
  return (
    // top은 각 탭 화면이 직접 처리한다 — 탭마다 상태바 뒤 배경색이 달라서다.
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <Tab.Navigator
        tabBar={(props) => <CustomTabBar {...props} />}
        screenOptions={{ headerShown: false }}
      >
        <Tab.Screen name="Home" component={HomeTabScreen} />
        <Tab.Screen name="Explore" component={ExploreTabScreen} />
        <Tab.Screen name="Basket" component={BasketTabScreen} />
        <Tab.Screen name="Profile" component={ProfileTabScreen} />
      </Tab.Navigator>
    </ScreenContainer>
  );
}
