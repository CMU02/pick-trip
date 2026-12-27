import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Image, Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { TIMELINE_COLORS } from '../../constants/timelineTheme';
import { FONT } from '../../constants/typography';
import type { Content } from '../../types/content';
import type { IoniconName } from '../../types/icon';
import { PRIORITY_LABELS, PRIORITY_ORDER, type Priority } from '../../types/priority';
import { STAY_MAX_MINUTES, STAY_MIN_MINUTES, STAY_STEP_MINUTES } from '../../utils/stayDuration';
import { formatMinutesDuration } from '../../utils/tripDate';
import { TimelineNumber, TimelineRow } from './TimelineRow';

interface BasketStopRowProps {
  index: number;
  content: Content;
  // 요약·상세 조회 모두 못 받은 장소. 이름과 빼기(✕)만 보여 주고 펼치지 않는다.
  missing: boolean;
  missingNote: string;
  time: string | null;
  priority: Priority;
  // 화면에 보여 줄 머무는 시간(직접 정한 값이 없으면 콘텐츠 기본값).
  stayMinutes: number;
  isStayCustom: boolean;
  isStart: boolean;
  isFavorite: boolean;
  canReplace: boolean;
  isReplacing: boolean;
  replaceDisabled: boolean;
  expanded: boolean;
  onToggleExpand: () => void;
  onRemove: () => void;
  onChangePriority: (priority: Priority) => void;
  onAdjustStay: (delta: number) => void;
  onPressDetail: () => void;
  onToggleFavorite: () => void;
  onReplace: () => void;
  onToggleStart: () => void;
}

const HIT_SLOP = { top: 6, bottom: 6, left: 6, right: 6 };
// 시안 높이(우선순위 26px, 동작 칩 30px)는 그대로 두고 누르는 영역만 위아래로 넓힌다.
const SEGMENT_HIT_SLOP = { top: 9, bottom: 9 };
const CHIP_HIT_SLOP = { top: 7, bottom: 7 };

// 시안 .tl-body: 펼치면 옅은 바탕과 진한 테두리. 테두리 두께를 늘 잡아 둬서 펼칠 때 줄이 흔들리지 않게 한다.
const StopCard = styled(View)<{ $open: boolean }>`
  flex-direction: row;
  align-items: center;
  gap: 8px;
  min-height: 62px;
  padding: 5px 7px 5px 5px;
  border-radius: 16px;
  border-width: 1.5px;
  border-color: ${({ $open }) => ($open ? COLORS.ink900 : 'transparent')};
  background-color: ${({ $open }) => ($open ? TIMELINE_COLORS.surfaceSoft : 'transparent')};
`;

const MainButton = styled(TouchableOpacity)`
  flex: 1;
  min-width: 0;
  flex-direction: row;
  align-items: center;
  gap: 12px;
`;

const Thumb = styled(Image)`
  width: 50px;
  height: 50px;
  border-radius: 12px;
  background-color: ${COLORS.bgSoft};
`;

const ThumbPlaceholder = styled(View)`
  width: 50px;
  height: 50px;
  border-radius: 12px;
  background-color: ${COLORS.bgSoft};
  align-items: center;
  justify-content: center;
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

// '출발'과 '꼭 가기'가 나란히 붙어도 구분되게, 채우는 것은 '꼭 가기'뿐이다.
const Tag = styled(View)<{ $tone: 'brand' | 'start' | 'soft' }>`
  height: 20px;
  padding-horizontal: 7px;
  border-radius: 10px;
  justify-content: center;
  background-color: ${({ $tone }) =>
    $tone === 'brand' ? COLORS.coral600 : $tone === 'start' ? COLORS.coral50 : COLORS.lineCard};
`;

const TagLabel = styled(Text)<{ $tone: 'brand' | 'start' | 'soft' }>`
  font-family: ${FONT.semibold};
  font-size: 11px;
  line-height: 14px;
  color: ${({ $tone }) =>
    $tone === 'brand' ? COLORS.white : $tone === 'start' ? COLORS.coral600 : COLORS.ink700};
`;

const IconButton = styled(TouchableOpacity)`
  width: 34px;
  height: 34px;
  border-radius: 17px;
  border-width: 1px;
  border-color: ${COLORS.lineStrong};
  background-color: ${COLORS.white};
  align-items: center;
  justify-content: center;
`;

// 시안 .item-ctrl: 펼친 장소 아래 조절 판. 시안에 자리가 없는 찜·바꾸기·시작 장소·상세도 여기 둔다.
const ControlPanel = styled(View)`
  margin: 10px 0 6px;
  padding: 8px;
  border-radius: 14px;
  background-color: ${COLORS.bgSoft};
  gap: 10px;
`;

const Segment = styled(View)`
  flex-direction: row;
  padding: 2px;
  border-radius: 15px;
  border-width: 1px;
  border-color: ${COLORS.line};
  background-color: ${COLORS.white};
`;

const SegmentButton = styled(TouchableOpacity)<{ $active: boolean }>`
  flex: 1;
  height: 26px;
  border-radius: 13px;
  align-items: center;
  justify-content: center;
  background-color: ${({ $active }) => ($active ? COLORS.coral500 : 'transparent')};
`;

const SegmentLabel = styled(Text)<{ $active: boolean }>`
  font-family: ${({ $active }) => ($active ? FONT.semibold : FONT.medium)};
  font-size: 12px;
  color: ${({ $active }) => ($active ? COLORS.white : TIMELINE_COLORS.chipText)};
`;

const StayRow = styled(View)`
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  padding-left: 4px;
`;

const StayLabel = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 12px;
  color: ${COLORS.ink700};
`;

const StayHint = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 11px;
  color: ${COLORS.ink500};
`;

const Stepper = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 2px;
`;

const StepButton = styled(TouchableOpacity)<{ $disabled: boolean }>`
  width: 30px;
  height: 30px;
  border-radius: 15px;
  border-width: 1px;
  border-color: ${COLORS.lineStrong};
  background-color: ${COLORS.white};
  align-items: center;
  justify-content: center;
  opacity: ${({ $disabled }) => ($disabled ? 0.35 : 1)};
`;

const StepValue = styled(Text)`
  min-width: 64px;
  text-align: center;
  font-family: ${FONT.semibold};
  font-size: 12px;
  color: ${COLORS.ink900};
`;

const ActionRow = styled(View)`
  flex-direction: row;
  flex-wrap: wrap;
  gap: 6px;
`;

const ActionChip = styled(TouchableOpacity)<{ $active?: boolean }>`
  flex-direction: row;
  align-items: center;
  gap: 4px;
  height: 30px;
  padding-horizontal: 10px;
  border-radius: 15px;
  border-width: 1px;
  border-color: ${({ $active }) => ($active ? COLORS.coral600 : TIMELINE_COLORS.chipBorder)};
  background-color: ${({ $active }) => ($active ? COLORS.coral600 : COLORS.white)};
`;

const ActionLabel = styled(Text)<{ $active?: boolean }>`
  font-family: ${FONT.medium};
  font-size: 12px;
  color: ${({ $active }) => ($active ? COLORS.white : TIMELINE_COLORS.chipText)};
`;

function ActionButton({
  icon,
  label,
  active,
  onPress,
  disabled,
  loading,
  accessibilityLabel,
}: {
  icon: IoniconName;
  label: string;
  active?: boolean;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
}) {
  return (
    <ActionChip
      $active={active}
      onPress={onPress}
      disabled={disabled}
      activeOpacity={0.8}
      hitSlop={CHIP_HIT_SLOP}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled, selected: !!active }}
      style={disabled && !loading ? { opacity: 0.5 } : undefined}
    >
      {loading ? (
        <ActivityIndicator size="small" color={COLORS.coral500} />
      ) : (
        <Ionicons name={icon} size={13} color={active ? COLORS.white : TIMELINE_COLORS.chipText} />
      )}
      <ActionLabel $active={active}>{label}</ActionLabel>
    </ActionChip>
  );
}

export function BasketStopRow({
  index,
  content,
  missing,
  missingNote,
  time,
  priority,
  stayMinutes,
  isStayCustom,
  isStart,
  isFavorite,
  canReplace,
  isReplacing,
  replaceDisabled,
  expanded,
  onToggleExpand,
  onRemove,
  onChangePriority,
  onAdjustStay,
  onPressDetail,
  onToggleFavorite,
  onReplace,
  onToggleStart,
}: BasketStopRowProps) {
  const open = expanded && !missing;
  const stayLabel = formatMinutesDuration(stayMinutes);
  const numberTone = priority === 'must' ? 'brand' : 'outline';

  return (
    <TimelineRow
      time={missing ? null : time}
      align="top"
      railAbove
      railBelow
      marker={<TimelineNumber value={index + 1} tone={numberTone} />}
    >
      <StopCard $open={open}>
        <MainButton
          onPress={onToggleExpand}
          disabled={missing}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityState={{ expanded: open, disabled: missing }}
          accessibilityLabel={
            missing
              ? `${index + 1}번 ${content.name}, ${missingNote}`
              : `${index + 1}번 ${content.name}${isStart ? ', 출발 장소' : ''}${
                  priority !== 'good' ? `, ${PRIORITY_LABELS[priority]}` : ''
                }, ${stayLabel} 머물기. 우선순위와 머무는 시간 바꾸기`
          }
        >
          {content.imageUrl && !missing ? (
            <Thumb source={{ uri: content.imageUrl }} resizeMode="cover" />
          ) : (
            <ThumbPlaceholder>
              <Ionicons name="image-outline" size={18} color={COLORS.ink500} />
            </ThumbPlaceholder>
          )}
          <Info>
            <Name numberOfLines={1}>{content.name}</Name>
            <MetaRow>
              {missing ? (
                <Meta numberOfLines={1}>{missingNote}</Meta>
              ) : (
                <>
                  {isStart && (
                    <Tag $tone="start">
                      <TagLabel $tone="start">출발</TagLabel>
                    </Tag>
                  )}
                  {priority !== 'good' && (
                    <Tag $tone={priority === 'must' ? 'brand' : 'soft'}>
                      <TagLabel $tone={priority === 'must' ? 'brand' : 'soft'}>
                        {PRIORITY_LABELS[priority]}
                      </TagLabel>
                    </Tag>
                  )}
                  <Meta numberOfLines={1}>{stayLabel} 머물기</Meta>
                </>
              )}
            </MetaRow>
          </Info>
        </MainButton>
        <IconButton
          onPress={onRemove}
          disabled={isReplacing}
          activeOpacity={0.7}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={`${content.name} 바구니에서 빼기`}
        >
          <Ionicons name="close" size={16} color={COLORS.ink900} />
        </IconButton>
      </StopCard>

      {open && (
        <ControlPanel>
          <Segment>
            {PRIORITY_ORDER.map((option) => {
              const active = priority === option;
              return (
                <SegmentButton
                  key={option}
                  $active={active}
                  onPress={() => onChangePriority(option)}
                  activeOpacity={0.8}
                  hitSlop={SEGMENT_HIT_SLOP}
                  accessibilityRole="button"
                  // 묶음(Segment)은 접근성 요소가 아니라 거기 단 라벨은 읽히지 않는다 — 맥락은 버튼마다 넣는다.
                  accessibilityLabel={`${content.name} 우선순위, ${PRIORITY_LABELS[option]}`}
                  accessibilityState={{ selected: active }}
                >
                  <SegmentLabel $active={active} numberOfLines={1}>
                    {PRIORITY_LABELS[option]}
                  </SegmentLabel>
                </SegmentButton>
              );
            })}
          </Segment>

          <StayRow>
            <View>
              <StayLabel>머무는 시간</StayLabel>
              {!isStayCustom && <StayHint>장소 기본값이에요</StayHint>}
            </View>
            <Stepper accessibilityLabel={`${content.name} 머무는 시간`}>
              <StepButton
                $disabled={stayMinutes <= STAY_MIN_MINUTES}
                disabled={stayMinutes <= STAY_MIN_MINUTES}
                onPress={() => onAdjustStay(-STAY_STEP_MINUTES)}
                hitSlop={HIT_SLOP}
                accessibilityRole="button"
                accessibilityLabel={`${content.name} 머무는 시간 ${STAY_STEP_MINUTES}분 줄이기`}
              >
                <Ionicons name="remove" size={14} color={COLORS.ink900} />
              </StepButton>
              <StepValue>{stayLabel}</StepValue>
              <StepButton
                $disabled={stayMinutes >= STAY_MAX_MINUTES}
                disabled={stayMinutes >= STAY_MAX_MINUTES}
                onPress={() => onAdjustStay(STAY_STEP_MINUTES)}
                hitSlop={HIT_SLOP}
                accessibilityRole="button"
                accessibilityLabel={`${content.name} 머무는 시간 ${STAY_STEP_MINUTES}분 늘리기`}
              >
                <Ionicons name="add" size={14} color={COLORS.ink900} />
              </StepButton>
            </Stepper>
          </StayRow>

          <ActionRow>
            <ActionButton icon="document-text-outline" label="자세히" onPress={onPressDetail} />
            <ActionButton
              icon={isFavorite ? 'heart' : 'heart-outline'}
              // 이름은 고정하고 찜 여부는 selected로만 알린다. 찜한 뒤에도 맞는 말이라 "찜"으로 쓴다.
              label="찜"
              active={isFavorite}
              onPress={onToggleFavorite}
            />
            {canReplace && (
              <ActionButton
                icon="refresh-outline"
                label="비슷한 곳으로 바꾸기"
                onPress={onReplace}
                disabled={replaceDisabled}
                loading={isReplacing}
              />
            )}
            <ActionButton
              icon="flag-outline"
              label={isStart ? '출발 장소 해제' : '여기서 출발'}
              active={isStart}
              onPress={onToggleStart}
              accessibilityLabel={isStart ? '출발 장소 고정 해제' : '이 장소에서 일정 시작하기'}
            />
          </ActionRow>
        </ControlPanel>
      )}
    </TimelineRow>
  );
}
