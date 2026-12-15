import { Ionicons } from '@expo/vector-icons';
import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { TIMELINE_COLORS } from '../../constants/timelineTheme';
import { FONT } from '../../constants/typography';
import type { TravelMode } from '../../types/itinerary';
import type { TripDate } from '../../types/trip';
import { addDays } from '../../utils/tripDate';
import { formatKoreanDay } from '../../utils/tripLabels';

export const DAY_START_MIN_MINUTES = 5 * 60;
export const DAY_START_MAX_MINUTES = 18 * 60;
export const DAY_START_STEP_MINUTES = 30;
export const DAY_START_DEFAULT = '09:00';

export const TRAVEL_MODE_OPTIONS: { id: TravelMode; label: string }[] = [
  { id: 'CAR', label: '자동차' },
  { id: 'TRANSIT', label: '대중교통' },
];

interface BasketStartCardProps {
  tripDate: TripDate | null;
  // 일차별 출발 시각("HH:mm"). 값이 없는 일차는 서버 기본값(09:00)을 보여 준다.
  dayStartTimes: Record<number, string>;
  travelModes: TravelMode[];
  onAdjustDayStart: (day: number, delta: number) => void;
  onOpenDayStartPicker: (day: number) => void;
  onToggleTravelMode: (mode: TravelMode) => void;
}

const HIT_SLOP = { top: 6, bottom: 6, left: 6, right: 6 };
// 시안 칩 높이(30px)는 그대로 두고 누르는 영역만 위아래로 넓힌다.
const CHIP_HIT_SLOP = { top: 7, bottom: 7 };

// 시안 .start-card: 시간표 첫 줄에서 출발 시각과 이동 수단을 바로 바꾼다.
const Card = styled(View)`
  margin: 2px 0 4px;
  padding: 12px;
  border-radius: 16px;
  background-color: ${COLORS.bgSoft};
`;

const HeadRow = styled(View)`
  flex-direction: row;
  align-items: baseline;
  gap: 4px;
`;

const Head = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 14px;
  color: ${COLORS.ink900};
`;

const HeadSub = styled(Text)`
  flex-shrink: 1;
  font-family: ${FONT.regular};
  font-size: 12px;
  color: ${COLORS.ink500};
`;

// 시안은 402px 기준 한 줄이다. 좁은 기기(360dp)나 큰 글씨에서는 이동 수단 칩이 다음 줄로 내려간다.
const ControlRow = styled(View)`
  margin-top: 10px;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
`;

// 2일차부터는 출발 시각만 정한다. 한 줄씩 아래에 붙인다.
const ExtraDayRow = styled(View)`
  margin-top: 12px;
  padding-top: 12px;
  border-top-width: 1px;
  border-top-color: ${COLORS.line};
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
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

const StepValueButton = styled(TouchableOpacity)`
  min-width: 52px;
  align-items: center;
`;

const StepValue = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 14px;
  color: ${COLORS.ink900};
`;

const ChipRow = styled(View)`
  flex-direction: row;
  gap: 6px;
`;

const Chip = styled(TouchableOpacity)<{ $active: boolean }>`
  height: 30px;
  padding-horizontal: 10px;
  border-radius: 15px;
  justify-content: center;
  border-width: 1px;
  border-color: ${({ $active }) => ($active ? COLORS.coral500 : TIMELINE_COLORS.chipBorder)};
  background-color: ${({ $active }) => ($active ? COLORS.coral500 : COLORS.white)};
`;

const ChipLabel = styled(Text)<{ $active: boolean }>`
  font-family: ${FONT.medium};
  font-size: 12px;
  color: ${({ $active }) => ($active ? COLORS.white : TIMELINE_COLORS.chipText)};
`;

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

function DayStartStepper({
  day,
  value,
  onAdjust,
  onOpenPicker,
}: {
  day: number;
  value: string;
  onAdjust: (delta: number) => void;
  onOpenPicker: () => void;
}) {
  const minutes = timeToMinutes(value);
  const atMin = minutes <= DAY_START_MIN_MINUTES;
  const atMax = minutes >= DAY_START_MAX_MINUTES;
  return (
    <Stepper accessibilityLabel={`${day}일차 출발 시각`}>
      <StepButton
        $disabled={atMin}
        disabled={atMin}
        onPress={() => onAdjust(-DAY_START_STEP_MINUTES)}
        hitSlop={HIT_SLOP}
        accessibilityRole="button"
        accessibilityLabel={`${day}일차 출발 시각 ${DAY_START_STEP_MINUTES}분 앞당기기`}
      >
        <Ionicons name="remove" size={14} color={COLORS.ink900} />
      </StepButton>
      <StepValueButton
        onPress={onOpenPicker}
        activeOpacity={0.7}
        hitSlop={{ top: 6, bottom: 6 }}
        accessibilityRole="button"
        accessibilityLabel={`${day}일차 출발 시각 ${value}, 목록에서 고르기`}
      >
        <StepValue style={{ fontVariant: ['tabular-nums'] }}>{value}</StepValue>
      </StepValueButton>
      <StepButton
        $disabled={atMax}
        disabled={atMax}
        onPress={() => onAdjust(DAY_START_STEP_MINUTES)}
        hitSlop={HIT_SLOP}
        accessibilityRole="button"
        accessibilityLabel={`${day}일차 출발 시각 ${DAY_START_STEP_MINUTES}분 늦추기`}
      >
        <Ionicons name="add" size={14} color={COLORS.ink900} />
      </StepButton>
    </Stepper>
  );
}

export function BasketStartCard({
  tripDate,
  dayStartTimes,
  travelModes,
  onAdjustDayStart,
  onOpenDayStartPicker,
  onToggleTravelMode,
}: BasketStartCardProps) {
  const totalDays = tripDate ? tripDate.nights + 1 : 1;
  const dayDate = (day: number) =>
    tripDate ? formatKoreanDay(addDays(tripDate.startDate, day - 1)) : null;

  return (
    <Card>
      <HeadRow>
        <Head>첫째 날 출발</Head>
        <HeadSub numberOfLines={1}>{dayDate(1) ?? '날짜를 고르면 보여요'}</HeadSub>
      </HeadRow>
      <ControlRow>
        <DayStartStepper
          day={1}
          value={dayStartTimes[1] ?? DAY_START_DEFAULT}
          onAdjust={(delta) => onAdjustDayStart(1, delta)}
          onOpenPicker={() => onOpenDayStartPicker(1)}
        />
        <ChipRow>
          {TRAVEL_MODE_OPTIONS.map((option) => {
            const active = travelModes.includes(option.id);
            return (
              <Chip
                key={option.id}
                $active={active}
                onPress={() => onToggleTravelMode(option.id)}
                activeOpacity={0.8}
                hitSlop={CHIP_HIT_SLOP}
                accessibilityRole="button"
                // 묶음(ChipRow)은 접근성 요소가 아니라 거기 단 라벨은 읽히지 않는다 — 맥락은 버튼마다 넣는다.
                accessibilityLabel={`이동 수단, ${option.label}`}
                accessibilityHint="여러 개 골라도 돼요"
                accessibilityState={{ selected: active }}
              >
                <ChipLabel $active={active}>{option.label}</ChipLabel>
              </Chip>
            );
          })}
        </ChipRow>
      </ControlRow>
      {Array.from({ length: totalDays - 1 }, (_, i) => i + 2).map((day) => (
        <ExtraDayRow key={day}>
          <HeadRow style={{ flexShrink: 1 }}>
            <Head>{day}일차 출발</Head>
            {dayDate(day) && <HeadSub numberOfLines={1}>{dayDate(day)}</HeadSub>}
          </HeadRow>
          <DayStartStepper
            day={day}
            value={dayStartTimes[day] ?? DAY_START_DEFAULT}
            onAdjust={(delta) => onAdjustDayStart(day, delta)}
            onOpenPicker={() => onOpenDayStartPicker(day)}
          />
        </ExtraDayRow>
      ))}
    </Card>
  );
}
