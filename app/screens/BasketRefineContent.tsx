import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { type Edge, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { GlassBottomFade } from '../components/atoms/GlassBottomFade';
import { RoundIconButton } from '../components/atoms/RoundIconButton';
import {
  BasketStartCard,
  DAY_START_DEFAULT,
  DAY_START_MAX_MINUTES,
  DAY_START_MIN_MINUTES,
  DAY_START_STEP_MINUTES,
  timeToMinutes,
} from '../components/molecules/BasketStartCard';
import { BasketStopRow } from '../components/molecules/BasketStopRow';
import { ConfirmModal } from '../components/molecules/ConfirmModal';
import { FloatingAppBar } from '../components/molecules/FloatingAppBar';
import { PriorityCardSkeleton } from '../components/molecules/PriorityCardSkeleton';
import { ScreenHeader } from '../components/molecules/ScreenHeader';
import { TimelineDot, TimelineRow } from '../components/molecules/TimelineRow';
import { TimeSelectModal } from '../components/molecules/TimeSelectModal';
import { TripDatePickerModal } from '../components/molecules/TripDatePickerModal';
import { COLORS } from '../constants/colors';
import { COMPANIONS, STYLE_OPTIONS } from '../constants/companions';
import { GLASS_CTA_SHADOW, GLASS_DOCK_FADE_COLORS } from '../constants/glass';
import {
  APP_BAR_HEIGHT,
  SCREEN_SIDE_PADDING,
  TAB_BAR_GAP,
  TAB_BAR_TOTAL,
} from '../constants/layout';
import { REGIONS } from '../constants/regions';
import { WORD_WRAP } from '../constants/textWrap';
import { TIMELINE_COLORS } from '../constants/timelineTheme';
import { FONT } from '../constants/typography';
import { useContentSummaries } from '../hooks/useContentSummaries';
import { useContentsByIds } from '../hooks/useContentsByIds';
import { useToast } from '../hooks/useToast';
import { useTopFade } from '../hooks/useTopFade';
import { LIQUID_GLASS } from '../services/liquidGlass';
import type { CompanionType, StylePreference } from '../types/companion';
import type { Content } from '../types/content';
import type { TravelMode } from '../types/itinerary';
import type { Priority } from '../types/priority';
import type { TripDate } from '../types/trip';
import { mergeBasketCards } from '../utils/basketCards';
import { buildBasketTimeline, formatClockWithinDay } from '../utils/basketTimeline';
import {
  dockFadeLocations,
  glassBottomClearance,
  glassTopContentInset,
  scrollBottomAboveDock,
} from '../utils/glassLayout';
import { formatRoadDistance } from '../utils/itineraryLegLabel';
import { withEulReul } from '../utils/josa';
import { defaultStayMinutes, STAY_MAX_MINUTES, STAY_MIN_MINUTES } from '../utils/stayDuration';
import { buildTimeOptions } from '../utils/timeOptions';
import { formatMinutesDuration } from '../utils/tripDate';
import { formatKoreanTripRange, formatNightsLabel } from '../utils/tripLabels';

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
  // 조건 알약에 보여 줄 동행·여행 스타일. 바꾸는 곳은 내 정보 탭이다.
  companion: CompanionType | null;
  stylePrefs: StylePreference[];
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
  // false면 빼지 못한 것(실패 안내는 호출한 쪽이 이미 했다) — 완료 토스트를 띄우지 않는다.
  onRemove: (content: Content) => boolean | Promise<boolean>;
  onReplace: (content: Content) => Promise<'replaced' | 'none' | 'error'>;
  onAddMore: () => void;
  // 비었을 때 "홈에서 담이에게 묻기"
  onGoHome: () => void;
  onPressDetail: (contentId: string) => void;
  favoriteIds: string[];
  onToggleFavorite: (content: Content) => void;
  onContinue: () => void;
}

const DAY_START_OPTIONS = buildTimeOptions('05:00', '18:00', DAY_START_STEP_MINUTES);

// 하단 주 버튼(52) + 위 여백(22) + 탭바와의 간격·탭바. 스크롤 끝 항목이 버튼에 가리지 않게 한다.
const CTA_HEIGHT = 52;
const DOCK_TOP_PADDING = 22;
const DOCK_CONTENT_PADDING = DOCK_TOP_PADDING + CTA_HEIGHT + TAB_BAR_GAP + 28;
const SCROLL_BOTTOM_PADDING = DOCK_CONTENT_PADDING + TAB_BAR_TOTAL;
// 큰 글씨로 Dock(안내 문구·버튼)이 커졌을 때 마지막 줄과 Dock 사이에 둘 여유.
const DOCK_SCROLL_EXTRA = 28;

function minutesToTime(totalMinutes: number): string {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// 좌표를 모르는 장소(0,0 자리표시자 포함)는 거리 계산에서 뺀다.
function toCoordinate(content: Content) {
  if (content.latitude === 0 && content.longitude === 0) return null;
  return { latitude: content.latitude, longitude: content.longitude };
}

// top은 여기서 직접 처리한다 — MainTabNavigator의 공유 SafeAreaView는 홈 탭 헤더가
// 상태바 뒤까지 닿도록 top을 비워두기 때문.
const ScreenContainer = styled(SafeAreaView)`
  flex: 1;
  background-color: ${COLORS.white};
`;

// 시안 .cond-bar: 제목 아래 조건 알약 줄. 누르면 여행 날짜·기간을 고른다.
const ConditionBar = styled(TouchableOpacity)`
  flex-direction: row;
  align-items: center;
  gap: 8px;
  padding-vertical: 2px;
`;

const PillGroup = styled(View)`
  flex: 1;
  min-width: 0;
  flex-direction: row;
  flex-wrap: wrap;
  gap: 6px;
`;

const Pill = styled(View)<{ $tone: 'default' | 'strong' | 'accent' }>`
  height: 30px;
  padding-horizontal: 12px;
  border-radius: 15px;
  justify-content: center;
  background-color: ${({ $tone }) =>
    $tone === 'strong' ? COLORS.coral600 : $tone === 'accent' ? COLORS.coral50 : COLORS.bgSoft};
`;

const PillLabel = styled(Text)<{ $tone: 'default' | 'strong' | 'accent' }>`
  font-family: ${({ $tone }) => ($tone === 'default' ? FONT.medium : FONT.semibold)};
  font-size: 13px;
  color: ${({ $tone }) =>
    $tone === 'strong' ? COLORS.white : $tone === 'accent' ? COLORS.coral700 : COLORS.ink700};
`;

const EditCircle = styled(View)`
  width: 34px;
  height: 34px;
  border-radius: 17px;
  border-width: 1px;
  border-color: ${COLORS.lineStrong};
  align-items: center;
  justify-content: center;
`;

const Section = styled(View)`
  margin-top: 26px;
`;

const SectionTitleRow = styled(View)`
  flex-direction: row;
  align-items: baseline;
  gap: 6px;
`;

const SectionTitle = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 17px;
  color: ${COLORS.ink900};
`;

const SectionCount = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 15px;
  color: ${COLORS.ink500};
`;

const SectionDescription = styled(Text).attrs(WORD_WRAP)`
  margin-top: 4px;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;

const Timeline = styled(View)`
  margin-top: 14px;
`;

const LegContent = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 6px;
  padding-left: 6px;
`;

const LegText = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  color: ${COLORS.ink500};
`;

const EndText = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.medium};
  font-size: 13px;
  color: ${COLORS.ink700};
`;

const EndSubText = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 11px;
  line-height: 15px;
  color: ${COLORS.ink500};
`;

const AddMoreButton = styled(TouchableOpacity)`
  margin-top: 10px;
  height: 52px;
  border-radius: 22px;
  border-width: 1px;
  border-style: dashed;
  border-color: ${COLORS.lineStrong};
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 6px;
`;

const AddMoreLabel = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 13px;
  color: ${COLORS.ink700};
`;

const MessageText = styled(Text).attrs(WORD_WRAP)`
  margin-top: 24px;
  font-family: ${FONT.regular};
  font-size: 14px;
  line-height: 21px;
  text-align: center;
  color: ${COLORS.ink500};
`;

const SecondaryButton = styled(TouchableOpacity)`
  height: 52px;
  border-radius: 26px;
  border-width: 1px;
  border-color: ${COLORS.lineStrong};
  background-color: ${COLORS.white};
  align-items: center;
  justify-content: center;
`;

const SecondaryLabel = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 16px;
  color: ${COLORS.ink900};
`;

const PrimaryButton = styled(TouchableOpacity)<{ $disabled?: boolean }>`
  height: ${CTA_HEIGHT}px;
  border-radius: 26px;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background-color: ${({ $disabled }) => ($disabled ? COLORS.lineStrong : COLORS.coral500)};
`;

const PrimaryLabel = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 16px;
  color: ${COLORS.white};
`;

const PrimarySubLabel = styled(Text)<{ $disabled: boolean }>`
  font-family: ${FONT.medium};
  font-size: 13px;
  color: ${({ $disabled }) =>
    $disabled ? TIMELINE_COLORS.buttonSubTextDisabled : TIMELINE_COLORS.buttonSubText};
`;

// 시안 .empty
const EmptyBlock = styled(View)`
  margin-top: 56px;
  padding-horizontal: 12px;
  align-items: center;
`;

const EmptyIcon = styled(View)`
  width: 72px;
  height: 72px;
  border-radius: 36px;
  background-color: ${COLORS.bgSoft};
  align-items: center;
  justify-content: center;
`;

const EmptyTitle = styled(Text).attrs(WORD_WRAP)`
  margin-top: 18px;
  font-family: ${FONT.bold};
  font-size: 17px;
  color: ${COLORS.ink900};
`;

const EmptyDescription = styled(Text).attrs(WORD_WRAP)`
  margin-top: 6px;
  font-family: ${FONT.regular};
  font-size: 14px;
  line-height: 21px;
  text-align: center;
  color: ${COLORS.ink500};
`;

const EmptyActions = styled(View)`
  margin-top: 24px;
  align-self: stretch;
  gap: 8px;
`;

// 시안 .dock: 주 버튼을 탭바 위에 띄우고, 뒤로 스크롤되는 목록은 흰색으로 녹여 가린다.
const Dock = styled(LinearGradient)`
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: ${DOCK_TOP_PADDING}px ${SCREEN_SIDE_PADDING}px ${TAB_BAR_TOTAL + TAB_BAR_GAP}px;
`;

const DockHint = styled(Text).attrs(WORD_WRAP)`
  margin-bottom: 8px;
  font-family: ${FONT.regular};
  font-size: 12px;
  text-align: center;
  color: ${COLORS.ink500};
`;

type PillTone = 'default' | 'strong' | 'accent';

export function BasketRefineContent({
  selectedIds,
  basketTitles,
  priorities,
  stayMinutes,
  selectedRegions,
  companion,
  stylePrefs,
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
  onGoHome,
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
  const insets = useSafeAreaInsets();
  // 유리 화면에서 본문 위에 떠 있는 앱 바의 실제 높이. 첫 측정 전에는 기본값을 쓴다.
  const [barHeight, setBarHeight] = useState(APP_BAR_HEIGHT);
  // 하단 Dock 실제 높이(큰 글씨에서 안내 문구가 여러 줄이 되면 커진다). 0이면 아직 재지 못한 것이다.
  const [dockHeight, setDockHeight] = useState(0);
  const glassTop = glassTopContentInset(insets.top, barHeight, 4);
  // 비었을 때와 담았을 때는 서로 다른 스크롤이라 바뀌면 맨 위에서 다시 시작한다.
  const topFade = useTopFade(selectedIds.length === 0);
  // 유리 화면은 앱 바를 본문 위에 띄우고 위쪽 인셋을 직접 쓴다.
  const containerEdges: Edge[] = LIQUID_GLASS ? [] : ['top'];
  const { showToast, toast } = useToast(insets.top + APP_BAR_HEIGHT + 8);

  const [showDatePicker, setShowDatePicker] = useState(false);
  // CTA를 눌렀는데 날짜가 없을 때 뜨는 안내. 날짜 선택 시트와 동시에 띄우지 않고,
  // 이 안내를 닫아야(확인을 눌러야) 그 다음 시트가 열리도록 순서를 분리한다.
  const [showDateRequiredModal, setShowDateRequiredModal] = useState(false);
  // 시작 시각 선택 모달을 연 일차. null이면 닫힘.
  const [editingDay, setEditingDay] = useState<number | null>(null);
  // 바꾸기(↻)가 진행 중인 장소. 동시에 여러 번 바꾸면 같은 후보를 두 번 담을 수 있어 하나씩만 한다.
  const [replacingId, setReplacingId] = useState<string | null>(null);
  // 펼쳐서 우선순위·머무는 시간을 바꾸는 중인 장소. 펼치기만 해서는 아무 값도 저장하지 않는다.
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // 처음 커스터마이즈를 시작할 때는 기본 체류시간(defaultMinutes)에서 시작한다. 목록·일괄 조회 카드는 서버 기본값(defaultStayMinutes)을 쓰고, 그 값이 없을 때만 60분이다.
  // 예전엔 60분 고정이라, 기본 2시간인 곳을 누르기만 해도 1시간으로 덮어써졌다.
  const handleAdjustStay = (id: string, delta: number, defaultMinutes: number) => {
    const base = stayMinutes[id] ?? defaultMinutes;
    onChangeStayMinutes(id, Math.min(STAY_MAX_MINUTES, Math.max(STAY_MIN_MINUTES, base + delta)));
  };

  // 30분 단위로 조정한다. 05:00~18:00 범위(서버 검증)를 벗어나지 않게 자른다.
  const handleAdjustDayStart = (day: number, delta: number) => {
    const base = timeToMinutes(dayStartTimes[day] ?? DAY_START_DEFAULT);
    const next = Math.min(DAY_START_MAX_MINUTES, Math.max(DAY_START_MIN_MINUTES, base + delta));
    onChangeDayStartTimes({ ...dayStartTimes, [day]: minutesToTime(next) });
  };

  const handleToggleTravelMode = (mode: TravelMode) => {
    // 상태 쪽도 마지막 하나는 지우지 않는다. 눌러도 아무 일이 없어 보이지 않게 이유를 알려 준다.
    if (travelModes.length === 1 && travelModes.includes(mode)) {
      showToast('이동 수단은 하나 이상 골라야 해요');
      return;
    }
    onToggleTravelMode(mode);
  };

  const handleReplace = async (content: Content) => {
    setReplacingId(content.id);
    const result = await onReplace(content);
    setReplacingId(null);
    if (result === 'replaced') {
      setExpandedId(null);
      showToast('비슷한 곳으로 바꿨어요');
    }
    if (result === 'none') showToast('바꿀 만한 장소가 없어요');
    if (result === 'error') showToast('잠시 후 다시 시도해 주세요');
  };

  const handleRemove = (content: Content) => {
    if (expandedId === content.id) setExpandedId(null);
    Promise.resolve(onRemove(content))
      .then((removed) => {
        if (removed) showToast(`${withEulReul(content.name)} 뺐어요`);
      })
      .catch((error) => {
        console.warn('[basket] 장소 빼기 실패', error);
        showToast('잠시 후 다시 시도해 주세요');
      });
  };

  // 예전 바구니 탭처럼 2곳 이상 담아야 일정을 만들 수 있다.
  const ready = selectedIds.length >= 2;
  const mustCount = selectedIds.filter((id) => priorities[id] === 'must').length;

  const regionNames = REGIONS.filter((r) => selectedRegions.includes(r.id)).map((r) => r.name);
  const companionLabel = COMPANIONS.find((c) => c.id === companion)?.label ?? null;
  const styleLabels = STYLE_OPTIONS.filter((s) => stylePrefs.includes(s.id)).map((s) => s.label);
  const pills: { label: string; tone: PillTone }[] = [
    ...regionNames.map((label) => ({ label, tone: 'strong' as const })),
    tripDate
      ? { label: formatKoreanTripRange(tripDate.startDate, tripDate.nights), tone: 'default' }
      : { label: '날짜를 골라 주세요', tone: 'accent' },
    ...(tripDate ? [{ label: formatNightsLabel(tripDate.nights), tone: 'default' as const }] : []),
    ...(companionLabel ? [{ label: companionLabel, tone: 'default' as const }] : []),
    ...styleLabels.map((label) => ({ label, tone: 'default' as const })),
  ];

  const appBar = (
    <FloatingAppBar scrolled={topFade.scrolled} onBarHeight={setBarHeight}>
      <ScreenHeader
        title="바구니"
        count={selectedIds.length}
        actions={
          <RoundIconButton
            icon="add"
            iconSize={22}
            accessibilityLabel="탐색에서 더 담기"
            onPress={onAddMore}
          />
        }
      />
    </FloatingAppBar>
  );

  const conditionBar = (
    <ConditionBar
      onPress={() => setShowDatePicker(true)}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={`여행 날짜와 기간 바꾸기. ${pills.map((p) => p.label).join(', ')}`}
    >
      <PillGroup>
        {pills.map((pill) => (
          <Pill key={`${pill.tone}-${pill.label}`} $tone={pill.tone}>
            <PillLabel $tone={pill.tone} numberOfLines={1}>
              {pill.label}
            </PillLabel>
          </Pill>
        ))}
      </PillGroup>
      <EditCircle>
        <Ionicons name="options-outline" size={16} color={COLORS.ink900} />
      </EditCircle>
    </ConditionBar>
  );

  const firstDayStart = timeToMinutes(dayStartTimes[1] ?? DAY_START_DEFAULT);
  const timeline = buildBasketTimeline(
    firstDayStart,
    cards.map(({ content, missing }) => ({
      id: content.id,
      stayMinutes: missing
        ? null
        : (stayMinutes[content.id] ?? defaultStayMinutes(content.stayDuration)),
      coordinate: missing ? null : toCoordinate(content),
    })),
  );
  const endClock = formatClockWithinDay(timeline.endMinutes);
  const legIcon = travelModes.includes('CAR') ? 'car-outline' : 'bus-outline';
  const isLoadingMissing = isPlaceholderData || detailsLoading;
  const missingNote = isLoadingMissing ? '불러오는 중…' : '장소 정보를 불러오지 못했어요';

  const renderTimeline = () => (
    <Timeline accessibilityLabel="담은 곳 예상 시간표">
      <TimelineRow railAbove={false} railBelow minHeight={34} marker={<TimelineDot />}>
        <BasketStartCard
          tripDate={tripDate}
          dayStartTimes={dayStartTimes}
          travelModes={travelModes}
          onAdjustDayStart={handleAdjustDayStart}
          onOpenDayStartPicker={setEditingDay}
          onToggleTravelMode={handleToggleTravelMode}
        />
      </TimelineRow>
      {cards.map(({ content, missing }, index) => {
        const stop = timeline.stops[index];
        const stay = stayMinutes[content.id] ?? null;
        const stayDefault = defaultStayMinutes(content.stayDuration);
        const isStart = startContentId === content.id;
        return (
          <View key={content.id}>
            <TimelineRow railAbove railBelow minHeight={32}>
              {stop.straightKmFromPrevious != null && (
                <LegContent>
                  <Ionicons name={legIcon} size={15} color={COLORS.ink500} />
                  <LegText>
                    {formatRoadDistance(stop.straightKmFromPrevious, null, {
                      distance: '직선 약 ',
                    })}
                  </LegText>
                </LegContent>
              )}
            </TimelineRow>
            <BasketStopRow
              index={index}
              content={content}
              missing={missing}
              missingNote={missingNote}
              loading={isLoadingMissing}
              time={stop.startMinutes != null ? formatClockWithinDay(stop.startMinutes) : null}
              priority={priorities[content.id] ?? 'good'}
              stayMinutes={stay ?? stayDefault}
              isStayCustom={stay != null}
              isStart={isStart}
              isFavorite={favoriteIds.includes(content.id)}
              // 축제는 서버가 추천에서 빼 항상 후보가 없고, 지역이 없으면 보낼 지역이 없어 숨긴다.
              canReplace={content.category !== 'festival' && !!content.regionId}
              isReplacing={replacingId === content.id}
              replaceDisabled={replacingId != null}
              expanded={expandedId === content.id}
              onToggleExpand={() =>
                setExpandedId((prev) => (prev === content.id ? null : content.id))
              }
              onRemove={() => handleRemove(content)}
              onChangePriority={(priority) => onChangePriority(content.id, priority)}
              onAdjustStay={(delta) => handleAdjustStay(content.id, delta, stayDefault)}
              onPressDetail={() => onPressDetail(content.id)}
              onToggleFavorite={() => onToggleFavorite(content)}
              onReplace={() => handleReplace(content)}
              onToggleStart={() => onSelectStartContent(isStart ? null : content.id)}
            />
          </View>
        );
      })}
      <TimelineRow
        time={endClock}
        timeTone="muted"
        railAbove
        railBelow={false}
        minHeight={34}
        marker={<TimelineDot hollow />}
      >
        <EndText>
          {endClock ? '모두 돌면 끝나는 시간' : '머무는 시간만 더해도 하루를 넘겨요'}
        </EndText>
        <EndSubText>
          {`머무는 시간 ${formatMinutesDuration(timeline.totalStayMinutes)} · 이동·식사 시간은 빠져 있어요`}
        </EndSubText>
      </TimelineRow>
    </Timeline>
  );

  if (selectedIds.length === 0) {
    return (
      <ScreenContainer edges={containerEdges}>
        {appBar}
        <ScrollView
          {...topFade.scrollProps}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingTop: LIQUID_GLASS ? glassTop : 4,
            paddingHorizontal: SCREEN_SIDE_PADDING,
            paddingBottom: LIQUID_GLASS
              ? glassBottomClearance(40, insets.bottom)
              : TAB_BAR_TOTAL + 40,
          }}
        >
          {conditionBar}
          <EmptyBlock>
            <EmptyIcon>
              <Ionicons name="basket-outline" size={30} color={COLORS.ink900} />
            </EmptyIcon>
            <EmptyTitle>바구니가 비어 있어요</EmptyTitle>
            <EmptyDescription>
              홈에서 담이에게 묻거나 탐색에서 마음에 드는 곳을 담아요. 담은 곳으로 일정을 만들어
              드려요.
            </EmptyDescription>
            <EmptyActions>
              <PrimaryButton onPress={onGoHome} activeOpacity={0.9} accessibilityRole="button">
                <PrimaryLabel>홈에서 담이에게 묻기</PrimaryLabel>
              </PrimaryButton>
              <SecondaryButton onPress={onAddMore} activeOpacity={0.8} accessibilityRole="button">
                <SecondaryLabel>탐색에서 고르기</SecondaryLabel>
              </SecondaryButton>
            </EmptyActions>
          </EmptyBlock>
        </ScrollView>
        {LIQUID_GLASS && <GlassBottomFade height={insets.bottom + 24} />}
        {toast}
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

  return (
    <ScreenContainer edges={containerEdges}>
      {appBar}
      <ScrollView
        {...topFade.scrollProps}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: LIQUID_GLASS ? glassTop : 4,
          paddingHorizontal: SCREEN_SIDE_PADDING,
          paddingBottom: scrollBottomAboveDock(
            LIQUID_GLASS
              ? glassBottomClearance(DOCK_CONTENT_PADDING, insets.bottom)
              : SCROLL_BOTTOM_PADDING,
            dockHeight,
            DOCK_SCROLL_EXTRA,
          ),
        }}
      >
        {conditionBar}

        <Section>
          <SectionTitleRow
            accessible
            accessibilityRole="header"
            accessibilityLabel={`예상 시간표, ${selectedIds.length}곳`}
          >
            <SectionTitle>예상 시간표</SectionTitle>
            <SectionCount>{selectedIds.length}</SectionCount>
          </SectionTitleRow>
          <SectionDescription>
            담은 순서대로 머무는 시간만 이어 본 시간이에요. 장소를 누르면 우선순위와 머무는 시간을
            바꿀 수 있어요. 동선·식사·쉬는 시간은 AI가 다시 짜요.
          </SectionDescription>

          {isLoading ? (
            <Timeline>
              {Array.from({ length: Math.min(selectedIds.length, 5) || 1 }, (_, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 로딩 중 고정 개수의 자리표시자라 인덱스 키로 충분
                <PriorityCardSkeleton key={i} />
              ))}
            </Timeline>
          ) : isError ? (
            <>
              <MessageText>장소 정보를 불러오지 못했어요. 다시 시도해 주세요.</MessageText>
              <SecondaryButton
                onPress={() => refetch()}
                activeOpacity={0.8}
                style={{ marginTop: 12, alignSelf: 'center', paddingHorizontal: 24 }}
                accessibilityRole="button"
              >
                <SecondaryLabel>다시 시도</SecondaryLabel>
              </SecondaryButton>
            </>
          ) : (
            renderTimeline()
          )}

          <AddMoreButton onPress={onAddMore} activeOpacity={0.8} accessibilityRole="button">
            <Ionicons name="add" size={16} color={COLORS.ink700} />
            <AddMoreLabel>탐색에서 더 담기</AddMoreLabel>
          </AddMoreButton>
        </Section>
      </ScrollView>

      {/* 유리 화면에서는 이 Dock 그라데이션이 아래쪽 흰 그라데이션 역할도 한다(겹쳐 깔지 않는다). */}
      <Dock
        colors={LIQUID_GLASS ? GLASS_DOCK_FADE_COLORS : ['rgba(255, 255, 255, 0)', COLORS.white]}
        locations={
          LIQUID_GLASS
            ? dockFadeLocations(dockHeight, CTA_HEIGHT / 2 + TAB_BAR_GAP + insets.bottom)
            : [0, 0.26]
        }
        style={LIQUID_GLASS ? { paddingBottom: TAB_BAR_GAP + insets.bottom } : undefined}
        onLayout={(e) => setDockHeight(Math.ceil(e.nativeEvent.layout.height))}
      >
        {!ready && <DockHint>2곳 이상 담으면 일정을 만들 수 있어요</DockHint>}
        <PrimaryButton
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
          accessibilityRole="button"
          accessibilityState={{ disabled: !ready }}
          style={LIQUID_GLASS && ready ? GLASS_CTA_SHADOW : undefined}
        >
          <PrimaryLabel>일정 만들기</PrimaryLabel>
          <PrimarySubLabel $disabled={!ready}>
            {`${selectedIds.length}곳 · 꼭 가기 ${mustCount}`}
          </PrimarySubLabel>
        </PrimaryButton>
      </Dock>

      {toast}

      <TimeSelectModal
        visible={editingDay != null}
        title={`${editingDay ?? ''}일차 출발 시각`}
        options={DAY_START_OPTIONS}
        selected={editingDay != null ? (dayStartTimes[editingDay] ?? DAY_START_DEFAULT) : null}
        onSelect={(time) => {
          if (editingDay != null) onChangeDayStartTimes({ ...dayStartTimes, [editingDay]: time });
          setEditingDay(null);
        }}
        onClose={() => setEditingDay(null)}
      />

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
