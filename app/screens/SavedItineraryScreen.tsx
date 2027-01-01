import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Alert, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { SkeletonBox } from '../components/atoms/SkeletonBox';
import { AiItineraryNotice } from '../components/molecules/AiItineraryNotice';
import { ItineraryBottomBar } from '../components/molecules/ItineraryBottomBar';
import { ItineraryDayTabs } from '../components/molecules/ItineraryDayTabs';
import { ItineraryStopSkeleton } from '../components/molecules/ItineraryStopSkeleton';
import { ItineraryTitleModal } from '../components/molecules/ItineraryTitleModal';
import { ItineraryDaySchedule } from '../components/organisms/ItineraryDaySchedule';
import { COLORS } from '../constants/colors';
import { REGIONS } from '../constants/regions';
import { WORD_WRAP } from '../constants/textWrap';
import { FONT } from '../constants/typography';
import { useContents } from '../hooks/useContents';
import { useContentsByIds } from '../hooks/useContentsByIds';
import { loadStopsWithTravel, useItineraryRoutes } from '../hooks/useItineraryRoutes';
import { toErrorMessage } from '../services/apiError';
import type { SavedItinerarySummary } from '../services/itineraryHistoryStorage';
import {
  getItineraryPlan,
  type ItineraryPlan,
  updateItineraryPlan,
} from '../services/itineraryService';
import { shareItinerary } from '../services/shareItinerary';
import { createShareLink } from '../services/shareService';
import type { ItineraryStop } from '../types/itinerary';
import { formatDateRange } from '../utils/tripDate';

interface SavedItineraryScreenProps {
  itineraryId: string;
  // 저장에 성공하면 홈/마이페이지 목록도 같이 최신화할 수 있도록 알려준다. 목록 화면이 없는
  // 경로(딥링크 등)에서는 안 넘겨도 되게 선택값으로 둔다.
  onSaved?: (summary: SavedItinerarySummary) => void;
  // 편집 모드의 "+ 장소 추가"를 누르면 별도 화면(AddPlaceScreen)으로 이동한다. 고른 장소는 addPlaceBridge로 돌아온다.
  onOpenAddPlace: (params: { regionIds: string[]; excludeIds: string[] }) => void;
}

// 이 화면은 네이티브 스택 헤더(RootNavigator의 headerScreenOptions)가 이미 위에 떠 있어서
// top 세이프에어리어를 또 적용하면 헤더와 본문 사이가 붕 떠 보인다.
const ScreenContainer = styled(SafeAreaView)`
  flex: 1;
  background-color: ${COLORS.gray50};
`;

const CenterBox = styled(View)`
  flex: 1;
  align-items: center;
  justify-content: center;
  padding: 24px;
  gap: 12px;
`;

// ScrollView 밖에 둬서 스크롤해도 일차 탭이 계속 눌리는 위치에 남아있게 한다(ItineraryResultScreen과 동일).
const Header = styled(View)`
  padding: 16px 20px 4px;
  border-bottom-width: 1px;
  border-bottom-color: ${COLORS.gray100};
`;

const TitleRow = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 6px;
`;

const Title = styled(Text)`
  flex-shrink: 1;
  font-size: 20px;
  font-family: ${FONT.bold};
  color: ${COLORS.gray900};
`;

const TitleEditButton = styled(TouchableOpacity)`
  padding: 6px;
`;

const Subtitle = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 14px;
  color: ${COLORS.gray500};
  margin-top: 6px;
`;

const RetryButton = styled(TouchableOpacity)`
  margin-top: 4px;
  border-width: 1px;
  border-color: ${COLORS.coral500};
  border-radius: 8px;
  padding-vertical: 8px;
  padding-horizontal: 16px;
`;

const RetryLabel = styled(Text)`
  color: ${COLORS.coral500};
  font-size: 14px;
  font-family: ${FONT.medium};
`;

// 지역·기간·총 곳 수를 코랄 톤 블록 하나로 묶는다(ItineraryResultScreen의 여행 요약 카드와 동일 톤).
const SummaryCard = styled(View)`
  background-color: ${COLORS.coral50};
  border-radius: 14px;
  margin: 18px 20px 4px;
  padding: 14px 16px;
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
  font-family: ${FONT.bold};
  color: ${COLORS.coral700};
`;

const SummaryDivider = styled(View)`
  width: 1px;
  height: 12px;
  background-color: ${COLORS.coral100};
`;

const EditingBanner = styled(View)`
  flex-direction: row;
  gap: 8px;
  background-color: ${COLORS.coral50};
  border-radius: 12px;
  margin: 12px 20px 4px;
  padding: 12px 14px;
`;

const EditingBannerText = styled(Text).attrs(WORD_WRAP)`
  flex: 1;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 18px;
  color: ${COLORS.coral700};
`;

const ButtonRow = styled(View)`
  flex-direction: row;
  gap: 9px;
`;

const SecondaryButton = styled(TouchableOpacity)<{ $disabled?: boolean }>`
  flex: 1;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 54px;
  border-radius: 15px;
  background-color: ${COLORS.gray50};
  border-width: 1px;
  border-color: ${({ $disabled }) => ($disabled ? COLORS.gray100 : COLORS.gray200)};
`;

const SecondaryButtonLabel = styled(Text)<{ $disabled?: boolean }>`
  color: ${({ $disabled }) => ($disabled ? COLORS.gray400 : COLORS.gray700)};
  font-size: 15px;
  font-family: ${FONT.bold};
`;

const PrimaryButton = styled(TouchableOpacity)<{ $disabled: boolean }>`
  flex: 1;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 54px;
  border-radius: 15px;
  background-color: ${({ $disabled }) => ($disabled ? COLORS.gray200 : COLORS.coral500)};
  shadow-color: ${COLORS.coral500};
  shadow-opacity: ${({ $disabled }) => ($disabled ? 0 : 0.24)};
  shadow-radius: 20px;
  shadow-offset: 0px 8px;
  elevation: ${({ $disabled }) => ($disabled ? 0 : 6)};
`;

const PrimaryButtonLabel = styled(Text)`
  color: ${COLORS.white};
  font-size: 15px;
  font-family: ${FONT.bold};
`;

// "저장한 여행" 목록에서 일정을 열면 이 화면으로 온다. 예전엔 "일정 수정"을 누르면 방금 AI가
// 만든 일정을 보여주는 화면(ItineraryResultScreen)으로 이동시켜서 거기서 고치게 했는데,
// 그러면 화면이 "일정이 완성됐어요" 문구·진행 스텝 같은 생성 흐름 UI를 그대로 뒤집어쓴 채
// 나타나서 지금 하려는 게 "수정"인지 "새로 만들기"인지 헷갈렸다. 이제는 "일정 수정" 버튼이
// 이 화면 자체를 편집 모드로 바꿔서, 같은 화면 안에서 장소 추가·삭제·순서 변경을 하고
// 바로 저장한다.
export function SavedItineraryScreen({
  itineraryId,
  onSaved,
  onOpenAddPlace,
}: SavedItineraryScreenProps) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<'loading' | 'done' | 'error'>('loading');
  const [plan, setPlan] = useState<ItineraryPlan | null>(null);
  const [stops, setStops] = useState<ItineraryStop[]>([]);
  const [isSharing, setIsSharing] = useState(false);

  const [isEditing, setIsEditing] = useState(false);
  const [editSaveState, setEditSaveState] = useState<'idle' | 'saving' | 'error'>('idle');

  const [showTitleModal, setShowTitleModal] = useState(false);
  const [titleSaveState, setTitleSaveState] = useState<'idle' | 'saving'>('idle');
  // 일차 탭 하나로 장소 리스트와 동선 섹션(지도·구간 거리)이 함께 갱신된다.
  const [selectedDay, setSelectedDay] = useState(1);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    getItineraryPlan(itineraryId)
      .then((result) => {
        if (cancelled) return;
        setPlan(result);
        setStops(result.stops);
        setStatus('done');
      })
      .catch(() => {
        if (!cancelled) setStatus('error');
      });
    return () => {
      cancelled = true;
    };
  }, [itineraryId]);

  const stopIds = stops.map((s) => s.contentId);
  const { contents: stopContents, isLoading: isLoadingStopContents } = useContentsByIds(stopIds);
  // 장소 추가 화면(AddPlaceScreen)과 같은 쿼리 키라 그 화면에서 불러온 페이지를 그대로 공유한다 —
  // 방금 추가한 장소의 이름·좌표가 stopContents 재조회를 기다리지 않고 바로 보인다. 그냥 보기만
  // 할 때도 지역 전체 콘텐츠를 매번 불러오지 않도록 편집 모드에서만 활성화한다.
  const { contents: regionContents } = useContents(isEditing && plan ? [plan.region] : []);
  const contentById = useMemo(() => {
    const map = Object.fromEntries(regionContents.map((c) => [c.id, c]));
    for (const c of stopContents) map[c.id] = c;
    return map;
  }, [regionContents, stopContents]);

  // totalDays는 지도·일차 탭(useItineraryRoutes)에도 필요해서, 로딩/에러 조기 return보다
  // 앞에 둬야 훅 호출 순서가 렌더마다 흔들리지 않는다. plan이 아직 없으면(로딩 중) 1로 둔다 —
  // 이 값은 그 상태에서 화면에 그려지지 않으므로 실제로 쓰이진 않는다.
  const totalDays = plan
    ? plan.duration != null
      ? plan.duration + 1
      : Math.max(1, ...stops.map((s) => s.day))
    : 1;
  const { routeByDay } = useItineraryRoutes(stops, contentById, totalDays, isLoadingStopContents);
  const activeDay = Math.min(selectedDay, totalDays);

  // updateItineraryPlan은 PATCH로 일정 전체(제목 포함)를 다시 보내는 방식이라, 이름만 바꿀 때도
  // days[].items의 title을 채워야 한다 — 편집 저장(handleSaveEdits)과 이름 저장(handleConfirmTitle)
  // 둘 다 이 매핑이 필요해서 공통으로 뺐다.
  const buildTitleByContentId = () =>
    Object.fromEntries(stops.map((s) => [s.contentId, contentById[s.contentId]?.name ?? '']));

  const handleShare = async () => {
    setIsSharing(true);
    try {
      const link = await createShareLink(itineraryId);
      await shareItinerary(plan?.title ?? '나만의 여행 일정', link);
    } catch (error) {
      // 원인을 남기지 않으면 서버 응답인지 네트워크 문제인지 구분할 수 없다.
      console.warn('[share] 공유 링크 생성 실패', { itineraryId, error });
      Alert.alert('공유 링크 생성 실패', toErrorMessage(error, '잠시 후 다시 시도해주세요.'));
    } finally {
      setIsSharing(false);
    }
  };

  const handleStartEdit = () => {
    setIsEditing(true);
    setEditSaveState('idle');
  };

  const handleCancelEdit = () => {
    // 저장을 안 눌렀으니 지금까지 편집 중이던 변경사항은 버리고 원래 저장된 내용으로 되돌린다.
    if (plan) setStops(plan.stops);
    setIsEditing(false);
    setEditSaveState('idle');
  };

  const handleSaveEdits = async () => {
    if (!plan) return;
    // days[].items는 서버에서 빈 배열을 거부한다(@NotEmpty). 모든 장소를 지운 채로
    // 저장하면 그대로 검증 실패로 이어지므로, 요청을 보내기 전에 미리 막는다.
    if (stops.length === 0) {
      Alert.alert('저장할 장소가 없어요', '일정에서 장소를 모두 지우면 저장할 수 없어요.');
      return;
    }
    setEditSaveState('saving');
    try {
      const saved = await updateItineraryPlan(itineraryId, {
        title: plan.title,
        region: plan.region,
        travelDate: plan.travelDate,
        duration: plan.duration,
        stops: await loadStopsWithTravel(queryClient, stops, contentById, isLoadingStopContents),
        titleByContentId: buildTitleByContentId(),
        source: plan,
      });
      setPlan(saved);
      setStops(saved.stops);
      setIsEditing(false);
      setEditSaveState('idle');
      // "저장한 여행" 카드 사진은 첫 방문지 콘텐츠를 기준으로 캐시돼 있다(useItineraryFirstStopPhotos).
      // 방문지 순서를 바꾸거나 첫 방문지를 지웠는데 이 캐시를 그대로 두면, 홈은 루트 스택
      // 아래에 계속 마운트돼 있어 refetchOnMount도 안 타서 gc되거나 앱을 재시작하기 전까지
      // 예전 첫 방문지의 사진이 계속 보인다 — 저장 성공 시점에 직접 무효화해 새 첫 방문지
      // 기준으로 다시 가져오게 한다.
      queryClient.invalidateQueries({ queryKey: ['itinerary-first-stop', itineraryId] });
      onSaved?.({
        itineraryId,
        title: saved.title,
        region: saved.region,
        travelDate: saved.travelDate,
        duration: saved.duration,
        savedAt: new Date().toISOString(),
      });
    } catch (error) {
      // 원인을 남기지 않으면 서버 응답인지 네트워크 문제인지 구분할 수 없다.
      console.warn('[itinerary] 일정 수정 저장 실패', { itineraryId, error });
      setEditSaveState('error');
      Alert.alert('저장 실패', toErrorMessage(error, '잠시 후 다시 시도해주세요.'));
    }
  };

  // 장소 편집과 별개로, 일정 제목만 따로 고칠 수 있게 한다(헤더의 연필 아이콘 → 모달).
  // 장소 편집 중일 때는 아직 저장 안 된 stops가 섞여 있을 수 있어 연필 버튼 자체를 숨긴다
  // (JSX 쪽에서 isEditing이면 렌더링하지 않음).
  const handleConfirmTitle = async (title: string) => {
    if (!plan) return;
    setTitleSaveState('saving');
    try {
      const saved = await updateItineraryPlan(itineraryId, {
        title,
        region: plan.region,
        travelDate: plan.travelDate,
        duration: plan.duration,
        stops,
        titleByContentId: buildTitleByContentId(),
        source: plan,
      });
      setPlan(saved);
      setStops(saved.stops);
      setShowTitleModal(false);
      onSaved?.({
        itineraryId,
        title: saved.title,
        region: saved.region,
        travelDate: saved.travelDate,
        duration: saved.duration,
        savedAt: new Date().toISOString(),
      });
    } catch (error) {
      // 원인을 남기지 않으면 서버 응답인지 네트워크 문제인지 구분할 수 없다.
      console.warn('[itinerary] 일정 이름 변경 실패', { itineraryId, error });
      Alert.alert('이름 변경 실패', toErrorMessage(error, '잠시 후 다시 시도해주세요.'));
    } finally {
      setTitleSaveState('idle');
    }
  };

  if (status === 'loading') {
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']}>
        <Header>
          <SkeletonBox width="60%" height={20} radius={4} />
        </Header>
        <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
          <ItineraryStopSkeleton />
        </ScrollView>
      </ScreenContainer>
    );
  }

  if (status === 'error' || !plan) {
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']}>
        <CenterBox>
          <Subtitle>일정을 불러오지 못했어요.</Subtitle>
          <RetryButton onPress={() => setStatus('loading')} activeOpacity={0.8}>
            <RetryLabel>다시 시도</RetryLabel>
          </RetryButton>
        </CenterBox>
      </ScreenContainer>
    );
  }

  const regionName = REGIONS.find((r) => r.id === plan.region)?.name ?? null;
  const dateRange = formatDateRange(plan.travelDate, plan.duration);

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <Header>
        <TitleRow>
          <Title numberOfLines={1}>{plan.title}</Title>
          {!isEditing && (
            <TitleEditButton
              onPress={() => setShowTitleModal(true)}
              activeOpacity={0.7}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <Ionicons name="pencil-outline" size={16} color={COLORS.gray500} />
            </TitleEditButton>
          )}
        </TitleRow>
        <ItineraryDayTabs
          totalDays={totalDays}
          activeDay={activeDay}
          stops={stops}
          onSelectDay={setSelectedDay}
          marginTop={14}
        />
      </Header>
      <ScrollView
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100 }}
      >
        {(regionName || dateRange) && (
          <SummaryCard>
            {regionName && (
              <SummaryItem>
                <Ionicons name="location-outline" size={13} color={COLORS.coral700} />
                <SummaryText>{regionName}</SummaryText>
              </SummaryItem>
            )}
            {dateRange && (
              <>
                {regionName && <SummaryDivider />}
                <SummaryItem>
                  <Ionicons name="calendar-outline" size={13} color={COLORS.coral700} />
                  <SummaryText>{dateRange}</SummaryText>
                </SummaryItem>
              </>
            )}
            <SummaryDivider />
            <SummaryText>총 {stops.length}곳</SummaryText>
          </SummaryCard>
        )}

        <AiItineraryNotice stops={stops} hidden={isEditing} />

        {isEditing && (
          <EditingBanner>
            <Ionicons name="create-outline" size={14} color={COLORS.coral700} />
            <EditingBannerText>
              장소 오른쪽 ▲▼로 순서를, ×로 제거를, "+ 장소 추가"로 새 장소를 넣을 수 있어요. 끝나면
              아래 "변경사항 저장"을 눌러주세요.
            </EditingBannerText>
          </EditingBanner>
        )}

        <ItineraryDaySchedule
          stops={stops}
          onChangeStops={setStops}
          contentById={contentById}
          routeByDay={routeByDay}
          totalDays={totalDays}
          activeDay={activeDay}
          travelDate={plan.travelDate}
          travelMode={plan.travelMode}
          source={plan}
          // 저장하는 동안 고친 내용은 저장 응답으로 덮여 사라지므로 편집 버튼을 숨긴다.
          editable={isEditing && editSaveState !== 'saving'}
          showStayDuration={false}
          showCarLegPrefix
          addPlaceRegionIds={[plan.region]}
          onOpenAddPlace={onOpenAddPlace}
        />
      </ScrollView>
      <ItineraryBottomBar>
        {isEditing ? (
          <ButtonRow>
            <SecondaryButton
              onPress={handleCancelEdit}
              activeOpacity={0.8}
              disabled={editSaveState === 'saving'}
              $disabled={editSaveState === 'saving'}
            >
              <SecondaryButtonLabel $disabled={editSaveState === 'saving'}>
                취소
              </SecondaryButtonLabel>
            </SecondaryButton>
            <PrimaryButton
              onPress={handleSaveEdits}
              activeOpacity={0.8}
              disabled={editSaveState === 'saving' || stops.length === 0}
              $disabled={editSaveState === 'saving' || stops.length === 0}
            >
              <PrimaryButtonLabel>
                {editSaveState === 'saving' ? '저장 중...' : '변경사항 저장'}
              </PrimaryButtonLabel>
            </PrimaryButton>
          </ButtonRow>
        ) : (
          <ButtonRow>
            <SecondaryButton onPress={handleStartEdit} activeOpacity={0.8}>
              <Ionicons name="create-outline" size={16} color={COLORS.gray700} />
              <SecondaryButtonLabel>일정 수정</SecondaryButtonLabel>
            </SecondaryButton>
            <PrimaryButton
              onPress={handleShare}
              activeOpacity={0.8}
              disabled={isSharing}
              $disabled={isSharing}
            >
              {!isSharing && <Ionicons name="share-outline" size={16} color={COLORS.white} />}
              <PrimaryButtonLabel>
                {isSharing ? '공유 링크 만드는 중...' : '일정 공유'}
              </PrimaryButtonLabel>
            </PrimaryButton>
          </ButtonRow>
        )}
      </ItineraryBottomBar>
      <ItineraryTitleModal
        visible={showTitleModal}
        initialTitle={plan.title}
        isSaving={titleSaveState === 'saving'}
        heading="일정 이름을 수정해주세요"
        subtitle="저장한 여행 목록에도 바로 반영돼요"
        onConfirm={handleConfirmTitle}
        onClose={() => setShowTitleModal(false)}
      />
    </ScreenContainer>
  );
}
