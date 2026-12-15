import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { RoundIconButton } from '../components/atoms/RoundIconButton';
import { ConfirmModal } from '../components/molecules/ConfirmModal';
import { FlowStepBar } from '../components/molecules/FlowStepBar';
import { PriorityCardSkeleton } from '../components/molecules/PriorityCardSkeleton';
import { ScreenHeader } from '../components/molecules/ScreenHeader';
import { TimeSelectModal } from '../components/molecules/TimeSelectModal';
import { TripDatePickerModal } from '../components/molecules/TripDatePickerModal';
import { CATEGORIES } from '../constants/categories';
import { COLORS } from '../constants/colors';
import { TAB_BAR_TOTAL } from '../constants/layout';
import { REGIONS } from '../constants/regions';
import { FONT } from '../constants/typography';
import { useContentSummaries } from '../hooks/useContentSummaries';
import { useContentsByIds } from '../hooks/useContentsByIds';
import type { Content } from '../types/content';
import type { TravelMode } from '../types/itinerary';
import { PRIORITY_LABELS, PRIORITY_ORDER, type Priority } from '../types/priority';
import type { TripDate } from '../types/trip';
import { mergeBasketCards } from '../utils/basketCards';
import {
  defaultStayMinutes,
  STAY_MAX_MINUTES,
  STAY_MIN_MINUTES,
  STAY_STEP_MINUTES,
} from '../utils/stayDuration';
import { buildTimeOptions } from '../utils/timeOptions';
import { formatMinutesDuration } from '../utils/tripDate';

// 탭 화면은 계속 마운트돼 있어서 값을 로컬로 복사해두면 이후 바뀐 바구니가 안 보인다 —
// 우선순위·체류시간·시작 시각은 props에서 읽고 바꿀 때마다 콜백으로 바로 저장한다.
interface BasketRefineContentProps {
  selectedIds: string[];
  // 바구니에 저장된 장소 이름. 카드 정보를 못 불러온 장소도 이름과 빼기(✕)는 보여 준다.
  basketTitles: Record<string, string | null>;
  priorities: Record<string, Priority>;
  // 사용자가 직접 지정한 희망 체류시간(분). null이면 콘텐츠 타입별 기본값을 그대로 쓴다.
  stayMinutes: Record<string, number | null>;
  selectedRegions: string[];
  tripDate: TripDate | null;
  onChangeDate: (value: TripDate) => void;
  travelModes: TravelMode[];
  onToggleTravelMode: (mode: TravelMode) => void;
  // 시작 장소 고정(Phase 5). 바구니에 담은 장소 중 하나를 고르면 AI가 그 장소부터 일정을 시작한다.
  startContentId: string | null;
  onSelectStartContent: (contentId: string | null) => void;
  // 일차별 하루 시작 시각("HH:mm"). 키는 일차 번호(1부터). 값이 없는 일차는 서버 기본값(09:00).
  dayStartTimes: Record<number, string>;
  onChangePriority: (contentId: string, priority: Priority) => void;
  onChangeStayMinutes: (contentId: string, minutes: number) => void;
  onChangeDayStartTimes: (value: Record<number, string>) => void;
  onRemove: (content: Content) => void;
  onReplace: (content: Content) => Promise<'replaced' | 'none' | 'error'>;
  onAddMore: () => void;
  onPressDetail: (contentId: string) => void;
  favoriteIds: string[];
  onToggleFavorite: (content: Content) => void;
  onContinue: () => void;
}

// 일차 시작 시각 스테퍼 범위. 서버 검증(05:00~18:00)과 맞춘다.
const DAY_START_MIN_MINUTES = 5 * 60;
const DAY_START_MAX_MINUTES = 18 * 60;
const DAY_START_STEP_MINUTES = 30;
const DAY_START_DEFAULT = '09:00';
const DAY_START_OPTIONS = buildTimeOptions('05:00', '18:00', DAY_START_STEP_MINUTES);

function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

const TRAVEL_MODE_OPTIONS: {
  id: TravelMode;
  label: string;
  icon: 'car-outline' | 'bus-outline';
}[] = [
  { id: 'CAR', label: '자동차', icon: 'car-outline' },
  { id: 'TRANSIT', label: '대중교통', icon: 'bus-outline' },
];

// 우선순위별 강조색. 카드 좌측 색 바 · 세그먼트 컨트롤 선택 상태 · 하단 범례 도트가
// 전부 이 한 맵을 같이 쓴다 — "시간 남으면"은 옅은 코랄 대신 중립 회색을 써서
// 흰 배경 위에서도 다른 상태와 뚜렷이 구분되게 한다(디자인 안 7a 기준).
const PRIORITY_COLORS: Record<Priority, { bg: string; fg: string }> = {
  must: { bg: COLORS.coral500, fg: COLORS.white },
  good: { bg: COLORS.coral100, fg: COLORS.coral700 },
  optional: { bg: COLORS.gray200, fg: COLORS.gray700 },
};

function formatDateRange(tripDate: TripDate | null): string | null {
  if (!tripDate) return null;
  const fmt = (d: Date) => `${d.getMonth() + 1}.${d.getDate()}`;
  if (tripDate.nights <= 0) return fmt(tripDate.startDate);
  const end = new Date(tripDate.startDate);
  end.setDate(end.getDate() + tripDate.nights);
  return `${fmt(tripDate.startDate)} - ${fmt(end)}`;
}

// top은 여기서 직접 처리한다 — MainTabNavigator의 공유 SafeAreaView는 홈 탭 코랄 헤더가
// 상태바 뒤까지 닿도록 top을 비워두기 때문.
const ScreenContainer = styled(SafeAreaView)`
  flex: 1;
  background-color: ${COLORS.white};
`;

const Header = styled(View)`
  padding: 4px 20px 0;
`;

const EmptyText = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 15px;
  color: ${COLORS.gray500};
  text-align: center;
  margin-top: 60px;
`;

const OutlineButton = styled(TouchableOpacity)`
  align-self: center;
  border-width: 1px;
  border-color: ${COLORS.coral500};
  border-radius: 8px;
  padding-vertical: 8px;
  padding-horizontal: 16px;
  margin-top: 12px;
`;

const OutlineButtonLabel = styled(Text)`
  color: ${COLORS.coral500};
  font-size: 14px;
  font-family: ${FONT.medium};
`;

// 지역/날짜/담은 수 + 이동수단을 한 카드로 묶고, 행 사이는 구분선으로만 나눈다.
const SettingsCard = styled(View)`
  background-color: ${COLORS.white};
  border-radius: 18px;
  border-width: 1px;
  border-color: ${COLORS.gray200};
  margin: 12px 20px 0;
  overflow: hidden;
`;

const SettingsRow = styled(View)`
  flex-direction: row;
  align-items: center;
  padding: 14px 16px;
  gap: 10px;
`;

const SettingsDivider = styled(View)`
  height: 1px;
  background-color: ${COLORS.gray100};
`;

const SummaryLeftGroup = styled(View)`
  flex: 1;
  min-width: 0;
  flex-direction: row;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
`;

const SummaryItem = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 5px;
`;

const SummaryText = styled(Text)`
  font-size: 13px;
  font-family: ${FONT.semibold};
  color: ${COLORS.gray900};
`;

const SummaryDivider = styled(View)`
  width: 1px;
  height: 12px;
  background-color: ${COLORS.gray200};
`;

const SummaryCountText = styled(Text)`
  font-size: 12px;
  font-family: ${FONT.bold};
  color: ${COLORS.coral500};
`;

const TravelModeLabel = styled(Text)`
  flex: 1;
  min-width: 0;
  font-size: 13px;
  font-family: ${FONT.medium};
  color: ${COLORS.gray700};
`;

const TravelModeChipGroup = styled(View)`
  flex-direction: row;
  gap: 8px;
`;

const TravelModeChip = styled(TouchableOpacity)<{ $active: boolean }>`
  flex-direction: row;
  align-items: center;
  gap: 6px;
  padding-vertical: 8px;
  padding-horizontal: 14px;
  border-radius: 10px;
  border-width: 1px;
  background-color: ${({ $active }) => ($active ? COLORS.coral50 : COLORS.white)};
  border-color: ${({ $active }) => ($active ? COLORS.coral500 : COLORS.gray200)};
`;

const TravelModeChipLabel = styled(Text)<{ $active: boolean }>`
  font-size: 12px;
  font-family: ${FONT.bold};
  color: ${({ $active }) => ($active ? COLORS.coral700 : COLORS.gray700)};
`;

const ListSectionHeader = styled(View)`
  margin: 18px 20px 4px;
  gap: 4px;
`;

const ListSectionTitleRow = styled(View)`
  flex-direction: row;
  align-items: baseline;
  gap: 6px;
`;

const ListSectionTitle = styled(Text)`
  font-size: 15px;
  font-family: ${FONT.bold};
  color: ${COLORS.gray900};
`;

const ListSectionCount = styled(Text)`
  font-size: 11px;
  font-family: ${FONT.regular};
  color: ${COLORS.gray500};
`;

const ListSectionDescription = styled(Text)`
  font-size: 11px;
  font-family: ${FONT.regular};
  color: ${COLORS.gray500};
`;

const DayStartSection = styled(View)`
  margin: 4px 20px 0;
  gap: 8px;
`;

const DayStartCard = styled(View)`
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  background-color: ${COLORS.white};
  border-radius: 12px;
  border-width: 1px;
  border-color: ${COLORS.gray200};
  padding: 12px 14px;
`;

const DayStartLabel = styled(Text)`
  font-size: 13px;
  font-family: ${FONT.medium};
  color: ${COLORS.gray900};
`;

// 아직 지정 안 한 상태 — 서버 기본값을 보여주고, 누르면 커스터마이즈를 시작한다.
const DayStartDefaultButton = styled(TouchableOpacity)`
  flex-direction: row;
  align-items: center;
  gap: 4px;
`;

const DayStartDefaultLabel = styled(Text)`
  font-size: 12.5px;
  font-family: ${FONT.medium};
  color: ${COLORS.coral600};
`;

const DayStartStepper = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 10px;
`;

const DayStartStepButton = styled(TouchableOpacity)<{ $disabled: boolean }>`
  width: 26px;
  height: 26px;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background-color: ${COLORS.gray50};
  opacity: ${({ $disabled }) => ($disabled ? 0.4 : 1)};
`;

const DayStartStepButtonLabel = styled(Text)`
  font-size: 14px;
  font-family: ${FONT.bold};
  color: ${COLORS.gray700};
`;

const DayStartValueLabel = styled(Text)`
  font-size: 13px;
  font-family: ${FONT.bold};
  color: ${COLORS.gray900};
  min-width: 44px;
  text-align: center;
`;

// 하단 고정 바 위에 18px 페이드 스트립을 얹어, 스크롤되는 카드가 불투명 바 경계에서
// 뚝 끊기지 않고 배경색으로 자연스럽게 녹아들게 한다.
const BottomBarWrap = styled(View)`
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
`;

const FadeStrip = styled(LinearGradient)`
  height: 18px;
`;

// 배경을 플로팅 탭바 뒤까지 채워 스크롤되는 카드가 CTA 바와 탭바 사이로 비치지 않게 한다.
const BottomBar = styled(View)`
  padding-horizontal: 20px;
  padding-bottom: ${16 + TAB_BAR_TOTAL}px;
  background-color: ${COLORS.gray50};
`;

const LegendRow = styled(View)`
  flex-direction: row;
  justify-content: center;
  gap: 18px;
  margin-bottom: 12px;
`;

const LegendItem = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 6px;
`;

// "시간 남으면"의 옅은 배경처럼 흰 배경에 거의 묻히는 색도 있어서, 테두리를 얇게 둘러
// 어떤 배경 위에서도 점이 보이게 한다.
const LegendDot = styled(View)<{ $color: string }>`
  width: 7px;
  height: 7px;
  border-radius: 100px;
  border-width: 1px;
  border-color: ${COLORS.gray200};
  background-color: ${({ $color }) => $color};
`;

const LegendLabel = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 11.5px;
  color: ${COLORS.gray700};
`;

const CTAButton = styled(TouchableOpacity)<{ $disabled: boolean }>`
  background-color: ${({ $disabled }) => ($disabled ? COLORS.gray200 : COLORS.coral500)};
  border-radius: 15px;
  padding-vertical: 16px;
  align-items: center;
  shadow-color: ${COLORS.coral500};
  shadow-opacity: 0.26;
  shadow-radius: 20px;
  shadow-offset: 0px 8px;
  elevation: 6;
`;

const CTALabel = styled(Text)`
  color: ${COLORS.white};
  font-size: 15px;
  font-family: ${FONT.bold};
`;

const Card = styled(View)`
  flex-direction: row;
  background-color: ${COLORS.white};
  border-radius: 16px;
  border-width: 1px;
  border-color: ${COLORS.gray200};
  margin-horizontal: 20px;
  overflow: hidden;
`;

const CardColorBar = styled(View)<{ $color: string }>`
  width: 4px;
  background-color: ${({ $color }) => $color};
`;

const CardBody = styled(View)`
  flex: 1;
  padding: 14px 15px;
  gap: 10px;
`;

const CardTopRow = styled(View)`
  flex-direction: row;
  align-items: flex-start;
  gap: 10px;
`;

const NameColumn = styled(TouchableOpacity)`
  flex: 1;
  min-width: 0;
`;

const ContentName = styled(Text)`
  font-size: 14.5px;
  font-family: ${FONT.bold};
  color: ${COLORS.gray900};
`;

const ContentMeta = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 11px;
  color: ${COLORS.gray500};
  margin-top: 2px;
`;

const StartButton = styled(TouchableOpacity)<{ $active: boolean }>`
  padding-vertical: 6px;
  padding-horizontal: 10px;
  border-radius: 8px;
  background-color: ${({ $active }) => ($active ? COLORS.coral50 : COLORS.gray50)};
`;

const StartButtonLabel = styled(Text)<{ $active: boolean }>`
  font-size: 11.5px;
  font-family: ${FONT.semibold};
  color: ${({ $active }) => ($active ? COLORS.coral600 : COLORS.gray500)};
`;

const CardIconButton = styled(TouchableOpacity)`
  width: 28px;
  height: 28px;
  align-items: center;
  justify-content: center;
`;

const SegmentTrack = styled(View)`
  flex-direction: row;
  background-color: ${COLORS.gray50};
  border-radius: 11px;
  padding: 3px;
  gap: 3px;
`;

const SegmentButton = styled(TouchableOpacity)<{ $active: boolean; $priority: Priority }>`
  flex: 1;
  min-height: 38px;
  align-items: center;
  justify-content: center;
  border-radius: 9px;
  background-color: ${({ $active, $priority }) =>
    $active ? PRIORITY_COLORS[$priority].bg : 'transparent'};
`;

const SegmentButtonLabel = styled(Text)<{ $active: boolean; $priority: Priority }>`
  font-size: 11.5px;
  font-family: ${({ $active }) => ($active ? FONT.bold : FONT.medium)};
  color: ${({ $active, $priority }) => ($active ? PRIORITY_COLORS[$priority].fg : COLORS.gray500)};
`;

const StayRow = styled(View)`
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
`;

const StayLabel = styled(Text)`
  font-size: 11.5px;
  font-family: ${FONT.medium};
  color: ${COLORS.gray500};
`;

// 아직 직접 지정 안 한 상태 — 콘텐츠 타입 기본값을 보여주고, 누르면 커스터마이즈를 시작한다.
const StayDefaultButton = styled(TouchableOpacity)`
  flex-direction: row;
  align-items: center;
  gap: 4px;
`;

const StayDefaultLabel = styled(Text)`
  font-size: 11.5px;
  font-family: ${FONT.medium};
  color: ${COLORS.coral600};
`;

// 한번 지정하면(서버 제약상) 되돌릴 방법이 없어 스테퍼만 제공한다 — types/basket.ts의
// BasketItem.desiredStayMinutes 주석 참고.
const StayStepper = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 10px;
`;

const StayStepButton = styled(TouchableOpacity)<{ $disabled: boolean }>`
  width: 26px;
  height: 26px;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background-color: ${COLORS.gray50};
  opacity: ${({ $disabled }) => ($disabled ? 0.4 : 1)};
`;

const StayStepButtonLabel = styled(Text)`
  font-size: 14px;
  font-family: ${FONT.bold};
  color: ${COLORS.gray700};
`;

const StayValueLabel = styled(Text)`
  font-size: 12.5px;
  font-family: ${FONT.bold};
  color: ${COLORS.gray900};
  min-width: 58px;
  text-align: center;
`;

export function BasketRefineContent({
  selectedIds,
  basketTitles,
  priorities,
  stayMinutes,
  selectedRegions,
  tripDate,
  onChangeDate,
  travelModes,
  onToggleTravelMode,
  startContentId,
  onSelectStartContent,
  dayStartTimes,
  onChangePriority,
  onChangeStayMinutes,
  onChangeDayStartTimes,
  onRemove,
  onReplace,
  onAddMore,
  onPressDetail,
  favoriteIds,
  onToggleFavorite,
  onContinue,
}: BasketRefineContentProps) {
  const {
    contents: summaries,
    isLoading,
    isPlaceholderData,
    isError,
    refetch,
  } = useContentSummaries(selectedIds);
  // 일괄 요약(DB)에 없는 장소만 상세 조회로 다시 불러온다. 요약을 받는 중이거나 요약 자체가 실패했으면 부르지 않는다.
  const summaryIds = new Set(summaries.map((content) => content.id));
  const missingIds =
    isLoading || isPlaceholderData || isError
      ? []
      : selectedIds.filter((id) => !summaryIds.has(id));
  const { contents: details, isLoading: detailsLoading } = useContentsByIds(missingIds);
  const cards = mergeBasketCards(selectedIds, summaries, details, basketTitles);
  const [showDatePicker, setShowDatePicker] = useState(false);
  // CTA를 눌렀는데 날짜가 없을 때 뜨는 안내. 날짜 선택 시트와 동시에 띄우지 않고,
  // 이 안내를 닫아야(확인을 눌러야) 그 다음 시트가 열리도록 순서를 분리한다.
  const [showDateRequiredModal, setShowDateRequiredModal] = useState(false);

  // 시작 시각 선택 모달을 연 일차. null이면 닫힘.
  const [editingDay, setEditingDay] = useState<number | null>(null);
  // 바꾸기(↻)가 진행 중인 장소. 동시에 여러 번 바꾸면 같은 후보를 두 번 담을 수 있어 하나씩만 한다.
  const [replacingId, setReplacingId] = useState<string | null>(null);

  // 처음 커스터마이즈를 시작할 때는 기본 체류시간(defaultMinutes)에서 시작한다. 목록·일괄 조회 카드는 서버 기본값(defaultStayMinutes)을 쓰고, 그 값이 없을 때만 60분이다.
  // 예전엔 60분 고정이라, 기본 2시간인 곳을 누르기만 해도 1시간으로 덮어써졌다 —
  // 한 번 정한 값은 서버 제약상 null로 되돌릴 수 없어 그대로 일정에 반영됐다.
  const handleAdjustStay = (id: string, delta: number, defaultMinutes: number) => {
    const base = stayMinutes[id] ?? defaultMinutes;
    onChangeStayMinutes(id, Math.min(STAY_MAX_MINUTES, Math.max(STAY_MIN_MINUTES, base + delta)));
  };

  // 30분 단위로 조정한다. 05:00~18:00 범위(서버 검증)를 벗어나지 않게 자른다.
  const handleAdjustDayStart = (day: number, delta: number) => {
    const current = dayStartTimes[day];
    const base = current ? timeToMinutes(current) : timeToMinutes(DAY_START_DEFAULT);
    const next = Math.min(DAY_START_MAX_MINUTES, Math.max(DAY_START_MIN_MINUTES, base + delta));
    onChangeDayStartTimes({ ...dayStartTimes, [day]: minutesToTime(next) });
  };

  const handleReplace = async (content: Content) => {
    setReplacingId(content.id);
    const result = await onReplace(content);
    setReplacingId(null);
    if (result === 'none') Alert.alert('바꿀 만한 장소가 없어요');
    if (result === 'error') Alert.alert('잠시 후 다시 시도해 주세요');
  };

  // 예전 바구니 탭처럼 2곳 이상 담아야 일정을 만들 수 있다.
  const ready = selectedIds.length >= 2;

  const totalTripDays = tripDate ? tripDate.nights + 1 : 1;

  const regionNames = REGIONS.filter((r) => selectedRegions.includes(r.id))
    .map((r) => r.name)
    .join(', ');
  const dateRange = formatDateRange(tripDate);
  const priorityCounts = PRIORITY_ORDER.reduce<Record<Priority, number>>(
    (acc, priority) => {
      acc[priority] = Object.values(priorities).filter((p) => p === priority).length;
      return acc;
    },
    { must: 0, good: 0, optional: 0 },
  );

  // 앱 바는 스크롤 밖에 고정하고, 단계 표시는 본문 맨 위에 둔다.
  const appBar = (
    <ScreenHeader
      title="바구니"
      count={selectedIds.length > 0 ? selectedIds.length : undefined}
      actions={
        <RoundIconButton
          icon="add"
          iconSize={22}
          accessibilityLabel="장소 더 담기"
          onPress={onAddMore}
        />
      }
    />
  );
  const header = (
    <Header>
      <FlowStepBar activeIndex={1} />
    </Header>
  );

  if (selectedIds.length === 0) {
    return (
      <ScreenContainer edges={['top']}>
        {appBar}
        {header}
        <EmptyText>아직 담은 장소가 없어요</EmptyText>
        <OutlineButton onPress={onAddMore} activeOpacity={0.8}>
          <OutlineButtonLabel>담으러 가기</OutlineButtonLabel>
        </OutlineButton>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer edges={['top']}>
      {appBar}
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 140 + TAB_BAR_TOTAL }}
      >
        {header}

        <SettingsCard>
          {/* 예전엔 이 행 전체가 regionNames가 있을 때만 떠서, 지역 정보 없이 이 화면에
            들어온 경우 날짜를 고를 곳도 고른 날짜를 확인할 곳도 없었다. 지역 표시만
            조건부로 두고, 날짜는 지역 유무와 무관하게 항상 뜨도록 분리한다. */}
          <SettingsRow>
            <SummaryLeftGroup>
              {regionNames !== '' && (
                <>
                  <SummaryItem>
                    <Ionicons name="location-outline" size={13} color={COLORS.gray900} />
                    <SummaryText>{regionNames}</SummaryText>
                  </SummaryItem>
                  <SummaryDivider />
                </>
              )}
              {/* 날짜가 없어도 항상 탭 가능하게 해서, 탐색 화면에서 날짜 없이 바로 넘어온
                경우에도 이 화면에서 날짜를 고를 방법이 있게 한다. */}
              <TouchableOpacity
                onPress={() => setShowDatePicker(true)}
                activeOpacity={0.7}
                hitSlop={{ top: 8, bottom: 8 }}
              >
                <SummaryItem>
                  <Ionicons
                    name="calendar-outline"
                    size={13}
                    color={dateRange ? COLORS.gray900 : COLORS.coral500}
                  />
                  <SummaryText style={!dateRange && { color: COLORS.coral700 }}>
                    {dateRange ?? '날짜를 선택해주세요'}
                  </SummaryText>
                  <Ionicons name="chevron-down-outline" size={12} color={COLORS.gray400} />
                </SummaryItem>
              </TouchableOpacity>
            </SummaryLeftGroup>
            <SummaryCountText>{selectedIds.length}곳 담음</SummaryCountText>
          </SettingsRow>

          <SettingsDivider />

          <SettingsRow>
            <TravelModeLabel numberOfLines={1}>이동 수단</TravelModeLabel>
            <TravelModeChipGroup>
              {TRAVEL_MODE_OPTIONS.map((option) => {
                const active = travelModes.includes(option.id);
                return (
                  <TravelModeChip
                    key={option.id}
                    $active={active}
                    onPress={() => onToggleTravelMode(option.id)}
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name={option.icon}
                      size={14}
                      color={active ? COLORS.coral600 : COLORS.gray500}
                    />
                    <TravelModeChipLabel $active={active} numberOfLines={1}>
                      {option.label}
                    </TravelModeChipLabel>
                  </TravelModeChip>
                );
              })}
            </TravelModeChipGroup>
          </SettingsRow>
        </SettingsCard>

        <ListSectionHeader>
          <ListSectionTitleRow>
            <ListSectionTitle>일차별 시작 시각</ListSectionTitle>
          </ListSectionTitleRow>
          <ListSectionDescription>
            숙소 체크아웃·도착 시각이 다르면 일차마다 다르게 정할 수 있어요
          </ListSectionDescription>
        </ListSectionHeader>
        <DayStartSection>
          {Array.from({ length: totalTripDays }, (_, i) => i + 1).map((day) => {
            const value = dayStartTimes[day] ?? null;
            return (
              <DayStartCard key={day}>
                <DayStartLabel>{day}일차 시작</DayStartLabel>
                {value == null ? (
                  <DayStartDefaultButton
                    onPress={() => setEditingDay(day)}
                    activeOpacity={0.7}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <DayStartDefaultLabel>기본 {DAY_START_DEFAULT}</DayStartDefaultLabel>
                    <Ionicons name="pencil-outline" size={11} color={COLORS.coral600} />
                  </DayStartDefaultButton>
                ) : (
                  <DayStartStepper>
                    <DayStartStepButton
                      $disabled={timeToMinutes(value) <= DAY_START_MIN_MINUTES}
                      disabled={timeToMinutes(value) <= DAY_START_MIN_MINUTES}
                      onPress={() => handleAdjustDayStart(day, -DAY_START_STEP_MINUTES)}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <DayStartStepButtonLabel>−</DayStartStepButtonLabel>
                    </DayStartStepButton>
                    <TouchableOpacity
                      onPress={() => setEditingDay(day)}
                      activeOpacity={0.7}
                      hitSlop={{ top: 6, bottom: 6 }}
                      accessibilityLabel={`${day}일차 시작 시각 선택`}
                    >
                      <DayStartValueLabel>{value}</DayStartValueLabel>
                    </TouchableOpacity>
                    <DayStartStepButton
                      $disabled={timeToMinutes(value) >= DAY_START_MAX_MINUTES}
                      disabled={timeToMinutes(value) >= DAY_START_MAX_MINUTES}
                      onPress={() => handleAdjustDayStart(day, DAY_START_STEP_MINUTES)}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                    >
                      <DayStartStepButtonLabel>＋</DayStartStepButtonLabel>
                    </DayStartStepButton>
                  </DayStartStepper>
                )}
              </DayStartCard>
            );
          })}
        </DayStartSection>

        <ListSectionHeader>
          <ListSectionTitleRow>
            <ListSectionTitle>장소별 우선순위</ListSectionTitle>
            <ListSectionCount>{selectedIds.length}곳</ListSectionCount>
          </ListSectionTitleRow>
          <ListSectionDescription>
            우선순위에 따라 AI가 일정 순서를 조율해줘요
          </ListSectionDescription>
        </ListSectionHeader>

        {isLoading ? (
          <View style={{ paddingTop: 4, gap: 10 }}>
            {Array.from({ length: Math.min(selectedIds.length, 6) || 1 }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: 로딩 중 고정 개수의 자리표시자라 인덱스 키로 충분
              <PriorityCardSkeleton key={i} />
            ))}
          </View>
        ) : isError ? (
          <>
            <EmptyText>컨텐츠를 불러오지 못했습니다. 다시 시도해주세요.</EmptyText>
            <OutlineButton onPress={() => refetch()} activeOpacity={0.8}>
              <OutlineButtonLabel>다시 시도</OutlineButtonLabel>
            </OutlineButton>
          </>
        ) : (
          <View style={{ paddingTop: 4, gap: 10 }}>
            {cards.map(({ content, missing }) => {
              const priority = priorities[content.id] ?? 'good';
              if (missing) {
                return (
                  <Card key={content.id}>
                    <CardColorBar $color={PRIORITY_COLORS[priority].bg} />
                    <CardBody>
                      <CardTopRow>
                        <NameColumn disabled>
                          <ContentName numberOfLines={1}>{content.name}</ContentName>
                          <ContentMeta numberOfLines={1}>
                            {isPlaceholderData || detailsLoading
                              ? '불러오는 중…'
                              : '장소 정보를 불러오지 못했어요'}
                          </ContentMeta>
                        </NameColumn>
                        <CardIconButton
                          onPress={() => onRemove(content)}
                          accessibilityLabel="바구니에서 빼기"
                          hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                        >
                          <Ionicons name="close-outline" size={20} color={COLORS.gray500} />
                        </CardIconButton>
                      </CardTopRow>
                    </CardBody>
                  </Card>
                );
              }
              const category = CATEGORIES.find((c) => c.id === content.category);
              const isStart = startContentId === content.id;
              const isFavorite = favoriteIds.includes(content.id);
              const stay = stayMinutes[content.id] ?? null;
              const stayDefault = defaultStayMinutes(content.stayDuration);
              return (
                <Card key={content.id}>
                  <CardColorBar $color={PRIORITY_COLORS[priority].bg} />
                  <CardBody>
                    <CardTopRow>
                      {/* 카드 전체를 누를 수 있게 하면 스크린리더가 안쪽 버튼들을 한 요소로 묶어버려 이름 영역만 누르게 한다. */}
                      <NameColumn onPress={() => onPressDetail(content.id)} activeOpacity={0.7}>
                        <ContentName numberOfLines={1}>{content.name}</ContentName>
                        <ContentMeta numberOfLines={1}>
                          {category?.label ?? content.category} · {content.address}
                        </ContentMeta>
                      </NameColumn>
                      <StartButton
                        $active={isStart}
                        onPress={() => onSelectStartContent(isStart ? null : content.id)}
                        activeOpacity={0.8}
                      >
                        <StartButtonLabel $active={isStart}>시작</StartButtonLabel>
                      </StartButton>
                      <CardIconButton
                        onPress={() => onToggleFavorite(content)}
                        accessibilityLabel={isFavorite ? '찜 해제' : '찜하기'}
                        hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                      >
                        <Ionicons
                          name={isFavorite ? 'heart' : 'heart-outline'}
                          size={18}
                          color={isFavorite ? COLORS.coral500 : COLORS.gray400}
                        />
                      </CardIconButton>
                      {/* 축제는 서버가 추천에서 빼 항상 후보가 없고, 지역이 없으면 보낼 지역이 없어 숨긴다. */}
                      {content.category !== 'festival' && !!content.regionId && (
                        <CardIconButton
                          onPress={() => handleReplace(content)}
                          disabled={replacingId != null}
                          accessibilityLabel="비슷한 곳으로 바꾸기"
                          hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                        >
                          {replacingId === content.id ? (
                            <ActivityIndicator size="small" color={COLORS.coral500} />
                          ) : (
                            <Ionicons name="refresh-outline" size={18} color={COLORS.gray500} />
                          )}
                        </CardIconButton>
                      )}
                      <CardIconButton
                        onPress={() => onRemove(content)}
                        disabled={replacingId === content.id}
                        accessibilityLabel="바구니에서 빼기"
                        hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                      >
                        <Ionicons name="close-outline" size={20} color={COLORS.gray500} />
                      </CardIconButton>
                    </CardTopRow>
                    <SegmentTrack>
                      {PRIORITY_ORDER.map((option) => {
                        const active = priority === option;
                        return (
                          <SegmentButton
                            key={option}
                            $active={active}
                            $priority={option}
                            onPress={() => onChangePriority(content.id, option)}
                            activeOpacity={0.8}
                          >
                            <SegmentButtonLabel $active={active} $priority={option}>
                              {PRIORITY_LABELS[option]}
                            </SegmentButtonLabel>
                          </SegmentButton>
                        );
                      })}
                    </SegmentTrack>
                    <StayRow>
                      <StayLabel>체류시간</StayLabel>
                      {stay == null ? (
                        <StayDefaultButton
                          onPress={() => handleAdjustStay(content.id, 0, stayDefault)}
                          activeOpacity={0.7}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <StayDefaultLabel>
                            {`기본 ${formatMinutesDuration(stayDefault)}`}
                          </StayDefaultLabel>
                          <Ionicons name="pencil-outline" size={11} color={COLORS.coral600} />
                        </StayDefaultButton>
                      ) : (
                        <StayStepper>
                          <StayStepButton
                            $disabled={stay <= STAY_MIN_MINUTES}
                            disabled={stay <= STAY_MIN_MINUTES}
                            onPress={() =>
                              handleAdjustStay(content.id, -STAY_STEP_MINUTES, stayDefault)
                            }
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          >
                            <StayStepButtonLabel>−</StayStepButtonLabel>
                          </StayStepButton>
                          <StayValueLabel>{formatMinutesDuration(stay)}</StayValueLabel>
                          <StayStepButton
                            $disabled={stay >= STAY_MAX_MINUTES}
                            disabled={stay >= STAY_MAX_MINUTES}
                            onPress={() =>
                              handleAdjustStay(content.id, STAY_STEP_MINUTES, stayDefault)
                            }
                            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                          >
                            <StayStepButtonLabel>＋</StayStepButtonLabel>
                          </StayStepButton>
                        </StayStepper>
                      )}
                    </StayRow>
                  </CardBody>
                </Card>
              );
            })}
          </View>
        )}
        <OutlineButton onPress={onAddMore} activeOpacity={0.8}>
          <OutlineButtonLabel>+ 더 담기</OutlineButtonLabel>
        </OutlineButton>
      </ScrollView>

      <TimeSelectModal
        visible={editingDay != null}
        title={`${editingDay ?? ''}일차 시작 시각`}
        options={DAY_START_OPTIONS}
        selected={editingDay != null ? (dayStartTimes[editingDay] ?? DAY_START_DEFAULT) : null}
        onSelect={(time) => {
          if (editingDay != null) onChangeDayStartTimes({ ...dayStartTimes, [editingDay]: time });
          setEditingDay(null);
        }}
        onClose={() => setEditingDay(null)}
      />

      <BottomBarWrap>
        <FadeStrip colors={['transparent', COLORS.gray50]} />
        <BottomBar>
          <LegendRow>
            {PRIORITY_ORDER.map((priority) => (
              <LegendItem key={priority}>
                <LegendDot $color={PRIORITY_COLORS[priority].bg} />
                <LegendLabel>
                  {PRIORITY_LABELS[priority]} {priorityCounts[priority]}
                </LegendLabel>
              </LegendItem>
            ))}
          </LegendRow>
          <CTAButton
            $disabled={!ready}
            disabled={!ready}
            onPress={() => {
              if (!tripDate) {
                setShowDateRequiredModal(true);
                return;
              }
              onContinue();
            }}
            activeOpacity={0.9}
          >
            <CTALabel>
              {ready
                ? `${selectedIds.length}곳으로 일정 만들기`
                : '1곳 더 담으면 일정을 만들 수 있어요'}
            </CTALabel>
          </CTAButton>
        </BottomBar>
      </BottomBarWrap>

      <ConfirmModal
        visible={showDateRequiredModal}
        title="날짜를 선택해주세요"
        message="언제 떠나는지 알려주시면 일정을 만들 수 있어요."
        confirmLabel="날짜 선택하기"
        onConfirm={() => {
          setShowDateRequiredModal(false);
          setShowDatePicker(true);
        }}
        onCancel={() => setShowDateRequiredModal(false)}
      />

      <TripDatePickerModal
        visible={showDatePicker}
        initialValue={tripDate}
        onConfirm={(value) => {
          onChangeDate(value);
          setShowDatePicker(false);
        }}
        onClose={() => setShowDatePicker(false)}
      />
    </ScreenContainer>
  );
}
