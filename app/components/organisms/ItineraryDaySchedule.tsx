import { Ionicons } from '@expo/vector-icons';
import { type Dispatch, type SetStateAction, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { CATEGORIES } from '../../constants/categories';
import { COLORS } from '../../constants/colors';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import { setAddPlaceHandler } from '../../services/addPlaceBridge';
import { addStop, moveStop, removeStop, withTravelTimes } from '../../services/scheduleActions';
import type { Content } from '../../types/content';
import type { ItineraryStop, ServerSchedule, TravelMode } from '../../types/itinerary';
import type { DayRoute } from '../../types/route';
import { computeDayHops, sumDistanceKm } from '../../utils/geoDistance';
import { formatDistanceKm, formatRoadDistance } from '../../utils/itineraryLegLabel';
import { withLegMinutes } from '../../utils/itineraryTravel';
import { addDays, formatDayDate, formatStayDuration, fromDateString } from '../../utils/tripDate';
import { Badge } from '../atoms/Badge';
import { ConfirmModal } from '../molecules/ConfirmModal';
import { ItineraryDayDistanceList } from '../molecules/ItineraryDayDistanceList';
import { ItineraryRouteMap } from '../molecules/ItineraryRouteMap';

interface ItineraryDayScheduleProps {
  stops: ItineraryStop[];
  // 순서 변경·삭제·추가가 이전 값 기준 함수형 업데이트로 돌아야 해서 setState를 그대로 받는다.
  onChangeStops: Dispatch<SetStateAction<ItineraryStop[]>>;
  contentById: Record<string, Content | undefined>;
  routeByDay: Record<number, DayRoute | null>;
  totalDays: number;
  activeDay: number;
  travelDate: string | null;
  // 일정의 이동 수단. 모르는 옛 일정이면 null이다.
  travelMode: TravelMode | null;
  // 고치기 전의 일정. 구간 시간을 그 하루 합계에 맞춘다.
  source: ServerSchedule;
  // ▲▼·× 버튼과 "+ 장소 추가"를 보여줄지.
  editable: boolean;
  // 방문 시각 아래 체류시간 줄을 보여줄지.
  showStayDuration: boolean;
  // 구간 거리 앞에 "차로 "를 붙일지. 구간 거리는 항상 카카오 자동차 경로 조회 결과다.
  showCarLegPrefix: boolean;
  addPlaceRegionIds: string[];
  // "+ 장소 추가"를 누르면 별도 화면(AddPlaceScreen)으로 이동한다. 고른 장소는 addPlaceBridge로 돌아온다.
  onOpenAddPlace: (params: { regionIds: string[]; excludeIds: string[] }) => void;
}

const DayHeadRow = styled(View)`
  flex-direction: row;
  align-items: baseline;
  gap: 9px;
  padding: 22px 20px 0;
  margin-bottom: 16px;
`;

const DayHeadDate = styled(Text)`
  font-size: 18px;
  font-family: ${FONT.bold};
  color: ${COLORS.gray900};
  letter-spacing: -0.4px;
`;

const DayHeadMeta = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 11.5px;
  color: ${COLORS.gray500};
`;

const StopRow = styled(View)`
  flex-direction: row;
  gap: 12px;
  padding-horizontal: 20px;
`;

const TimeColumn = styled(View)`
  width: 46px;
  align-items: flex-end;
`;

const TimeValue = styled(Text)`
  font-size: 13px;
  font-family: ${FONT.bold};
  color: ${COLORS.gray900};
  text-align: right;
`;

const TimeStay = styled(Text)`
  font-size: 9.5px;
  font-family: ${FONT.regular};
  color: ${COLORS.gray500};
  margin-top: 3px;
  text-align: right;
`;

// 행 높이만큼 늘어나는 코랄 세로 띠. 시간 열과 본문 사이를 잇는 자리 표시다.
const Stripe = styled(View)`
  width: 3px;
  align-self: stretch;
  border-radius: 2px;
  background-color: ${COLORS.coral500};
`;

const StopBody = styled(View)`
  flex: 1;
  min-width: 0;
  padding-bottom: 6px;
`;

const NameRow = styled(View)`
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  gap: 7px;
`;

const StopName = styled(Text)`
  font-size: 16px;
  font-family: ${FONT.bold};
  color: ${COLORS.gray900};
  letter-spacing: -0.3px;
`;

// 카테고리 배지는 항목마다 다른 색을 쓰지 않는다 — 이 화면 팔레트는 코랄 + 중성 회색뿐이다.
const CategoryBadge = styled(View)`
  padding-vertical: 2px;
  padding-horizontal: 7px;
  border-radius: 5px;
  background-color: ${COLORS.coral50};
`;

const CategoryLabel = styled(Text)`
  font-size: 10px;
  font-family: ${FONT.bold};
  color: ${COLORS.coral700};
`;

// 주소는 위치 아이콘을 붙인 한 줄 메타 정보, 추천 이유는 옅은 배경 상자로 분리한다 —
// 예전엔 둘 다 11px 회색 글씨라 어디까지가 주소고 어디부터가 설명인지 구분이 안 됐다.
const AddressRow = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 3px;
  margin-top: 5px;
`;

const StopAddress = styled(Text)`
  flex: 1;
  font-family: ${FONT.regular};
  font-size: 11px;
  color: ${COLORS.gray500};
`;

// 정류지 행이 화면 배경(gray50) 위에 바로 놓여 있어 gray50 상자는 묻힌다 — 한 단계 진한 gray100을 쓴다.
const ReasonText = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 18px;
  color: ${COLORS.gray700};
  margin-top: 10px;
  padding: 8px 10px;
  border-radius: 8px;
  background-color: ${COLORS.gray100};
  overflow: hidden;
`;

const OpsColumn = styled(View)`
  gap: 5px;
`;

const OpsButton = styled(TouchableOpacity)<{ $variant: 'move' | 'delete' }>`
  width: 30px;
  height: 27px;
  border-radius: 8px;
  align-items: center;
  justify-content: center;
  background-color: ${({ $variant }) => ($variant === 'delete' ? COLORS.coral50 : COLORS.gray100)};
`;

// 연속한 두 장소 사이에만 보이는 구간 거리. 마지막 장소 뒤에는 없다.
const LegRow = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 9px;
  margin: 10px 0 14px 58px;
`;

const LegLine = styled(View)`
  width: 16px;
  height: 1px;
  background-color: ${COLORS.gray200};
`;

const LegText = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 10.5px;
  color: ${COLORS.gray500};
`;

const EmptyDayBlock = styled(View)`
  background-color: ${COLORS.gray50};
  border-radius: 12px;
  align-items: center;
  padding: 20px;
  margin: 0 20px 16px;
`;

const EmptyDayText = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  color: ${COLORS.gray500};
`;

const AddButton = styled(TouchableOpacity)`
  margin-horizontal: 20px;
  margin-bottom: 16px;
  height: 44px;
  border-radius: 12px;
  background-color: ${COLORS.coral50};
  align-items: center;
  justify-content: center;
`;

const AddButtonLabel = styled(Text)`
  font-size: 12.5px;
  color: ${COLORS.coral700};
  font-family: ${FONT.bold};
`;

const RouteDivider = styled(View)`
  height: 1px;
  background-color: ${COLORS.gray100};
  margin: 26px 20px 0;
`;

const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };

// 일정 결과 화면과 저장한 일정 화면이 같이 쓰는 "선택한 일차" 본문: 일차 제목, 장소 목록
// (편집 버튼·구간 거리 포함), 장소 추가 버튼, 동선 지도와 일차별 거리 목록, 삭제 확인 모달.
export function ItineraryDaySchedule({
  stops,
  onChangeStops,
  contentById,
  routeByDay,
  totalDays,
  activeDay,
  travelDate,
  travelMode,
  source,
  editable,
  showStayDuration,
  showCarLegPrefix,
  addPlaceRegionIds,
  onOpenAddPlace,
}: ItineraryDayScheduleProps) {
  const [deleteTarget, setDeleteTarget] = useState<ItineraryStop | null>(null);

  const dayList = Array.from({ length: totalDays }, (_, i) => i + 1);

  // route(카카오 실도로 거리)가 아직 없으면 좌표로 즉석 계산한 직선거리로 채운다.
  const getDayDistanceKm = (day: number) => {
    const route = routeByDay[day];
    if (route) return route.totalDistanceKm;
    const dayStops = stops.filter((stop) => stop.day === day);
    return sumDistanceKm(computeDayHops(dayStops, contentById));
  };
  const totalTripDistanceKm = dayList.reduce((sum, day) => sum + getDayDistanceKm(day), 0);

  const activeDayStops = withTravelTimes(
    stops.filter((stop) => stop.day === activeDay),
    routeByDay,
  );
  const activeDayDate = travelDate ? addDays(fromDateString(travelDate), activeDay - 1) : null;
  // 장소 목록과 아래 거리 목록이 같은 시간을 보이게 함께 쓴다.
  const activeDayRoute = withLegMinutes(
    routeByDay[activeDay] ?? null,
    activeDayStops,
    source,
    travelMode,
  );
  const activeDayLegs =
    activeDayRoute?.legs ??
    computeDayHops(activeDayStops, contentById).map((hop) => ({
      ...hop,
      durationMinutes: null as number | null,
    }));
  const activeDayDistanceKm = getDayDistanceKm(activeDay);
  // 장소 정보를 아직 못 불러왔으면 0km라 거리를 숨긴다.
  const activeDayDistanceText =
    activeDayStops.length > 1 && activeDayDistanceKm > 0
      ? formatDistanceKm(activeDayDistanceKm)
      : null;
  const activeDayMeta = [`${activeDay}일차`, `${activeDayStops.length}곳`, activeDayDistanceText]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <DayHeadRow>
        <DayHeadDate>
          {activeDayDate ? formatDayDate(activeDayDate) : `${activeDay}일차`}
        </DayHeadDate>
        <DayHeadMeta>{activeDayMeta}</DayHeadMeta>
      </DayHeadRow>

      {activeDayStops.length === 0 ? (
        <EmptyDayBlock>
          <EmptyDayText>이 날은 아직 비어 있어요</EmptyDayText>
        </EmptyDayBlock>
      ) : (
        activeDayStops.map((stop, index) => {
          const content = contentById[stop.contentId];
          const category = content && CATEGORIES.find((c) => c.id === content.category);
          const stayDuration = showStayDuration
            ? formatStayDuration(stop.startTime, stop.endTime)
            : null;
          const hopToNext = activeDayLegs.find((leg) => leg.fromContentId === stop.contentId);
          const isFirst = index === 0;
          const isLast = index === activeDayStops.length - 1;
          return (
            <View key={stop.contentId}>
              <StopRow>
                <TimeColumn>
                  <TimeValue numberOfLines={1}>{stop.startTime}</TimeValue>
                  {stayDuration && <TimeStay numberOfLines={1}>{stayDuration}</TimeStay>}
                </TimeColumn>
                <Stripe />
                <StopBody>
                  {(category || stop.addedByAi || stop.addedForRest) && (
                    <NameRow style={{ marginBottom: 0 }}>
                      {category && (
                        <CategoryBadge>
                          <CategoryLabel>{category.label}</CategoryLabel>
                        </CategoryBadge>
                      )}
                      {/* addedByAi와 addedForRest가 동시에 true인 경우는 서버 계약상 없다.
                          저장된 일정(daysToStops)은 둘 다 항상 false라 카테고리 배지만 보인다. */}
                      {stop.addedByAi && (
                        <Badge label="AI 추천" color={COLORS.teal700} bg={COLORS.teal50} />
                      )}
                      {stop.addedForRest && (
                        <Badge label="휴식" color={COLORS.gray700} bg={COLORS.gray100} />
                      )}
                    </NameRow>
                  )}
                  <NameRow>
                    <StopName>{content?.name}</StopName>
                  </NameRow>
                  {content?.address && (
                    <AddressRow>
                      <Ionicons name="location-outline" size={11} color={COLORS.gray400} />
                      <StopAddress numberOfLines={1}>{content.address}</StopAddress>
                    </AddressRow>
                  )}
                  {/* 이유가 비어 있으면 회색 상자만 덩그러니 남으니 상자째 숨긴다. */}
                  {stop.reason ? <ReasonText>{stop.reason}</ReasonText> : null}
                </StopBody>
                {editable && (
                  <OpsColumn>
                    <OpsButton
                      $variant="move"
                      disabled={isFirst}
                      hitSlop={HIT_SLOP}
                      onPress={() => onChangeStops((prev) => moveStop(prev, stop.contentId, 'up'))}
                      accessibilityLabel="위로"
                    >
                      <Ionicons
                        name="chevron-up-outline"
                        size={14}
                        color={isFirst ? COLORS.gray300 : COLORS.gray700}
                      />
                    </OpsButton>
                    <OpsButton
                      $variant="move"
                      disabled={isLast}
                      hitSlop={HIT_SLOP}
                      onPress={() =>
                        onChangeStops((prev) => moveStop(prev, stop.contentId, 'down'))
                      }
                      accessibilityLabel="아래로"
                    >
                      <Ionicons
                        name="chevron-down-outline"
                        size={14}
                        color={isLast ? COLORS.gray300 : COLORS.gray700}
                      />
                    </OpsButton>
                    <OpsButton
                      $variant="delete"
                      hitSlop={HIT_SLOP}
                      onPress={() => setDeleteTarget(stop)}
                      accessibilityLabel="삭제"
                    >
                      <Ionicons name="close-outline" size={16} color={COLORS.coral700} />
                    </OpsButton>
                  </OpsColumn>
                )}
              </StopRow>
              {!isLast && hopToNext && (
                <LegRow>
                  <LegLine />
                  <LegText>
                    {formatRoadDistance(hopToNext.distanceKm, hopToNext.durationMinutes, {
                      distance: showCarLegPrefix ? '차로 ' : '',
                    })}
                  </LegText>
                </LegRow>
              )}
            </View>
          );
        })
      )}
      {editable && (
        <AddButton
          onPress={() => {
            // 고른 장소는 지금 보고 있는 일차에 넣는다 — 화면을 연 시점의 activeDay를 묶어둔다.
            const day = activeDay;
            setAddPlaceHandler((contentId) =>
              onChangeStops((prev) => addStop(prev, contentId, day)),
            );
            onOpenAddPlace({
              regionIds: addPlaceRegionIds,
              excludeIds: stops.map((s) => s.contentId),
            });
          }}
        >
          <AddButtonLabel>+ 장소 추가</AddButtonLabel>
        </AddButton>
      )}

      <RouteDivider />
      <ItineraryRouteMap
        stops={stops}
        contentById={contentById}
        routeByDay={routeByDay}
        totalDays={totalDays}
        selectedDay={activeDay}
        dayLabel={`${activeDay}일차`}
        dayDistanceText={activeDayDistanceText}
      />
      <ItineraryDayDistanceList
        day={activeDay}
        dayStops={activeDayStops}
        contentById={contentById}
        route={activeDayRoute}
        tripTotalDistanceKm={totalTripDistanceKm}
      />
      {/* RN Modal이라 ScrollView 안에 둬도 화면 전체 위에 뜬다. */}
      <ConfirmModal
        visible={deleteTarget != null}
        title="이 장소를 일정에서 뺄까요?"
        confirmLabel="빼기"
        cancelLabel="취소"
        destructive
        onConfirm={() => {
          if (deleteTarget) onChangeStops((prev) => removeStop(prev, deleteTarget.contentId));
          setDeleteTarget(null);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  );
}
