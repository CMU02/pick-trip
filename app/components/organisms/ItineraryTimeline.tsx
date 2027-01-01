import { Ionicons } from '@expo/vector-icons';
import { type Dispatch, type SetStateAction, useState } from 'react';
import { Modal, Pressable, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { CATEGORIES } from '../../constants/categories';
import { COLORS } from '../../constants/colors';
import { SCREEN_SIDE_PADDING } from '../../constants/layout';
import { WORD_WRAP } from '../../constants/textWrap';
import { TIMELINE_BODY_INSET, TIMELINE_COLORS } from '../../constants/timelineTheme';
import { FONT } from '../../constants/typography';
import { setAddPlaceHandler } from '../../services/addPlaceBridge';
import { addStop, moveStop, removeStop, withTravelTimes } from '../../services/scheduleActions';
import type { Content } from '../../types/content';
import type { IoniconName } from '../../types/icon';
import type { ItineraryStop, ServerSchedule, TravelMode } from '../../types/itinerary';
import type { DayRoute } from '../../types/route';
import { computeDayHops } from '../../utils/geoDistance';
import { formatLegLabel } from '../../utils/itineraryLegLabel';
import { withLegMinutes } from '../../utils/itineraryTravel';
import { withEulReul } from '../../utils/josa';
import {
  nextMenuHeight,
  type TimelineMenuPlacement,
  timelineMenuPlacement,
  timelineMenuTop,
} from '../../utils/timelineMenu';
import { formatMinutesDuration, formatStayDuration } from '../../utils/tripDate';
import { PlacePhoto } from '../atoms/PlacePhoto';
import { TimelineNumber, TimelineRow } from '../molecules/TimelineRow';

interface ItineraryTimelineProps {
  stops: ItineraryStop[];
  // 순서 변경·삭제·추가가 이전 값 기준 함수형 업데이트로 돌아야 해서 setState를 그대로 받는다.
  onChangeStops: Dispatch<SetStateAction<ItineraryStop[]>>;
  contentById: Record<string, Content | undefined>;
  // 고른 일차의 구간 거리(카카오 실도로). 아직 없으면 좌표로 잰 직선거리로 채운다.
  route: DayRoute | null;
  activeDay: number;
  // 지금 보는 안의 이동수단. 구간 거리는 늘 카카오 자동차 경로라 자동차 안일 때만 "차로"라고 쓴다.
  travelMode: TravelMode | null;
  // 고치기 전의 안. 구간 시간을 그 하루 합계에 맞춘다. 서버가 만들지 않은 일정이면 null이다.
  source: ServerSchedule | null;
  addPlaceRegionIds: string[];
  // "이 날에 장소 더하기"를 누르면 별도 화면(AddPlaceScreen)으로 이동한다. 고른 장소는 addPlaceBridge로 돌아온다.
  onOpenAddPlace: (params: { regionIds: string[]; excludeIds: string[] }) => void;
  // 메뉴의 "자세히 보기"(시안 data-act="detail"). 없으면 그 항목을 숨긴다.
  onPressDetail?: (contentId: string) => void;
}

interface MenuState {
  stop: ItineraryStop;
  // 메뉴를 띄울 화면 y 위치(누른 지점 아래).
  anchorY: number;
  confirming: boolean;
  // 처음 열린 방향. 위로 열린 메뉴는 빼기 확인으로 작아져도 위에 남긴다.
  placement: TimelineMenuPlacement;
}

const MENU_WIDTH = 216;
const MENU_ITEM_HEIGHT = 46;
const MENU_GAP = 18;
// 빼기 확인 카드 추정 높이(실제 높이를 재기 전 첫 프레임용): 제목 위아래 여백 28 + 두 줄 40 + 버튼 47.
const CONFIRM_ESTIMATED_HEIGHT = 115;

const LegContent = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 6px;
  padding-left: 6px;
`;

const LegText = styled(Text)`
  flex-shrink: 1;
  font-family: ${FONT.regular};
  font-size: 12px;
  color: ${COLORS.ink500};
`;

const StopLine = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 8px;
`;

// 시안 .tl-body: 누르면 옅은 바탕과 진한 테두리로 고른 장소를 표시한다.
const StopCard = styled(Pressable)<{ $active: boolean }>`
  flex: 1;
  min-width: 0;
  flex-direction: row;
  align-items: center;
  gap: 12px;
  min-height: 62px;
  padding: 4.5px;
  border-radius: 16px;
  border-width: 1.5px;
  border-color: ${({ $active }) => ($active ? COLORS.ink900 : 'transparent')};
  background-color: ${({ $active }) => ($active ? TIMELINE_COLORS.surfaceSoft : 'transparent')};
`;

const Info = styled(View)`
  flex: 1;
  min-width: 0;
`;

const Name = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 15px;
  line-height: 21px;
  color: ${COLORS.ink900};
`;

const MetaRow = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 6px;
  margin-top: 3px;
`;

const Meta = styled(Text)`
  flex-shrink: 1;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;

const Tag = styled(View)<{ $soft: boolean }>`
  height: 20px;
  padding-horizontal: 7px;
  border-radius: 10px;
  justify-content: center;
  background-color: ${({ $soft }) => ($soft ? COLORS.lineCard : COLORS.coral600)};
`;

const TagLabel = styled(Text)<{ $soft: boolean }>`
  font-family: ${FONT.semibold};
  font-size: 11px;
  line-height: 14px;
  color: ${({ $soft }) => ($soft ? COLORS.ink700 : COLORS.white)};
`;

const MoreButton = styled(TouchableOpacity)`
  width: 34px;
  height: 34px;
  border-radius: 17px;
  border-width: 1px;
  border-color: ${COLORS.lineStrong};
  background-color: ${COLORS.white};
  align-items: center;
  justify-content: center;
`;

// 장소별 안내(휴무·개장 전 대기 등). 놓치면 헛걸음이라 펼치지 않아도 늘 보인다.
const StopNotes = styled(View)`
  margin: 6px 42px 4px 0;
  padding: 10px 12px;
  border-radius: 14px;
  background-color: ${COLORS.bgSoft};
  gap: 6px;
`;

const StopNoteRow = styled(View)`
  flex-direction: row;
  align-items: flex-start;
  gap: 6px;
`;

const StopNoteText = styled(Text).attrs(WORD_WRAP)`
  flex: 1;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink700};
`;

// 고른 장소 아래: AI가 이 장소를 넣은 이유와 주소. 시안 줄에는 자리가 없어 펼쳐서 보여 준다.
const DetailPanel = styled(View)`
  margin: 8px 42px 6px 0;
  padding: 10px 12px;
  border-radius: 14px;
  background-color: ${COLORS.bgSoft};
  gap: 6px;
`;

const ReasonText = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 13px;
  line-height: 19px;
  color: ${COLORS.ink700};
`;

const AddressRow = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 3px;
`;

const AddressText = styled(Text)`
  flex: 1;
  font-family: ${FONT.regular};
  font-size: 12px;
  color: ${COLORS.ink500};
`;

const EmptyDay = styled(View)`
  padding: 20px;
  border-radius: 14px;
  align-items: center;
  background-color: ${COLORS.bgSoft};
`;

const EmptyDayText = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 13px;
  color: ${COLORS.ink500};
`;

const AddPlaceButton = styled(TouchableOpacity)`
  align-self: flex-start;
  margin-top: 14px;
  margin-left: ${TIMELINE_BODY_INSET}px;
  height: 30px;
  padding-horizontal: 12px;
  border-radius: 15px;
  border-width: 1px;
  border-color: ${COLORS.lineStrong};
  background-color: ${COLORS.white};
  flex-direction: row;
  align-items: center;
  gap: 4px;
`;

const AddPlaceLabel = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 12px;
  color: ${COLORS.ink900};
`;

const MenuDim = styled(Pressable)`
  flex: 1;
  background-color: ${TIMELINE_COLORS.menuDim};
`;

const MenuCard = styled(View)`
  position: absolute;
  right: ${SCREEN_SIDE_PADDING}px;
  width: ${MENU_WIDTH}px;
  border-radius: 18px;
  background-color: ${COLORS.white};
  overflow: hidden;
  shadow-color: #000;
  shadow-opacity: 0.2;
  shadow-radius: 16px;
  shadow-offset: 0px 12px;
  elevation: 12;
`;

const MenuItem = styled(TouchableOpacity)<{ $first: boolean }>`
  height: ${MENU_ITEM_HEIGHT}px;
  padding-horizontal: 16px;
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  border-top-width: ${({ $first }) => ($first ? 0 : 1)}px;
  border-top-color: ${TIMELINE_COLORS.lineSoft};
`;

const MenuLabel = styled(Text)<{ $disabled?: boolean; $danger?: boolean }>`
  font-family: ${({ $danger }) => ($danger ? FONT.semibold : FONT.regular)};
  font-size: 15px;
  color: ${({ $disabled, $danger }) =>
    $disabled ? TIMELINE_COLORS.disabledText : $danger ? COLORS.coral600 : COLORS.ink900};
`;

const ConfirmTitle = styled(Text).attrs(WORD_WRAP)`
  padding: 16px 16px 12px;
  font-family: ${FONT.semibold};
  font-size: 14px;
  line-height: 20px;
  color: ${COLORS.ink900};
`;

const ConfirmActions = styled(View)`
  flex-direction: row;
  border-top-width: 1px;
  border-top-color: ${TIMELINE_COLORS.lineSoft};
`;

const ConfirmButton = styled(TouchableOpacity)`
  flex: 1;
  height: ${MENU_ITEM_HEIGHT}px;
  align-items: center;
  justify-content: center;
`;

function MenuRow({
  label,
  icon,
  first = false,
  disabled = false,
  danger = false,
  onPress,
}: {
  label: string;
  icon: IoniconName;
  first?: boolean;
  disabled?: boolean;
  danger?: boolean;
  onPress: () => void;
}) {
  const color = disabled ? TIMELINE_COLORS.disabledText : danger ? COLORS.coral600 : COLORS.ink900;
  return (
    <MenuItem
      $first={first}
      disabled={disabled}
      onPress={onPress}
      activeOpacity={0.6}
      accessibilityRole="menuitem"
      accessibilityState={{ disabled }}
    >
      <MenuLabel $disabled={disabled} $danger={danger}>
        {label}
      </MenuLabel>
      <Ionicons name={icon} size={18} color={color} />
    </MenuItem>
  );
}

// 일정 결과 화면의 세로 타임라인(시안 .tl): 시각 | 번호 | 사진·이름 | 더보기. 장소 사이에는 이동 구간을,
// 끝에는 "이 날에 장소 더하기"를 둔다. 순서 바꾸기·빼기는 더보기(…)나 길게 누르기로 여는 메뉴에서 한다.
export function ItineraryTimeline({
  stops,
  onChangeStops,
  contentById,
  route,
  activeDay,
  travelMode,
  source,
  addPlaceRegionIds,
  onOpenAddPlace,
  onPressDetail,
}: ItineraryTimelineProps) {
  const { height: windowHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  // 메뉴 카드 실제 높이. 빼기 확인 단계·큰 글씨·긴 장소명으로 달라진다. 0이면 아직 재지 못한 것이다.
  const [measuredMenuHeight, setMeasuredMenuHeight] = useState(0);

  const dayStops = withTravelTimes(
    stops.filter((stop) => stop.day === activeDay),
    { [activeDay]: route },
  );
  const isRoad = route?.distanceBasis === 'ROAD';
  const legs =
    withLegMinutes(route, dayStops, source, travelMode)?.legs ??
    computeDayHops(dayStops, contentById).map((hop) => ({
      ...hop,
      durationMinutes: null as number | null,
    }));
  const isCar = travelMode === 'CAR';

  const listMenuHeight = MENU_ITEM_HEIGHT * (onPressDetail ? 4 : 3);
  const menuBounds = {
    gap: MENU_GAP,
    windowHeight,
    insetTop: insets.top,
    insetBottom: insets.bottom,
  };
  const openMenu = (stop: ItineraryStop, pageY: number) => {
    setMeasuredMenuHeight(0);
    const top = timelineMenuTop({ anchorY: pageY, menuHeight: listMenuHeight, ...menuBounds });
    setMenu({
      stop,
      anchorY: pageY,
      confirming: false,
      placement: timelineMenuPlacement(top, pageY),
    });
  };
  const closeMenu = () => setMenu(null);
  const confirmRemove = (current: MenuState) => {
    setMeasuredMenuHeight(0);
    setMenu({ ...current, confirming: true });
  };

  const estimatedMenuHeight = menu?.confirming ? CONFIRM_ESTIMATED_HEIGHT : listMenuHeight;
  const menuHeight = measuredMenuHeight > 0 ? measuredMenuHeight : estimatedMenuHeight;
  const menuIndex = menu ? dayStops.findIndex((s) => s.contentId === menu.stop.contentId) : -1;
  // 누른 지점 아래에 띄우고, 화면 아래가 모자라면 위로 올린다(위아래는 안전 영역 기준).
  const menuTop = menu
    ? timelineMenuTop({
        anchorY: menu.anchorY,
        menuHeight,
        placement: menu.placement,
        ...menuBounds,
      })
    : 0;

  const legLabel = (distanceKm: number, durationMinutes: number | null) =>
    formatLegLabel({
      distanceKm,
      durationMinutes,
      basis: isRoad ? 'ROAD' : 'STRAIGHT',
      travelMode,
    });

  return (
    <>
      {dayStops.length === 0 ? (
        <EmptyDay>
          <EmptyDayText>이 날은 아직 비어 있어요</EmptyDayText>
        </EmptyDay>
      ) : (
        dayStops.map((stop, index) => {
          const content = contentById[stop.contentId];
          const category = content && CATEGORIES.find((c) => c.id === content.category);
          // 자정을 넘겨 시각을 비운 곳도 머무는 시간은 보여 준다.
          const stay = stop.stayMinutes
            ? formatMinutesDuration(stop.stayMinutes)
            : formatStayDuration(stop.startTime, stop.endTime);
          const meta = [category?.label, stay].filter(Boolean).join(' · ');
          const previous = index > 0 ? dayStops[index - 1] : null;
          const leg = previous
            ? legs.find(
                (l) => l.fromContentId === previous.contentId && l.toContentId === stop.contentId,
              )
            : null;
          const isActive = activeId === stop.contentId;
          const name = content?.name ?? '장소 정보를 불러오는 중';
          // 펼쳐 보여 줄 내용(고른 이유·주소)이 있을 때만 펼침 안내와 상태를 읽어 준다.
          const hasDetail = !!(stop.reason || content?.address);
          const tagText = `${stop.addedByAi ? ', AI 추천' : ''}${stop.addedForRest ? ', 휴식' : ''}`;
          const notes = stop.notes ?? [];
          const noteText = notes.length > 0 ? `. 안내: ${notes.join(' ')}` : '';
          return (
            <View key={stop.contentId}>
              {previous && (
                <TimelineRow railAbove railBelow minHeight={36}>
                  {leg && (
                    <LegContent>
                      <Ionicons
                        name={isCar ? 'car-outline' : 'navigate-outline'}
                        size={15}
                        color={COLORS.ink500}
                      />
                      <LegText numberOfLines={1}>
                        {legLabel(leg.distanceKm, leg.durationMinutes)}
                      </LegText>
                    </LegContent>
                  )}
                </TimelineRow>
              )}
              <TimelineRow
                time={stop.startTime}
                align="top"
                railAbove={index > 0}
                railBelow={index < dayStops.length - 1}
                marker={<TimelineNumber value={index + 1} tone="filled" />}
              >
                <StopLine>
                  <StopCard
                    $active={isActive}
                    onPress={() =>
                      setActiveId((prev) => (prev === stop.contentId ? null : stop.contentId))
                    }
                    onLongPress={(event) => openMenu(stop, event.nativeEvent.pageY)}
                    delayLongPress={450}
                    accessibilityRole="button"
                    accessibilityState={hasDetail ? { expanded: isActive } : undefined}
                    accessibilityLabel={`${index + 1}번 ${name}${tagText}${meta ? `, ${meta}` : ''}${noteText}${
                      hasDetail ? '. 누르면 고른 이유와 주소를 보여 줘요' : ''
                    }`}
                  >
                    <PlacePhoto
                      uri={content?.imageUrl}
                      category={content?.category}
                      width={50}
                      height={50}
                      radius={12}
                    />
                    <Info>
                      <Name numberOfLines={1}>{name}</Name>
                      <MetaRow>
                        {/* addedByAi와 addedForRest가 동시에 true인 경우는 서버 계약상 없다. */}
                        {stop.addedByAi && (
                          <Tag $soft={false}>
                            <TagLabel $soft={false}>AI 추천</TagLabel>
                          </Tag>
                        )}
                        {stop.addedForRest && (
                          <Tag $soft>
                            <TagLabel $soft>휴식</TagLabel>
                          </Tag>
                        )}
                        {meta !== '' && <Meta numberOfLines={1}>{meta}</Meta>}
                      </MetaRow>
                    </Info>
                  </StopCard>
                  <MoreButton
                    onPress={(event) => openMenu(stop, event.nativeEvent.pageY)}
                    activeOpacity={0.7}
                    hitSlop={4}
                    accessibilityRole="button"
                    accessibilityLabel={`${name} 순서 바꾸기·빼기`}
                  >
                    <Ionicons name="ellipsis-horizontal" size={18} color={COLORS.ink900} />
                  </MoreButton>
                </StopLine>
                {notes.length > 0 && (
                  // 메모는 장소 카드의 접근성 라벨에서 장소 이름과 함께 읽으므로 여기서는 숨긴다.
                  <StopNotes
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants"
                  >
                    {notes.map((note) => (
                      <StopNoteRow key={note}>
                        <Ionicons name="alert-circle-outline" size={14} color={COLORS.ink700} />
                        <StopNoteText>{note}</StopNoteText>
                      </StopNoteRow>
                    ))}
                  </StopNotes>
                )}
                {isActive && hasDetail ? (
                  <DetailPanel>
                    {stop.reason ? <ReasonText>{stop.reason}</ReasonText> : null}
                    {content?.address ? (
                      <AddressRow>
                        <Ionicons name="location-outline" size={12} color={COLORS.ink500} />
                        <AddressText numberOfLines={1}>{content.address}</AddressText>
                      </AddressRow>
                    ) : null}
                  </DetailPanel>
                ) : null}
              </TimelineRow>
            </View>
          );
        })
      )}

      <AddPlaceButton
        onPress={() => {
          // 고른 장소는 지금 보고 있는 일차에 넣는다 — 화면을 연 시점의 activeDay를 묶어둔다.
          const day = activeDay;
          setAddPlaceHandler((contentId) => onChangeStops((prev) => addStop(prev, contentId, day)));
          onOpenAddPlace({
            regionIds: addPlaceRegionIds,
            excludeIds: stops.map((s) => s.contentId),
          });
        }}
        activeOpacity={0.8}
        hitSlop={{ top: 7, bottom: 7 }}
        accessibilityRole="button"
      >
        <Ionicons name="add" size={14} color={COLORS.ink900} />
        <AddPlaceLabel>이 날에 장소 더하기</AddPlaceLabel>
      </AddPlaceButton>

      {/* statusBarTranslucent: 누른 지점(pageY)과 메뉴 좌표계를 맞추려고 상태바 뒤까지 덮는다(Android). */}
      <Modal
        visible={menu != null}
        transparent
        statusBarTranslucent
        animationType="fade"
        onRequestClose={closeMenu}
      >
        <MenuDim onPress={closeMenu} accessibilityRole="button" accessibilityLabel="메뉴 닫기" />
        {menu && (
          <MenuCard
            style={{ top: menuTop }}
            accessibilityRole="menu"
            onLayout={(e) => {
              const measured = Math.ceil(e.nativeEvent.layout.height);
              setMeasuredMenuHeight((prev) => nextMenuHeight(prev, measured));
            }}
          >
            {menu.confirming ? (
              <>
                <ConfirmTitle>
                  {`${withEulReul(contentById[menu.stop.contentId]?.name ?? '이 장소')} 일정에서 뺄까요?`}
                </ConfirmTitle>
                <ConfirmActions>
                  <ConfirmButton onPress={closeMenu} activeOpacity={0.6} accessibilityRole="button">
                    <MenuLabel>취소</MenuLabel>
                  </ConfirmButton>
                  <ConfirmButton
                    onPress={() => {
                      const target = menu.stop.contentId;
                      onChangeStops((prev) => removeStop(prev, target));
                      if (activeId === target) setActiveId(null);
                      closeMenu();
                    }}
                    activeOpacity={0.6}
                    accessibilityRole="button"
                    style={{ borderLeftWidth: 1, borderLeftColor: TIMELINE_COLORS.lineSoft }}
                  >
                    <MenuLabel $danger>빼기</MenuLabel>
                  </ConfirmButton>
                </ConfirmActions>
              </>
            ) : (
              <>
                <MenuRow
                  first
                  label="위로 옮기기"
                  icon="arrow-up"
                  disabled={menuIndex <= 0}
                  onPress={() => {
                    const target = menu.stop.contentId;
                    onChangeStops((prev) => moveStop(prev, target, 'up'));
                    closeMenu();
                  }}
                />
                <MenuRow
                  label="아래로 옮기기"
                  icon="arrow-down"
                  disabled={menuIndex < 0 || menuIndex >= dayStops.length - 1}
                  onPress={() => {
                    const target = menu.stop.contentId;
                    onChangeStops((prev) => moveStop(prev, target, 'down'));
                    closeMenu();
                  }}
                />
                {onPressDetail && (
                  <MenuRow
                    label="자세히 보기"
                    icon="chevron-forward"
                    onPress={() => {
                      const target = menu.stop.contentId;
                      closeMenu();
                      onPressDetail(target);
                    }}
                  />
                )}
                <MenuRow
                  danger
                  label="일정에서 빼기"
                  icon="trash-outline"
                  onPress={() => confirmRemove(menu)}
                />
              </>
            )}
          </MenuCard>
        )}
      </Modal>
    </>
  );
}
