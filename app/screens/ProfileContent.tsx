import { Ionicons } from '@expo/vector-icons';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { GlassBottomFade } from '../components/atoms/GlassBottomFade';
import { ConfirmModal } from '../components/molecules/ConfirmModal';
import { FavoritePlacesRow } from '../components/molecules/FavoritePlacesRow';
import { FloatingAppBar } from '../components/molecules/FloatingAppBar';
import { GuestLoginCard } from '../components/molecules/GuestLoginCard';
import {
  ProfileMenuGroup,
  ProfileMenuItem,
  ProfileMenuSwitchItem,
} from '../components/molecules/ProfileMenu';
import {
  SAVED_TRIP_RAIL_CARD_WIDTH,
  SavedTripRailCard,
} from '../components/molecules/SavedTripRailCard';
import { ScreenHeader } from '../components/molecules/ScreenHeader';
import { TravelPreferenceCard } from '../components/molecules/TravelPreferenceCard';
import { UpcomingTripCard } from '../components/molecules/UpcomingTripCard';
import { COLORS } from '../constants/colors';
import {
  APP_BAR_HEIGHT,
  SCREEN_SIDE_PADDING,
  SCROLL_END_GAP,
  TAB_BAR_CLEARANCE,
} from '../constants/layout';
import { PROFILE_CARD_RADIUS } from '../constants/profileTheme';
import { WORD_WRAP } from '../constants/textWrap';
import { FONT } from '../constants/typography';
import { useContentsByIds } from '../hooks/useContentsByIds';
import { useCurrentUser } from '../hooks/useCurrentUser';
import { useInlineLogin } from '../hooks/useInlineLogin';
import { useItineraryFirstStopPhotos } from '../hooks/useItineraryFirstStopPhotos';
import { useToast } from '../hooks/useToast';
import { useTopFade } from '../hooks/useTopFade';
import type { SavedItinerarySummary } from '../services/itineraryHistoryStorage';
import { LIQUID_GLASS } from '../services/liquidGlass';
import type { CompanionType, StylePreference } from '../types/companion';
import type { CurrentUser } from '../types/user';
import { glassBottomClearance, glassTopContentInset } from '../utils/glassLayout';
import { pickUpcomingTrip } from '../utils/profileSummary';

// 가로 카드는 앞쪽 몇 개만 보여 주고 나머지는 "전체 보기"로 넘긴다. 카드마다 사진을 찾느라
// 일정·콘텐츠 상세 조회가 나가므로(hooks/useItineraryFirstStopPhotos.ts) 개수를 묶어 둔다.
const SAVED_TRIP_RAIL_LIMIT = 10;
const SAVED_TRIP_RAIL_GAP = 10;
// 찜한 장소 줄에 겹쳐 보여 줄 사진 수. 이만큼만 상세를 불러온다.
const FAVORITE_PREVIEW_COUNT = 3;
// 시안 크기의 작은 글자 버튼은 누르는 영역만 44px 안팎으로 넓힌다.
const SEE_ALL_HIT_SLOP = { top: 12, bottom: 12, left: 12 };
const EMPTY_BUTTON_HIT_SLOP = { top: 7, bottom: 7, left: 8, right: 8 };

const PROVIDER_LABELS: Record<string, string> = {
  kakao: '카카오',
  google: 'Google',
  apple: 'Apple',
};

// "카카오 · 2026년 8월 1일 가입"처럼 로그인 수단과 가입일을 한 줄로 합친다.
function formatProviderJoin(user: CurrentUser): string {
  const providerLabel = PROVIDER_LABELS[user.provider.toLowerCase()] ?? user.provider;
  const joined = new Date(user.createdAt);
  const joinLabel = Number.isNaN(joined.getTime())
    ? null
    : `${joined.getFullYear()}년 ${joined.getMonth() + 1}월 ${joined.getDate()}일 가입`;
  return [providerLabel, joinLabel].filter((part): part is string => Boolean(part)).join(' · ');
}

interface ProfileContentProps {
  isGuest: boolean;
  companion: CompanionType | null;
  stylePrefs: StylePreference[];
  selectedRegions: string[];
  itineraryHistory: SavedItinerarySummary[];
  onOpenItinerary: (itineraryId: string) => void;
  // "저장한 일정"의 "전체 보기" — 전체 목록 화면(SavedTripsScreen)으로 이동한다.
  onOpenSavedTrips: () => void;
  // 저장한 일정이 없을 때 "콘텐츠 고르러 가기" — 탐색 탭으로 이동한다.
  onExplore: () => void;
  onChangeCompanion: (companion: CompanionType) => void;
  onToggleStylePref: (pref: StylePreference) => void;
  onToggleRegion: (regionId: string) => void;
  favoriteIds: string[];
  onOpenFavorites: () => void;
  onLogout: () => void;
  onWithdraw: () => void;
  // 탈퇴 요청이 끝나기를 기다리는 중인지
  withdrawing: boolean;
  tripReminderEnabled: boolean;
  onToggleTripReminder: (enabled: boolean) => void;
  onOpenTerms: () => void;
  onOpenPrivacy: () => void;
  // AI로 내용을 보내는 데 동의했는지. 동의하기 전에는 거둘 것이 없어 줄을 숨긴다.
  aiConsentGranted: boolean;
  // 거뒀으면 true
  onRevokeAiConsent: () => Promise<boolean>;
}

// 토스트를 화면 위에 띄우려고 SafeAreaView 바깥에 한 겹 더 둔다.
const Root = styled(View)`
  flex: 1;
  background-color: ${COLORS.white};
`;

// top은 여기서 직접 처리한다 — MainTabNavigator의 공유 SafeAreaView는 탭마다 상태바 뒤
// 배경이 달라 top을 비워 둔다.
const ScreenContainer = styled(SafeAreaView)`
  flex: 1;
`;

const Scroll = styled(ScrollView)`
  flex: 1;
`;

const ProfileRow = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 14px;
  padding: 6px 0 2px;
`;

const Avatar = styled(View)`
  width: 56px;
  height: 56px;
  border-radius: 28px;
  background-color: ${COLORS.coral600};
  align-items: center;
  justify-content: center;
`;

const AvatarLabel = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 22px;
  color: ${COLORS.white};
`;

const ProfileInfo = styled(View)`
  flex: 1;
`;

const ProfileName = styled(Text)`
  margin-bottom: 2px;
  font-family: ${FONT.bold};
  font-size: 17px;
  line-height: 23px;
  letter-spacing: -0.2px;
  color: ${COLORS.ink900};
`;

const Meta = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;

// 섹션 사이 26px와 제목 아래 12px를 여백(margin) 대신 안쪽 여백(padding)으로 둔다. 보이는 간격은
// 같고, "전체 보기"의 넓힌 누름 영역(hitSlop)이 부모 영역 안에 들어가야 Android에서도 눌린다.
const Section = styled(View)`
  padding-top: 26px;
`;

const SectionHead = styled(View)`
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin-top: -12px;
  padding: 12px 0;
`;

const SectionTitle = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 17px;
  line-height: 23px;
  letter-spacing: -0.2px;
  color: ${COLORS.ink900};
`;

const SectionCount = styled(Text)`
  font-family: ${FONT.semibold};
  color: ${COLORS.ink500};
`;

const SeeAllButton = styled(TouchableOpacity)`
  flex-direction: row;
  align-items: center;
  gap: 2px;
`;

const SeeAllLabel = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 13px;
  color: ${COLORS.ink500};
`;

// 가로 카드는 화면 끝까지 넘어가 보이도록 좌우 여백 밖으로 넓힌다.
const Rail = styled(ScrollView)`
  margin: 0 -${SCREEN_SIDE_PADDING}px;
`;

const EmptyBox = styled(View)`
  padding: 22px 16px;
  border-width: 1px;
  border-color: ${COLORS.lineCard};
  border-radius: ${PROFILE_CARD_RADIUS}px;
  align-items: center;
`;

const EmptyIcon = styled(View)`
  width: 44px;
  height: 44px;
  border-radius: 22px;
  margin-bottom: 10px;
  background-color: ${COLORS.bgSoft};
  align-items: center;
  justify-content: center;
`;

const EmptyTitle = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.semibold};
  font-size: 15px;
  line-height: 21px;
  color: ${COLORS.ink900};
`;

const EmptyMeta = styled(Meta)`
  margin: 2px 0 14px;
  text-align: center;
`;

const EmptyButton = styled(TouchableOpacity)`
  height: 30px;
  padding: 0 12px;
  border-radius: 15px;
  justify-content: center;
  background-color: ${COLORS.coral500};
`;

const EmptyButtonLabel = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 12px;
  color: ${COLORS.white};
`;

interface SectionHeaderProps {
  title: string;
  count?: number;
  action?: ReactNode;
}

function SectionHeader({ title, count, action }: SectionHeaderProps) {
  return (
    <SectionHead>
      <SectionTitle accessibilityRole="header">
        {title}
        {count !== undefined && <SectionCount> {count}</SectionCount>}
      </SectionTitle>
      {action}
    </SectionHead>
  );
}

export function ProfileContent({
  isGuest,
  companion,
  stylePrefs,
  selectedRegions,
  itineraryHistory,
  onOpenItinerary,
  onOpenSavedTrips,
  onExplore,
  onChangeCompanion,
  onToggleStylePref,
  onToggleRegion,
  favoriteIds,
  onOpenFavorites,
  onLogout,
  onWithdraw,
  withdrawing,
  tripReminderEnabled,
  onToggleTripReminder,
  onOpenTerms,
  onOpenPrivacy,
  aiConsentGranted,
  onRevokeAiConsent,
}: ProfileContentProps) {
  const insets = useSafeAreaInsets();
  const { showToast, toast } = useToast(insets.top + APP_BAR_HEIGHT + 8);
  // 유리 화면에서 본문 위에 떠 있는 앱 바의 실제 높이. 첫 측정 전에는 기본값을 쓴다.
  const [barHeight, setBarHeight] = useState(APP_BAR_HEIGHT);
  const topFade = useTopFade();
  const { user } = useCurrentUser(!isGuest);
  const { loginInline, appleConfirm } = useInlineLogin();
  const displayName = isGuest ? '게스트님' : (user?.nickname ?? '불러오는 중...');
  const profileMeta = isGuest ? '게스트로 둘러보는 중' : user ? formatProviderJoin(user) : null;

  const upcoming = pickUpcomingTrip(itineraryHistory, new Date());
  const railTrips = itineraryHistory.slice(0, SAVED_TRIP_RAIL_LIMIT);
  const railPhotos = useItineraryFirstStopPhotos(railTrips.map((item) => item.itineraryId));
  const { contents: favoritePreviews } = useContentsByIds(
    favoriteIds.slice(0, FAVORITE_PREVIEW_COUNT),
  );

  // 리마인더는 알림 권한이 거부되면 켜지지 않는다. 그래서 누른 순간이 아니라 실제 값이
  // 누른 대로 바뀌었을 때만 안내를 띄운다.
  const pendingReminder = useRef<boolean | null>(null);
  useEffect(() => {
    if (pendingReminder.current !== tripReminderEnabled) return;
    pendingReminder.current = null;
    showToast(tripReminderEnabled ? '여행 리마인더를 켰어요' : '여행 리마인더를 껐어요');
  }, [tripReminderEnabled, showToast]);

  const [confirmingRevoke, setConfirmingRevoke] = useState(false);
  const handleRevokeConsent = async () => {
    setConfirmingRevoke(false);
    showToast(
      (await onRevokeAiConsent())
        ? 'AI 이용 동의를 거뒀어요'
        : '거두지 못했어요. 다시 시도해 주세요',
    );
  };

  const handleToggleReminder = (next: boolean) => {
    pendingReminder.current = next;
    onToggleTripReminder(next);
  };

  const handleChangeCompanion = (next: CompanionType) => {
    if (next === companion) return;
    onChangeCompanion(next);
    showToast('여행 취향을 바꿨어요');
  };

  const handleToggleStylePref = (pref: StylePreference) => {
    onToggleStylePref(pref);
    showToast('여행 취향을 바꿨어요');
  };

  const handleToggleRegion = (regionId: string) => {
    onToggleRegion(regionId);
    showToast('여행 취향을 바꿨어요');
  };

  return (
    <Root>
      {/* 유리 화면은 앱 바를 본문 위에 띄우고 위쪽 인셋을 직접 쓴다. */}
      <ScreenContainer edges={LIQUID_GLASS ? [] : ['top']}>
        <FloatingAppBar scrolled={topFade.scrolled} onBarHeight={setBarHeight}>
          <ScreenHeader title="내 정보" />
        </FloatingAppBar>
        <Scroll
          {...topFade.scrollProps}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingTop: LIQUID_GLASS ? glassTopContentInset(insets.top, barHeight, 4) : 4,
            paddingHorizontal: SCREEN_SIDE_PADDING,
            // 하단 여백은 플로팅 탭바가 가리는 높이에, 시안처럼 마지막 목록과 탭바 사이를 조금 더 띄운다.
            paddingBottom: LIQUID_GLASS
              ? glassBottomClearance(SCROLL_END_GAP + 16, insets.bottom)
              : TAB_BAR_CLEARANCE + 16,
          }}
        >
          <ProfileRow>
            {/* 이름 첫 글자라 화면 읽기에서는 건너뛴다(시안 aria-hidden) */}
            <Avatar accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <AvatarLabel>{displayName.charAt(0)}</AvatarLabel>
            </Avatar>
            <ProfileInfo>
              <ProfileName numberOfLines={1}>{displayName}</ProfileName>
              {profileMeta && <Meta numberOfLines={1}>{profileMeta}</Meta>}
            </ProfileInfo>
          </ProfileRow>

          {isGuest ? (
            <GuestLoginCard
              onLogin={loginInline}
              onOpenTerms={onOpenTerms}
              onOpenPrivacy={onOpenPrivacy}
            />
          ) : (
            <>
              {upcoming && (
                <UpcomingTripCard
                  trip={upcoming.trip}
                  badgeLabel={upcoming.label}
                  onPress={() => onOpenItinerary(upcoming.trip.itineraryId)}
                />
              )}

              <Section>
                <SectionHeader
                  title="저장한 일정"
                  count={itineraryHistory.length}
                  action={
                    itineraryHistory.length > 0 && (
                      <SeeAllButton
                        onPress={onOpenSavedTrips}
                        activeOpacity={0.7}
                        hitSlop={SEE_ALL_HIT_SLOP}
                        accessibilityRole="button"
                        accessibilityLabel="저장한 일정 전체 보기"
                      >
                        <SeeAllLabel>전체 보기</SeeAllLabel>
                        <Ionicons name="chevron-forward" size={14} color={COLORS.ink500} />
                      </SeeAllButton>
                    )
                  }
                />
                {itineraryHistory.length > 0 ? (
                  <Rail
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    decelerationRate="fast"
                    snapToInterval={SAVED_TRIP_RAIL_CARD_WIDTH + SAVED_TRIP_RAIL_GAP}
                    contentContainerStyle={{
                      gap: SAVED_TRIP_RAIL_GAP,
                      paddingHorizontal: SCREEN_SIDE_PADDING,
                      paddingBottom: 2,
                    }}
                  >
                    {railTrips.map((item) => (
                      <SavedTripRailCard
                        key={item.itineraryId}
                        item={item}
                        photoUrl={railPhotos[item.itineraryId]}
                        onPress={() => onOpenItinerary(item.itineraryId)}
                      />
                    ))}
                  </Rail>
                ) : (
                  <EmptyBox>
                    <EmptyIcon>
                      <Ionicons name="map-outline" size={20} color={COLORS.ink900} />
                    </EmptyIcon>
                    <EmptyTitle>아직 저장한 일정이 없어요</EmptyTitle>
                    <EmptyMeta>가고 싶은 곳을 바구니에 담으면 AI가 일정으로 만들어 줘요</EmptyMeta>
                    <EmptyButton
                      onPress={onExplore}
                      activeOpacity={0.85}
                      hitSlop={EMPTY_BUTTON_HIT_SLOP}
                      accessibilityRole="button"
                    >
                      <EmptyButtonLabel>콘텐츠 고르러 가기</EmptyButtonLabel>
                    </EmptyButton>
                  </EmptyBox>
                )}
              </Section>

              <Section>
                <FavoritePlacesRow
                  previews={favoritePreviews}
                  total={favoriteIds.length}
                  onPress={onOpenFavorites}
                />
              </Section>
            </>
          )}

          <Section>
            <TravelPreferenceCard
              companion={companion}
              stylePrefs={stylePrefs}
              selectedRegions={selectedRegions}
              onChangeCompanion={handleChangeCompanion}
              onToggleStylePref={handleToggleStylePref}
              onToggleRegion={handleToggleRegion}
            />
          </Section>

          <Section>
            <SectionHeader title="설정" />
            <ProfileMenuGroup>
              <ProfileMenuSwitchItem
                label="여행 리마인더"
                meta="출발 전에 일정을 알려 줘요"
                value={tripReminderEnabled}
                onChange={handleToggleReminder}
              />
              {aiConsentGranted && (
                <ProfileMenuItem
                  label="AI 이용 동의"
                  meta="동의했어요. 누르면 거둘 수 있어요"
                  onPress={() => setConfirmingRevoke(true)}
                />
              )}
              <ProfileMenuItem label="이용약관" onPress={onOpenTerms} chevron />
              <ProfileMenuItem label="개인정보 처리방침" onPress={onOpenPrivacy} chevron />
            </ProfileMenuGroup>
            {!isGuest && (
              <ProfileMenuGroup spaced>
                <ProfileMenuItem label="로그아웃" onPress={onLogout} />
                <ProfileMenuItem
                  label={withdrawing ? '탈퇴하는 중...' : '회원 탈퇴'}
                  onPress={onWithdraw}
                  muted
                />
              </ProfileMenuGroup>
            )}
          </Section>
        </Scroll>
        {LIQUID_GLASS && <GlassBottomFade height={insets.bottom + 24} />}
      </ScreenContainer>
      <ConfirmModal
        visible={confirmingRevoke}
        title="AI 이용 동의를 거둘까요?"
        message="담이와 대화하거나 AI로 일정을 만들 때 다시 여쭤볼게요."
        confirmLabel="거두기"
        cancelLabel="그대로 두기"
        onConfirm={handleRevokeConsent}
        onCancel={() => setConfirmingRevoke(false)}
      />
      {appleConfirm}
      {toast}
    </Root>
  );
}
