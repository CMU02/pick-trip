import type { BottomTabBarProps, BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import {
  createNativeBottomTabNavigator,
  type NativeBottomTabIcon,
} from '@react-navigation/bottom-tabs/unstable';
import {
  type CompositeNavigationProp,
  type RouteProp,
  useNavigation,
  useRoute,
} from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { type ComponentType, useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { Alert, Platform, StyleSheet, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { ConfirmModal } from '../components/molecules/ConfirmModal';
import { TabBar } from '../components/molecules/TabBar';
import { COLORS } from '../constants/colors';
import { useAppState } from '../contexts/AppStateContext';
import { useDamiTalk } from '../contexts/DamiChatContext';
import { useAiConsent } from '../hooks/useAiConsent';
import { useOpenSavedItinerary } from '../hooks/useOpenSavedItinerary';
import { useStartItinerary } from '../hooks/useStartItinerary';
import { BasketRefineContent } from '../screens/BasketRefineContent';
import { ContentExploreScreen } from '../screens/ContentExploreScreen';
import { HomeContent } from '../screens/HomeContent';
import { MapHomeScreen } from '../screens/MapHomeScreen';
import { ProfileContent } from '../screens/ProfileContent';
import { TalkScreen } from '../screens/TalkScreen';
import { aiConsent } from '../services/aiConsent';
import { LIQUID_GLASS } from '../services/liquidGlass';
import { fetchRecommendations } from '../services/recommendationService';
import type { Content } from '../types/content';
import type { MainTabParamList, RootStackParamList } from '../types/navigation';
import { mapModeReducer } from '../utils/mapHomeMode';
import { toDateString } from '../utils/tripDate';
import { routeNameToTabKey, tabKeyToRouteName } from './tabRoutes';

// 아래 안전 영역(시스템 버튼 자리)이 이 바탕으로 칠해진다. Android는 Material 하단 바와 같은 색으로
// 이어서, 탭 바와 시스템 버튼이 한 덩어리로 보이게 한다.
const ScreenContainer = styled(SafeAreaView)`
  flex: 1;
  background-color: ${Platform.OS === 'android' ? COLORS.navBarBg : COLORS.white};
`;

const Tab = createBottomTabNavigator<MainTabParamList>();

function CustomTabBar({ state, navigation }: BottomTabBarProps) {
  const { selectedIds } = useAppState();
  const activeRouteName = state.routes[state.index].name as keyof MainTabParamList;

  return (
    <TabBar
      active={routeNameToTabKey(activeRouteName)}
      onChange={(key) => {
        // 시스템 탭 바(유리)처럼 tabPress를 먼저 알린다. 홈 탭은 이걸로 지도 홈을 닫는다.
        const route = state.routes.find((r) => r.name === tabKeyToRouteName(key));
        if (!route) return;
        const focused = state.routes[state.index].key === route.key;
        const event = navigation.emit({
          type: 'tabPress',
          target: route.key,
          canPreventDefault: true,
        });
        if (!focused && !event.defaultPrevented) navigation.navigate(route.name);
      }}
      basketCount={selectedIds.length}
    />
  );
}

function HomeTabScreen() {
  const { selectedRegions, selectedIds, handleSelectRegion } = useAppState();
  const navigation =
    useNavigation<
      CompositeNavigationProp<
        BottomTabNavigationProp<MainTabParamList, 'Home'>,
        StackNavigationProp<RootStackParamList>
      >
    >();
  // 대화 탭과 같은 대화다(DamiChatProvider). 홈 본문으로 돌아가거나 다른 탭에 다녀와도 남는다.
  const { chat, talks } = useDamiTalk();
  const route = useRoute<RouteProp<MainTabParamList, 'Home'>>();
  const chatRequested = route.params?.showChat === true;

  // 대시보드 위에 원형으로 펼치는 지도 홈. 홈 탭 안의 모드라 하단 탭은 그대로 남고,
  // 다른 탭에 다녀와도 보던 지도가 남는다(탭 화면은 내려가지 않는다).
  const [mapMode, dispatchMap] = useReducer(mapModeReducer, 'closed');
  const openMap = useCallback(() => dispatchMap({ type: 'open' }), []);
  const closeMap = useCallback(() => dispatchMap({ type: 'close' }), []);
  const handleMapRevealEnd = useCallback(
    (phase: 'opening' | 'closing') => dispatchMap({ type: 'revealEnd', phase }),
    [],
  );
  // 지도를 보는 중 하단 '홈'을 다시 누르면 대시보드로 돌아간다. 다른 탭에서 홈으로 올 때는
  // 아직 홈이 포커스가 아니라 지도가 남는다. 시스템 탭 바는 preventDefault를 지원하지 않아 부르지 않는다.
  useEffect(
    () =>
      navigation.addListener('tabPress', () => {
        if (navigation.isFocused()) dispatchMap({ type: 'close' });
      }),
    [navigation],
  );
  // 닫히는 중에는 다 닫힌 뒤에 다시 연다. 대화를 펼치는 일은 지도가 맡고, 끝나면 요청을 비운다.
  useEffect(() => {
    if (chatRequested && mapMode === 'closed') openMap();
  }, [chatRequested, mapMode, openMap]);
  const handleChatRequestHandled = useCallback(
    () => navigation.setParams({ showChat: undefined }),
    [navigation],
  );
  const handleSearch = (query: string) => navigation.navigate('Explore', { query });
  const handlePressDetail = (contentId: string) =>
    navigation.navigate('ContentDetail', { contentId });
  const handleBrowse = () => navigation.navigate('Explore');
  const handleOpenBasket = () => navigation.navigate('Basket');
  const startItinerary = useStartItinerary();
  const handlePlan = () => startItinerary('dami');
  // 지도가 덮는 동안(닫히는 중 제외) 아래 대시보드를 보조 기술에서 숨긴다.
  const mapCovers = mapMode === 'opening' || mapMode === 'open';

  return (
    <View style={styles.fill}>
      <View
        style={styles.fill}
        accessibilityElementsHidden={mapCovers}
        importantForAccessibility={mapCovers ? 'no-hide-descendants' : 'auto'}
      >
        <HomeContent
          selectedRegions={selectedRegions}
          selectedIds={selectedIds}
          onBrowse={handleBrowse}
          onSearch={handleSearch}
          onOpenMap={openMap}
          covered={mapMode !== 'closed'}
          onPressDetail={handlePressDetail}
          onOpenBasket={handleOpenBasket}
          onSelectRegion={handleSelectRegion}
          chat={chat}
          onNewChat={talks.startNew}
          onPlan={handlePlan}
        />
      </View>
      {mapMode !== 'closed' && (
        <View style={StyleSheet.absoluteFill}>
          <MapHomeScreen
            phase={mapMode}
            onClose={closeMap}
            onRevealEnd={handleMapRevealEnd}
            onSearch={handleSearch}
            onPressDetail={handlePressDetail}
            chat={chat}
            chatRequested={chatRequested && mapMode !== 'closing'}
            onChatRequestHandled={handleChatRequestHandled}
            onNewChat={talks.startNew}
            onPlan={handlePlan}
            onBrowse={handleBrowse}
            onOpenBasket={handleOpenBasket}
            onLogin={() => navigation.navigate('Login')}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({ fill: { flex: 1 } });

function ExploreTabScreen() {
  const { selectedRegions, handleSelectRegion, setTripRegion, selectedIds, handleToggleContent } =
    useAppState();
  const navigation = useNavigation<StackNavigationProp<RootStackParamList & MainTabParamList>>();
  const route = useRoute<RouteProp<MainTabParamList, 'Explore'>>();
  const initialQuery = route.params?.query;

  // 검색어는 한 번 넘겨받으면 비운다. 그래야 홈에서 같은 검색어로 다시 들어와도 새로 적용된다.
  useEffect(() => {
    if (initialQuery) navigation.setParams({ query: undefined });
  }, [initialQuery, navigation]);

  // 담은 개수와 일정 만들기는 하단 탭의 바구니(개수 배지)가 맡아서, 탐색에는 따로 CTA를 두지 않는다.
  return (
    <ContentExploreScreen
      selectedRegions={selectedRegions}
      onSelectRegion={handleSelectRegion}
      onNarrowRegion={setTripRegion}
      selectedIds={selectedIds}
      onToggle={handleToggleContent}
      onPressDetail={(contentId) => navigation.navigate('ContentDetail', { contentId })}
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
  } = useAppState();
  const navigation = useNavigation<StackNavigationProp<RootStackParamList & MainTabParamList>>();
  const startItinerary = useStartItinerary();
  const handleContinue = () => startItinerary('basket');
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
      onContinue={handleContinue}
    />
  );
}

function TalkTabScreen() {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList & MainTabParamList>>();
  const startItinerary = useStartItinerary();
  const handlePlan = () => startItinerary('dami');

  return (
    <TalkScreen
      onStartNew={() => navigation.navigate('Home')}
      onShowMap={() => navigation.navigate('Home', { showChat: true })}
      onPlan={handlePlan}
      onBrowse={() => navigation.navigate('Explore')}
      onOpenBasket={() => navigation.navigate('Basket')}
      onLogin={() => navigation.navigate('Login')}
      onPressDetail={(contentId) => navigation.navigate('ContentDetail', { contentId })}
    />
  );
}

// 탈퇴는 되돌릴 수 없는 동작이라 확인 모달을 한 번 더 거친다 — 실제로는 30일
// 유예 기간이 있지만(같은 계정으로 재로그인하면 자동 복구), 그 안내는 모달 문구로 대신한다.
function useWithdraw() {
  const { handleWithdraw } = useAppState();
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const [withdrawConfirmVisible, setWithdrawConfirmVisible] = useState(false);

  // Apple 연결을 끊고 탈퇴하는 동안 또 누르면 Apple 창이 두 번 뜬다.
  const busyRef = useRef(false);
  const [withdrawing, setWithdrawing] = useState(false);

  const confirmWithdraw = async () => {
    setWithdrawConfirmVisible(false);
    if (busyRef.current) return;
    busyRef.current = true;
    setWithdrawing(true);
    const result = await handleWithdraw();
    busyRef.current = false;
    setWithdrawing(false);
    if (result.success) {
      navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
      if (result.appleStillLinked) {
        Alert.alert(
          '탈퇴했어요',
          '아이폰 설정의 Apple 계정에서 PickTrip 연결을 직접 끊을 수 있어요.',
        );
      }
    } else if (result.message !== null) {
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

  const requestWithdraw = () => {
    if (!busyRef.current) setWithdrawConfirmVisible(true);
  };
  return { requestWithdraw, withdrawing, withdrawModal };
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
    handleLogout,
    tripReminderEnabled,
    handleToggleTripReminder,
  } = useAppState();
  const navigation = useNavigation<StackNavigationProp<RootStackParamList & MainTabParamList>>();
  // 내 정보에서는 일정 열기만 한다. 목록에서 지우기는 "전체 보기"(SavedTripsScreen) 카드에 있다.
  const { itineraryHistory, openItinerary } = useOpenSavedItinerary();
  const { requestWithdraw, withdrawing, withdrawModal } = useWithdraw();
  const { granted: aiConsentGranted } = useAiConsent();

  return (
    <>
      <ProfileContent
        isGuest={isGuest}
        companion={companion}
        stylePrefs={stylePrefs}
        selectedRegions={selectedRegions}
        itineraryHistory={itineraryHistory}
        onOpenItinerary={openItinerary}
        onOpenSavedTrips={() => navigation.navigate('SavedTrips')}
        onExplore={() => navigation.navigate('Explore')}
        onChangeCompanion={setCompanion}
        onToggleStylePref={handleToggleStylePref}
        onToggleRegion={handleToggleRegion}
        favoriteIds={favoriteIds}
        onOpenFavorites={() => navigation.navigate('Favorites')}
        onLogout={() => {
          handleLogout();
          navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
        }}
        onWithdraw={requestWithdraw}
        withdrawing={withdrawing}
        tripReminderEnabled={tripReminderEnabled}
        onToggleTripReminder={handleToggleTripReminder}
        onOpenTerms={() => navigation.navigate('Terms')}
        onOpenPrivacy={() => navigation.navigate('Privacy')}
        aiConsentGranted={aiConsentGranted}
        onRevokeAiConsent={aiConsent.revoke}
      />
      {withdrawModal}
    </>
  );
}

// iOS 26 이상(유리)에서는 시스템 탭 바를 쓴다. 누르면 커지고 끌면 손가락을 따라오며
// 탭 사이로 미끄러지는 유리 물방울은 시스템 탭 바만 그리기 때문이다.
// Android와 iOS 26 미만은 위의 캡슐 탭 바(TabBar)를 그대로 쓴다.
const NativeTab = createNativeBottomTabNavigator<MainTabParamList>();

type SfSymbolName = Extract<NativeBottomTabIcon, { type: 'sfSymbol' }>['name'];

// 고른 탭은 채운 아이콘으로 바꾼다. 시스템 앱들과 같은 방식이다.
function sfSymbolIcon(name: SfSymbolName, selectedName: SfSymbolName = name) {
  return ({ focused }: { focused: boolean }): NativeBottomTabIcon => ({
    type: 'sfSymbol',
    name: focused ? selectedName : name,
  });
}

// 탭 화면마다 안전 영역을 새로 잰다. 시스템 탭 바 안에서는 아래 안전 영역에 탭 바 높이가
// 들어 있어서(iPhone 16 Pro에서 34 → 83), 화면들은 insets.bottom만으로 탭 바 위 여백을 잡는다.
// 탭 화면 안에서 띄우는 Modal도 이 값을 물려받는다. Modal은 탭 바가 없는 별도 창이므로
// Modal 안에서는 useSafeAreaInsets의 bottom을 쓰지 말고 고정 여백을 쓴다.
function withTabBarInsets(Screen: ComponentType) {
  return function TabBarInsetsScreen() {
    return (
      <SafeAreaProvider>
        <Screen />
      </SafeAreaProvider>
    );
  };
}

const NativeHomeScreen = withTabBarInsets(HomeTabScreen);
const NativeExploreScreen = withTabBarInsets(ExploreTabScreen);
const NativeTalkScreen = withTabBarInsets(TalkTabScreen);
const NativeBasketScreen = withTabBarInsets(BasketTabScreen);
const NativeProfileScreen = withTabBarInsets(ProfileTabScreen);

function NativeTabNavigator() {
  const { selectedIds } = useAppState();

  return (
    <NativeTab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: COLORS.coral500,
        tabBarBadgeStyle: { backgroundColor: COLORS.coral500 },
        // 각 화면이 떠 있는 앱 바와 탭 바만큼 여백을 직접 준다. 시스템이 한 번 더 더하지 않게 끈다.
        overrideScrollViewContentInsetAdjustmentBehavior: false,
        // 탭 바가 줄어들면 높이가 바뀌어 홈 입력창·바구니 버튼이 어긋난다. 설계대로 줄이지 않는다.
        tabBarMinimizeBehavior: 'none',
      }}
    >
      <NativeTab.Screen
        name="Home"
        component={NativeHomeScreen}
        options={{ title: '홈', tabBarIcon: sfSymbolIcon('house', 'house.fill') }}
      />
      <NativeTab.Screen
        name="Explore"
        component={NativeExploreScreen}
        options={{ title: '탐색', tabBarIcon: sfSymbolIcon('magnifyingglass') }}
      />
      <NativeTab.Screen
        name="Talk"
        component={NativeTalkScreen}
        options={{ title: '대화', tabBarIcon: sfSymbolIcon('bubble.left', 'bubble.left.fill') }}
      />
      <NativeTab.Screen
        name="Basket"
        component={NativeBasketScreen}
        options={{
          title: '바구니',
          tabBarIcon: sfSymbolIcon('basket', 'basket.fill'),
          tabBarBadge: selectedIds.length > 0 ? selectedIds.length : undefined,
        }}
      />
      <NativeTab.Screen
        name="Profile"
        component={NativeProfileScreen}
        options={{ title: '내 정보', tabBarIcon: sfSymbolIcon('person', 'person.fill') }}
      />
    </NativeTab.Navigator>
  );
}

export function MainTabNavigator() {
  if (LIQUID_GLASS) return <NativeTabNavigator />;
  return (
    // top은 각 탭 화면이 직접 처리한다 — 탭마다 상태바 뒤 배경색이 달라서다.
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <Tab.Navigator
        tabBar={(props) => <CustomTabBar {...props} />}
        screenOptions={{ headerShown: false }}
      >
        <Tab.Screen name="Home" component={HomeTabScreen} />
        <Tab.Screen name="Explore" component={ExploreTabScreen} />
        <Tab.Screen name="Talk" component={TalkTabScreen} />
        <Tab.Screen name="Basket" component={BasketTabScreen} />
        <Tab.Screen name="Profile" component={ProfileTabScreen} />
      </Tab.Navigator>
    </ScreenContainer>
  );
}
