import { useQueryClient } from '@tanstack/react-query';
import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import { useBasket } from '../hooks/useBasket';
import { CURRENT_USER_QUERY_KEY } from '../hooks/useCurrentUser';
import { aiConsent } from '../services/aiConsent';
import { toErrorMessage } from '../services/apiError';
import { disconnectApple } from '../services/appleDisconnect';
import { promptLogin } from '../services/authPrompt';
import { logout } from '../services/authService';
import { hasStoredSession } from '../services/authStorage';
import { deleteSavedItinerary } from '../services/deleteSavedItinerary';
import { addFavorite, getFavoriteIds, removeFavorite } from '../services/favoriteApi';
import {
  loadHiddenItineraryIds,
  type SavedItinerarySummary,
} from '../services/itineraryHistoryStorage';
import { listItineraryPlans } from '../services/itineraryService';
import { completeLogout, completeWithdraw } from '../services/loginTransition';
import {
  cancelAllTripReminders,
  ensureNotificationPermission,
  scheduleTripReminder,
} from '../services/notifications';
import {
  loadRecentlyViewedIds,
  recordRecentlyViewed as recordRecentlyViewedStorage,
} from '../services/recentlyViewedStorage';
import { readTalkOwner } from '../services/talkOwner';
import { deleteAllTalks } from '../services/talkStorage';
import { loadTripReminderEnabled, saveTripReminderEnabled } from '../services/tripReminderStorage';
import { withdrawAccount } from '../services/userService';
import type { BasketItem } from '../types/basket';
import type { CompanionType, StylePreference } from '../types/companion';
import type { Content } from '../types/content';
import type { GenerateMode, ItineraryStop, TravelMode } from '../types/itinerary';
import type { Priority } from '../types/priority';
import type { TripDate } from '../types/trip';
import type { CurrentUser } from '../types/user';
import { type DamiSnapshot, snapshotOf } from '../utils/damiChanges';
import { restoreStartDate, toDateString, toDurationType } from '../utils/tripDate';
import { type Decided, type DecidedKey, NOTHING_DECIDED } from '../utils/tripDecided';

export type { TripDate };

// 기기 저장소·알림 예약처럼 기다리지 않고 던져두는 작업의 실패는 화면 흐름을 막지 않고 경고만 남긴다.
const warnOnFailure = (label: string) => (error: unknown) =>
  console.warn(`[app-state] ${label} 실패`, error);

interface AppStateValue {
  isGuest: boolean;
  setIsGuest: (value: boolean) => void;
  isAuthLoading: boolean;
  selectedRegions: string[];
  setSelectedRegions: (value: string[]) => void;
  handleToggleRegion: (regionId: string) => void;
  handleSelectRegion: (regionId: string) => void;
  tripDate: TripDate | null;
  // 사용자가 실제로 날짜를 고르는 지점에서만 쓴다 — 일차별 시작 시각(dayStartTimesByDay)도
  // 같이 비워서, 이전 여행에서 지정한 값이 새 여행에 조용히 실리지 않게 한다.
  handleChangeTripDate: (value: TripDate) => void;
  companion: CompanionType | null;
  setCompanion: (value: CompanionType | null) => void;
  stylePrefs: StylePreference[];
  setStylePrefs: (value: StylePreference[]) => void;
  handleToggleStylePref: (pref: StylePreference) => void;
  // 일정 생성(POST /itineraries/generate)이 만들 이동수단별 안(variant) 목록. 바구니 조건과
  // 달리 서버에 동기화하지 않는 순수 요청 파라미터라 updateConditions에는 안 실어 보낸다.
  travelModes: TravelMode[];
  setTravelModes: (value: TravelMode[]) => void;
  handleToggleTravelMode: (mode: TravelMode) => void;
  // AI 일정 생성 모드. 바구니에서 장소를 직접 바꾸게 되어 AUGMENT 토글을 없애고 STRICT로 고정한다.
  generateMode: GenerateMode;
  // 시작 장소 고정(Phase 5). 바구니에 담은 장소 중 하나를 골라두면 그 장소부터 일정을
  // 시작한다. null이면 AI가 시작 장소도 알아서 정한다.
  startContentId: string | null;
  setStartContentId: (value: string | null) => void;
  // 일차별 하루 시작 시각("HH:mm"). 키는 일차 번호(1부터). 값이 없는 일차는 서버 기본값
  // (09:00)으로 시작한다. 바구니 항목이 아니라 생성 요청 파라미터라 travelModes와 같은
  // 자리에 둔다(세션 상태, 기기 저장 안 함).
  dayStartTimesByDay: Record<number, string>;
  setDayStartTimesByDay: (value: Record<number, string>) => void;
  itineraryHistory: SavedItinerarySummary[];
  recordSavedItinerary: (summary: SavedItinerarySummary) => void;
  removeSavedItinerary: (itineraryId: string) => Promise<void>;
  favoriteIds: string[];
  handleToggleFavorite: (content: Content) => void;
  recentlyViewedIds: string[];
  recordRecentlyViewed: (contentId: string) => void;
  tripReminderEnabled: boolean;
  handleToggleTripReminder: (enabled: boolean) => void;
  initialStops: ItineraryStop[] | undefined;
  setInitialStops: (value: ItineraryStop[] | undefined) => void;
  initialItineraryId: string | undefined;
  setInitialItineraryId: (value: string | undefined) => void;
  // 저장된 일정을 "수정"으로 열었을 때 원래 이름. 저장 모달의 기본값으로 써서, 그냥 저장만
  // 다시 눌러도 제목이 "나만의 여행 일정"으로 바뀌어버리지 않게 한다.
  initialItineraryTitle: string | undefined;
  setInitialItineraryTitle: (value: string | undefined) => void;
  // 만들 일정에서 동행을 뺄지. 담이에서 시작했는데 동행을 정하지 않은 경우다.
  skipCompanion: boolean;
  setSkipCompanion: (value: boolean) => void;
  isBasketLoading: boolean;
  hasBasketItems: boolean;
  selectedIds: string[];
  priorities: Record<string, Priority>;
  // 사용자가 직접 지정한 희망 체류시간(분). 지정 안 했으면 null(콘텐츠 타입별 기본값을 따름).
  stayMinutesByContentId: Record<string, number | null>;
  itemIdByContentId: Record<string, string>;
  // 성공하면 true. 실패는 여기서 알림으로 알리고 false를 돌려준다(담이 채팅이 성공 안내를 띄울지 정한다).
  handleToggleContent: (content: Content) => Promise<boolean>;
  addItem: (content: Content, priority: Priority) => Promise<void>;
  removeItem: (itemId: string) => Promise<void>;
  updateItemPriority: (itemId: string, priority: Priority) => Promise<void>;
  updateItemStayMinutes: (itemId: string, minutes: number) => Promise<void>;
  // 일정 저장에 성공하면 바구니를 비울 때 쓴다(RootNavigator ItineraryGate).
  clearItems: () => Promise<void>;
  // 담이 action 적용용. 지역을 하나로 좁히고, 바구니가 있으면 비우는 것까지 기다린다.
  setTripRegion: (regionId: string) => Promise<void>;
  addPlaces: (contents: Content[]) => Promise<void>;
  removePlaces: (contentIds: string[]) => Promise<void>;
  // 담이 요청(buildDamiTrip)에 이름·우선순위·머무는 시간을 싣기 위해 노출한다.
  basketItems: BasketItem[];
  // 담이 대화 세대. 로그아웃·새 일정에서 올려 대화를 비우고, 그 전에 보낸 요청의 답을 버리게 한다.
  // getDamiEpoch는 ref를 읽어서, 멈춘 렌더 값을 들고 있는 비동기 코드도 최신 값을 본다.
  damiEpoch: number;
  getDamiEpoch: () => number;
  // 새 세대를 돌려준다.
  resetDamiChat: () => number;
  // 담이 변경 카드의 "이전·이후" 비교와 되돌리기용. 렌더마다 지금 여행 상태로 만든다.
  damiSnapshot: DamiSnapshot;
  // decided를 주면 정한 값도 함께 되돌린다.
  restoreDamiSnapshot: (s: DamiSnapshot, decided?: Decided) => Promise<void>;
  // 이 대화에서 정한 여행 값. 앱을 켜며 되돌린 지난 여행의 값은 정한 것이 아니다.
  // 화면은 값과 함께 바뀌는 decided를 쓰고, getDecided는 렌더를 기다리지 않은 지금 값을 준다.
  decided: Decided;
  getDecided: () => Decided;
  setDecided: (value: Decided) => void;
  updateConditions: (input: {
    regionId: string | null;
    travelDate: string | null;
    duration: number | null;
    companion: CompanionType | null;
    stylePrefs: StylePreference[];
  }) => Promise<void>;
  resetSessionState: () => void;
  handleLogout: () => void;
  handleWithdraw: () => Promise<WithdrawResult>;
}

// message가 없는 실패는 사용자가 Apple 창이나 그 뒤의 확인 창에서 그만둔 것이다.
// appleStillLinked: 탈퇴는 됐지만 Apple 쪽 로그인 연결을 끊지 못했다.
type WithdrawResult =
  | { success: true; appleStillLinked: boolean }
  | { success: false; message: string | null };

// 아이폰에서 Apple 계정을 로그아웃한 사람도 탈퇴는 할 수 있어야 한다.
const confirmWithdrawWithoutApple = () =>
  new Promise<boolean>((resolve) => {
    Alert.alert(
      'Apple 계정을 확인하지 못했어요',
      '그래도 탈퇴할 수 있어요. Apple 로그인 연결은 남으니 나중에 아이폰 설정에서 직접 끊어 주세요.',
      [
        { text: '취소', style: 'cancel', onPress: () => resolve(false) },
        { text: '그래도 탈퇴', style: 'destructive', onPress: () => resolve(true) },
      ],
    );
  });

const AppStateContext = createContext<AppStateValue | null>(null);

export function AppStateProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  // 온보딩 없이 메인보드로 바로 진입하므로, 별도 로그인 전까지는 게스트 상태로 시작한다.
  // 단 SecureStore에 토큰이 남아 있으면 아래 useEffect가 로그인 상태로 되돌린다.
  const [isGuest, setIsGuest] = useState(true);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [selectedRegions, setSelectedRegions] = useState<string[]>([]);
  const [tripDate, setTripDate] = useState<TripDate | null>(null);
  const [companion, setCompanion] = useState<CompanionType | null>(null);
  const [stylePrefs, setStylePrefs] = useState<StylePreference[]>([]);
  const [travelModes, setTravelModes] = useState<TravelMode[]>(['CAR']);
  const generateMode: GenerateMode = 'STRICT';
  const [startContentId, setStartContentId] = useState<string | null>(null);
  const [dayStartTimesByDay, setDayStartTimesByDay] = useState<Record<number, string>>({});
  const [itineraryHistory, setItineraryHistory] = useState<SavedItinerarySummary[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [recentlyViewedIds, setRecentlyViewedIds] = useState<string[]>([]);
  const [initialStops, setInitialStops] = useState<ItineraryStop[] | undefined>(undefined);
  const [initialItineraryId, setInitialItineraryId] = useState<string | undefined>(undefined);
  const [initialItineraryTitle, setInitialItineraryTitle] = useState<string | undefined>(undefined);
  const [skipCompanion, setSkipCompanion] = useState(false);
  const damiEpochRef = useRef(0);
  const [damiEpoch, setDamiEpoch] = useState(0);
  const getDamiEpoch = () => damiEpochRef.current;
  const decidedRef = useRef(NOTHING_DECIDED);
  const [decided, setDecidedState] = useState(NOTHING_DECIDED);
  const getDecided = () => decidedRef.current;
  const setDecided = (value: Decided) => {
    const current = decidedRef.current;
    if ((Object.keys(value) as DecidedKey[]).every((key) => value[key] === current[key])) return;
    decidedRef.current = value;
    setDecidedState(value);
  };
  // 사용자가 바꾸는 지점에서만 부른다. 저장된 조건을 되돌릴 때는 원시 setter를 써서 표시하지 않는다.
  const markDecided = (changed: Partial<Decided>) =>
    setDecided({ ...decidedRef.current, ...changed });
  const resetDamiChat = () => {
    damiEpochRef.current += 1;
    setDamiEpoch(damiEpochRef.current);
    setDecided(NOTHING_DECIDED);
    return damiEpochRef.current;
  };

  // 앱을 다시 켰을 때 저장된 토큰으로 로그인 상태를 복원한다.
  // 이 확인이 끝나기 전에 화면을 그리면 게스트 UI가 잠깐 보였다 바뀌므로,
  // isAuthLoading을 진입 게이트(RootNavigator의 AuthGate)에서 기다린다.
  useEffect(() => {
    let cancelled = false;

    void hasStoredSession()
      .then((restored) => {
        if (cancelled || !restored) return;
        setIsGuest(false);
      })
      .finally(() => {
        if (!cancelled) setIsAuthLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // "저장한 여행" 목록은 계정 기준 서버 API(GET /itineraries)에서 받아온다. 찜하기(favoriteIds)와
  // 같은 패턴: 로그인 여부가 확정되기 전엔 기다리고, 게스트는 서버에 저장한 게 있을 수 없으니
  // 빈 목록으로 둔다. 로그인하면 이 effect가 isGuest 변화를 감지해 다시 불러온다.
  // 예전에 이 기기에서 숨긴 id는 매번 이 목록에서 걸러낸다
  // (자세한 배경은 services/itineraryHistoryStorage.ts 참고).
  useEffect(() => {
    if (isAuthLoading) return;
    if (isGuest) {
      setItineraryHistory([]);
      return;
    }
    let cancelled = false;
    Promise.all([listItineraryPlans(), loadHiddenItineraryIds()])
      .then(([list, hiddenIds]) => {
        if (cancelled) return;
        const hidden = new Set(hiddenIds);
        setItineraryHistory(list.filter((item) => !hidden.has(item.itineraryId)));
      })
      .catch(() => {
        // 목록을 못 불러와도 조용히 빈 상태로 둔다 — 화면을 다시 열면 재시도된다.
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthLoading, isGuest]);

  // 방금 저장한 일정을 서버를 다시 조회하지 않고 목록 맨 앞에 바로 반영한다(낙관적 업데이트).
  const recordSavedItinerary = (summary: SavedItinerarySummary) => {
    setItineraryHistory((prev) => [
      summary,
      ...prev.filter((item) => item.itineraryId !== summary.itineraryId),
    ]);
  };

  // 낙관적으로 지우지 않는다. 실패했는데 목록에서 사라지면 지워진 줄 안다.
  const removeSavedItinerary = (itineraryId: string) =>
    deleteSavedItinerary(itineraryId, (deletedId) =>
      setItineraryHistory((prev) => prev.filter((item) => item.itineraryId !== deletedId)),
    );

  // 여행 리마인더는 서버 없이 기기에 로컬로 예약하는 알림이라(services/notifications.ts 참고),
  // 켜짐 여부만 기기에 저장해두고 앱을 다시 켤 때 복원한다.
  const [tripReminderEnabled, setTripReminderEnabled] = useState(false);

  useEffect(() => {
    loadTripReminderEnabled()
      .then(setTripReminderEnabled)
      .catch(warnOnFailure('리마인더 설정 불러오기'));
  }, []);

  // 켜져 있으면 저장한 여행이 바뀔 때마다(새로 저장/삭제) 예약을 최신 상태로 다시 맞춘다.
  // 꺼져 있으면 예약해뒀던 걸 전부 취소한다.
  useEffect(() => {
    if (!tripReminderEnabled) {
      cancelAllTripReminders().catch(warnOnFailure('리마인더 취소'));
      return;
    }
    for (const item of itineraryHistory) {
      scheduleTripReminder(item).catch(warnOnFailure('리마인더 예약'));
    }
  }, [tripReminderEnabled, itineraryHistory]);

  const handleToggleTripReminder = async (enabled: boolean) => {
    if (enabled) {
      const granted = await ensureNotificationPermission();
      if (!granted) {
        Alert.alert(
          '알림 권한이 필요해요',
          '기기 설정에서 PickTrip의 알림 권한을 허용한 뒤 다시 시도해주세요.',
        );
        return;
      }
    }
    setTripReminderEnabled(enabled);
    saveTripReminderEnabled(enabled).catch(warnOnFailure('리마인더 설정 저장'));
  };

  // 찜하기는 로그인 계정 기준 서버 API다(로그인 상태가 결정되기 전엔 기다린다).
  // 게스트는 찜한 게 있을 수 없으므로 빈 목록으로 둔다 — 로그인하면 이 effect가
  // isGuest 변화를 감지해 서버에서 다시 불러온다.
  useEffect(() => {
    if (isAuthLoading) return;
    if (isGuest) {
      setFavoriteIds([]);
      return;
    }
    let cancelled = false;
    getFavoriteIds()
      .then((ids) => {
        if (!cancelled) setFavoriteIds(ids);
      })
      .catch(() => {
        // 목록을 못 불러와도 조용히 빈 상태로 둔다 — 화면을 다시 열면 재시도된다.
      });
    return () => {
      cancelled = true;
    };
  }, [isAuthLoading, isGuest]);

  // "최근에 본"은 계정이 아니라 기기 기준 로컬 히스토리라(services/recentlyViewedStorage.ts
  // 참고), 로그인 여부와 상관없이 앱을 켤 때 한 번만 불러온다.
  useEffect(() => {
    loadRecentlyViewedIds()
      .then(setRecentlyViewedIds)
      .catch(warnOnFailure('최근 본 콘텐츠 불러오기'));
  }, []);

  const recordRecentlyViewed = (contentId: string) => {
    setRecentlyViewedIds((prev) => [contentId, ...prev.filter((id) => id !== contentId)]);
    recordRecentlyViewedStorage(contentId).catch(warnOnFailure('최근 본 콘텐츠 저장'));
  };

  const handleToggleFavorite = async (content: Content) => {
    if (isGuest) {
      promptLogin();
      return;
    }
    const wasFavorited = favoriteIds.includes(content.id);
    // 낙관적 업데이트: 서버 응답을 기다리지 않고 화면부터 반영하고, 실패하면 되돌린다.
    setFavoriteIds((prev) =>
      wasFavorited ? prev.filter((id) => id !== content.id) : [...prev, content.id],
    );
    try {
      if (wasFavorited) {
        await removeFavorite(content.id);
      } else {
        await addFavorite(content);
      }
    } catch (error) {
      setFavoriteIds((prev) =>
        wasFavorited ? [...prev, content.id] : prev.filter((id) => id !== content.id),
      );
      Alert.alert('찜하기 실패', toErrorMessage(error, '잠시 후 다시 시도해주세요.'));
    }
  };

  const {
    basket,
    isLoading: isBasketLoading,
    addItem,
    removeItem,
    clearItems,
    replaceItems,
    updateItemPriority,
    updateItemStayMinutes,
    updateConditions,
  } = useBasket();

  // 여행 조건(지역·날짜·동행·스타일)은 바구니와 같은 곳에 저장한다.
  // 바구니 로딩이 끝나면 1회만 화면 상태로 되돌린다.
  const hasRestoredConditions = useRef(false);

  useEffect(() => {
    if (isBasketLoading || !basket || hasRestoredConditions.current) return;
    hasRestoredConditions.current = true;

    const conditions = basket.conditions;
    if (conditions.region) setSelectedRegions([conditions.region]);
    setCompanion(conditions.companion);
    setStylePrefs(conditions.stylePrefs);
    if (conditions.travelDate) {
      // 오늘 이후로 저장된 시작일은 재시작해도 유지하고, 이미 지난 날짜만 오늘로 맞춘다.
      const nights = conditions.duration ?? 0;
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      setTripDate({
        startDate: restoreStartDate(conditions.travelDate, today),
        durationType: toDurationType(nights),
        nights,
      });
    }
  }, [isBasketLoading, basket]);

  // 조건이 바뀌면 저장한다. 복원 전에 쓰면 초기 빈 값이 저장된 값을 덮어쓰므로
  // 복원이 끝난 뒤부터만 쓴다.
  useEffect(() => {
    if (!hasRestoredConditions.current) return;
    updateConditions({
      regionId: selectedRegions[0] ?? null,
      travelDate: tripDate ? toDateString(tripDate.startDate) : null,
      duration: tripDate?.nights ?? null,
      companion,
      stylePrefs,
    }).catch(warnOnFailure('여행 조건 저장'));
  }, [selectedRegions, tripDate, companion, stylePrefs, updateConditions]);

  const basketItems = basket?.items ?? [];
  const selectedIds = basketItems.map((item) => item.contentId);
  const priorities = Object.fromEntries(basketItems.map((item) => [item.contentId, item.priority]));
  // 옛 버전에서 저장된 로컬 바구니엔 이 필드가 아예 없을 수 있어(services/basketStorage.ts
  // 참고) ?? null로 방어한다.
  const stayMinutesByContentId = Object.fromEntries(
    basketItems.map((item) => [item.contentId, item.desiredStayMinutes ?? null]),
  );
  const itemIdByContentId = Object.fromEntries(
    basketItems.map((item) => [item.contentId, item.itemId]),
  );

  // 고정해둔 시작 장소가 바구니에서 빠지면(삭제/지역 변경으로 바구니 비움 등) 선택을 초기화한다.
  useEffect(() => {
    if (startContentId && !selectedIds.includes(startContentId)) {
      setStartContentId(null);
    }
  }, [selectedIds, startContentId]);

  // 일차별 시작 시각은 "이번 여행"에만 의미가 있다. 지역·날짜를 실제로 바꾸는 지점
  // (handleChangeTripDate·handleToggleRegion·handleSelectRegion)에서 직접 비운다 —
  // selectedRegions/tripDate를 지켜보는 반응형 effect로 하면 복원 시점에도 값이 "바뀌어"
  // 보여서 예외 처리가 필요해지고, effect 의존성 배열에 쓰기만 하고 안 읽는 파생값을
  // 넣어야 해서 지저분해진다.
  const handleChangeTripDate = (value: TripDate) => {
    setTripDate(value);
    setDayStartTimesByDay({});
    markDecided({ tripDate: true, departTime: false });
  };

  const handleChangeCompanion = (value: CompanionType | null) => {
    setCompanion(value);
    markDecided({ companion: value !== null });
  };

  const handleChangeDayStartTimes = (value: Record<number, string>) => {
    setDayStartTimesByDay(value);
    markDecided({ departTime: Object.keys(value).length > 0 });
  };

  // 담은 곳이 있으면 그 지역으로 가려는 것이다.
  const handleAddItem = (content: Content, priority: Priority) => {
    markDecided({ region: true });
    return addItem(content, priority);
  };

  const handleToggleContent = async (content: Content) => {
    try {
      const existingItemId = itemIdByContentId[content.id];
      if (existingItemId) {
        await removeItem(existingItemId);
      } else {
        await handleAddItem(content, 'good');
      }
      return true;
    } catch (error) {
      const message =
        error && typeof error === 'object' && 'message' in error
          ? String((error as { message: unknown }).message)
          : String(error);
      Alert.alert('바구니 처리 실패', message);
      return false;
    }
  };

  // 복수 선택(체크박스 방식) 지역 토글 — 프로필의 "선호 지역"과 탐색 화면의 지역 칩이
  // 같은 selectedRegions를 공유하며 이 함수를 그대로 쓴다. 둘 중 어디서 바꾸든 FOR YOU
  // 추천·바구니가 같은 기준으로 맞춰진다.
  const handleToggleRegion = (regionId: string) => {
    const isSelecting = !selectedRegions.includes(regionId);
    // 담아둔 콘텐츠는 특정 지역에 속해있으므로, 새 지역을 고르면 이전 지역 것과 섞이지
    // 않도록 바구니를 비운다. 지역 해제(선택 취소)는 그냥 둔다.
    if (isSelecting) {
      if (basketItems.length > 0) clearItems().catch(warnOnFailure('바구니 비우기'));
      // 이전 여행에서 지정한 일차별 시작 시각이 새 지역(=새 여행)에 조용히 실리지 않게 한다.
      setDayStartTimesByDay({});
      markDecided({ region: true, departTime: false });
    } else if (selectedRegions.length === 1) {
      markDecided({ region: false });
    }
    setSelectedRegions((prev) =>
      isSelecting ? [...prev, regionId] : prev.filter((id) => id !== regionId),
    );
  };

  // 홈의 "어디부터 둘러볼까요?" 지역 카드는 프로필의 "선호 지역"(복수 선택 체크박스)과 달리
  // 한 번에 하나만 고르는 단일 선택이다 — 지역을 고르면 그 지역 하나로 선택을 통째로
  // 바꾸고(기존 다중 선택은 대체됨), 다른 지역 바구니 아이템과 섞이지 않도록 handleToggleRegion과
  // 같은 규칙으로 바구니를 비운다.
  const handleSelectRegion = (regionId: string) => {
    if (selectedRegions.includes(regionId)) {
      // 지난 여행과 같은 지역을 골라도 정한 것이다.
      markDecided({ region: true });
      return;
    }
    if (basketItems.length > 0) {
      clearItems().catch(warnOnFailure('바구니 비우기'));
    }
    // 이전 여행에서 지정한 일차별 시작 시각이 새 지역(=새 여행)에 조용히 실리지 않게 한다.
    setDayStartTimesByDay({});
    setSelectedRegions([regionId]);
    markDecided({ region: true, departTime: false });
  };

  // handleSelectRegion과 달리 이미 고른 지역이어도 한 곳으로 좁히고, 바구니 비우기를 기다린다 —
  // 같은 턴에 이어서 담는 장소가 비우기보다 먼저 들어가면 함께 지워진다.
  const setTripRegion = async (regionId: string) => {
    setSelectedRegions([regionId]);
    setDayStartTimesByDay({});
    markDecided({ region: true, departTime: false });
    if (basketItems.length > 0) await clearItems();
  };

  // addItem이 최신 바구니 기준으로 이미 담긴 것을 건너뛴다. 담이가 준 순서대로 담으려고 하나씩 기다린다.
  // 표시는 저장을 기다리기 전에 한 번만 한다. 담는 사이에 대화가 새로 시작되면 새 대화에 남는다.
  const addPlaces = async (contents: Content[]) => {
    if (contents.length) markDecided({ region: true });
    for (const content of contents) {
      await addItem(content, 'good');
    }
  };

  const removePlaces = async (contentIds: string[]) => {
    for (const contentId of contentIds) {
      const itemId = itemIdByContentId[contentId];
      if (itemId) await removeItem(itemId);
    }
  };

  const damiSnapshot = snapshotOf({
    selectedRegions,
    tripDate,
    dayStartTimesByDay,
    companion,
    stylePrefs,
    travelModes,
    startContentId,
    // 옛 로컬 바구니엔 desiredStayMinutes가 없을 수 있다. null로 맞춰야 canUndo가 "지정 안 함"으로 본다.
    basketItems: basketItems.map((item) => ({
      ...item,
      desiredStayMinutes: item.desiredStayMinutes ?? null,
    })),
  });

  // 날짜는 원시 setTripDate로 돌린다 — handleChangeTripDate는 일차별 시작 시각을 비운다.
  // 시작 장소는 바구니를 돌린 뒤에 둔다. 먼저 두면 "바구니에 없는 시작 장소" effect가 지운다.
  // 저장이 실패해도 화면의 바구니는 이미 돌아갔으므로 시작 장소도 함께 돌린다(finally).
  const restoreDamiSnapshot = async (s: DamiSnapshot, restored?: Decided) => {
    if (restored) setDecided(restored);
    setSelectedRegions(s.selectedRegions);
    setTripDate(s.tripDate);
    setDayStartTimesByDay(s.dayStartTimesByDay);
    setCompanion(s.companion);
    setStylePrefs(s.stylePrefs);
    setTravelModes(s.travelModes);
    try {
      await replaceItems(s.basketItems);
    } finally {
      setStartContentId(s.startContentId);
    }
  };

  const handleToggleStylePref = (pref: StylePreference) => {
    setStylePrefs((prev) =>
      prev.includes(pref) ? prev.filter((p) => p !== pref) : [...prev, pref],
    );
  };

  const handleToggleTravelMode = (mode: TravelMode) => {
    setTravelModes((prev) => {
      if (!prev.includes(mode)) return [...prev, mode];
      // 최소 하나는 선택된 상태를 유지한다 — 다 해제하면 이동수단 없이 생성을 시도하게 된다.
      if (prev.length === 1) return prev;
      return prev.filter((m) => m !== mode);
    });
  };

  const resetSessionState = () => {
    // 로그아웃/세션 만료 시 인증 관련 상태만 초기화한다.
    // 지역·날짜·동행 같은 여행 취향은 로그인 여부와 무관하게 메인보드에 남아있어야 하므로 건드리지 않는다.
    setIsGuest(true);
    setInitialStops(undefined);
    setInitialItineraryId(undefined);
    setInitialItineraryTitle(undefined);
    // 다음에 로그인한 계정을 앞 계정의 정보(이름·로그인 수단)로 다루지 않게 한다.
    queryClient.removeQueries({ queryKey: CURRENT_USER_QUERY_KEY });
    // 다음 사용자에게 앞 사용자의 대화가 보이지 않게 하고, 응답 대기 중이던 답도 버린다.
    resetDamiChat();
  };

  const handleLogout = () =>
    completeLogout({
      logout: () => {
        logout().catch(warnOnFailure('로그아웃'));
      },
      resetSessionState,
      clearItems,
    });

  const handleWithdraw = async (): Promise<WithdrawResult> => {
    // 탈퇴하면 토큰이 지워져 누구의 대화인지 알 수 없으므로 먼저 읽어 둔다.
    const talkOwner = await readTalkOwner().catch(() => null);
    try {
      const user = queryClient.getQueryData<CurrentUser>(CURRENT_USER_QUERY_KEY);
      const apple = await disconnectApple(user?.provider, confirmWithdrawWithoutApple);
      if (apple === 'canceled') return { success: false, message: null };
      await withdrawAccount();
      completeWithdraw({
        resetSessionState,
        deleteTalks: async () => talkOwner && deleteAllTalks(talkOwner),
        clearItems,
        clearAiConsent: aiConsent.clear,
      });
      return { success: true, appleStillLinked: apple === 'failed' };
    } catch (error) {
      return {
        success: false,
        message: toErrorMessage(error, '탈퇴에 실패했어요. 잠시 후 다시 시도해주세요.'),
      };
    }
  };

  const value: AppStateValue = {
    isGuest,
    setIsGuest,
    isAuthLoading,
    selectedRegions,
    setSelectedRegions,
    handleToggleRegion,
    handleSelectRegion,
    tripDate,
    handleChangeTripDate,
    companion,
    setCompanion: handleChangeCompanion,
    stylePrefs,
    setStylePrefs,
    handleToggleStylePref,
    travelModes,
    setTravelModes,
    handleToggleTravelMode,
    generateMode,
    startContentId,
    setStartContentId,
    dayStartTimesByDay,
    setDayStartTimesByDay: handleChangeDayStartTimes,
    itineraryHistory,
    recordSavedItinerary,
    removeSavedItinerary,
    favoriteIds,
    handleToggleFavorite,
    recentlyViewedIds,
    recordRecentlyViewed,
    tripReminderEnabled,
    handleToggleTripReminder,
    initialStops,
    setInitialStops,
    initialItineraryId,
    setInitialItineraryId,
    initialItineraryTitle,
    setInitialItineraryTitle,
    skipCompanion,
    setSkipCompanion,
    isBasketLoading,
    hasBasketItems: basketItems.length > 0,
    selectedIds,
    priorities,
    stayMinutesByContentId,
    itemIdByContentId,
    handleToggleContent,
    addItem: handleAddItem,
    removeItem,
    updateItemPriority,
    updateItemStayMinutes,
    clearItems,
    setTripRegion,
    addPlaces,
    removePlaces,
    basketItems,
    damiEpoch,
    getDamiEpoch,
    resetDamiChat,
    damiSnapshot,
    restoreDamiSnapshot,
    decided,
    getDecided,
    setDecided,
    updateConditions,
    resetSessionState,
    handleLogout,
    handleWithdraw,
  };

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

export function useAppState(): AppStateValue {
  const context = useContext(AppStateContext);
  if (!context) {
    throw new Error('useAppState must be used within AppStateProvider');
  }
  return context;
}
