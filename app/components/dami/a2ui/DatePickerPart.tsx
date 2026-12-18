import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../../constants/colors';
import { FONT } from '../../../constants/typography';
import type { DamiSurfaceValues } from '../../../types/damiSurface';
import {
  calendarWeeks,
  type DayMark,
  dayAccessibilityLabel,
  dayMark,
  formatMonthTitle,
  monthStart,
  shiftMonth,
} from './calendarMonth';
import { PartCaption, PartCard, PartHint } from './partStyles';
import { formatDamiTripRange, nextDateSelection } from './surfaceRules';

interface DatePickerPartProps {
  values: DamiSurfaceValues;
  today: string;
  disabled: boolean;
  // 지난 답이라 바깥이 이미 흐리면 달 넘김 버튼의 막힘 흐림을 끈다
  dimmedByParent?: boolean;
  onApply: (startDate: string, nights: number) => void;
}

const WEEKDAY_HEADS = ['일', '월', '화', '수', '목', '금', '토'];
const DAY_SIZE = 34;

const RangeTitle = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 17px;
  line-height: 24px;
  color: ${COLORS.ink900};
`;

const MonthRow = styled(View)`
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
`;

const MonthTitle = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 14px;
  line-height: 20px;
  color: ${COLORS.ink900};
`;

const MonthButton = styled(TouchableOpacity)<{ $dimmed: boolean }>`
  width: 32px;
  height: 32px;
  align-items: center;
  justify-content: center;
  opacity: ${({ $dimmed }) => ($dimmed ? 0.3 : 1)};
`;

const Week = styled(View)`
  flex-direction: row;
`;

// 범위 가운데 날은 칸 전체에 옅은 띠를, 시작·끝 날은 띠의 반쪽만 깔아 이어 보이게 한다.
const DayCell = styled(View)`
  flex: 1;
  height: ${DAY_SIZE + 4}px;
  align-items: center;
  justify-content: center;
`;

const RangeBand = styled(View)<{ $mark: DayMark }>`
  position: absolute;
  top: 2px;
  bottom: 2px;
  left: ${({ $mark }) => ($mark === 'start' ? '50%' : '0')};
  right: ${({ $mark }) => ($mark === 'end' ? '50%' : '0')};
  background-color: ${COLORS.coral50};
`;

const DayButton = styled(TouchableOpacity)<{ $filled: boolean }>`
  width: ${DAY_SIZE}px;
  height: ${DAY_SIZE}px;
  border-radius: ${DAY_SIZE / 2}px;
  align-items: center;
  justify-content: center;
  background-color: ${({ $filled }) => ($filled ? COLORS.coral500 : 'transparent')};
`;

const DayLabel = styled(Text)<{ $filled: boolean; $muted: boolean }>`
  font-family: ${({ $filled }) => ($filled ? FONT.semibold : FONT.regular)};
  font-size: 13px;
  color: ${({ $filled, $muted }) =>
    $filled ? COLORS.white : $muted ? COLORS.lineStrong : COLORS.ink900};
`;

const WeekdayHead = styled(Text)`
  flex: 1;
  text-align: center;
  font-family: ${FONT.regular};
  font-size: 11px;
  line-height: 16px;
  color: ${COLORS.ink500};
`;

// 첫 탭은 시작일만 임시로 잡고, 두 번째 탭에서 범위를 한 번 적용한다(nextDateSelection).
export function DatePickerPart({
  values,
  today,
  disabled,
  dimmedByParent = false,
  onApply,
}: DatePickerPartProps) {
  const { tripDate } = values;
  const [month, setMonth] = useState(() => monthStart(tripDate?.startDate ?? today));
  const [pendingStart, setPendingStart] = useState<string | null>(null);

  // 막히거나(대기·지난 답), 여행 날짜가 바뀌거나(적용·되돌리기·바구니 탭 수정), 날이 넘어가면
  // 임시 시작일을 버린다. values는 렌더마다 새로 만들어질 수 있어 객체가 아니라 값으로 비교한다.
  // 여행 날짜가 바뀌면 시작일의 달을 보여 줘서, 바뀐 날짜가 화면 밖 달에 숨지 않게 한다.
  const startDate = tripDate?.startDate ?? null;
  const nights = tripDate?.nights ?? null;
  const [seen, setSeen] = useState({ disabled, startDate, nights, today });
  if (
    seen.disabled !== disabled ||
    seen.startDate !== startDate ||
    seen.nights !== nights ||
    seen.today !== today
  ) {
    const dateChanged = seen.startDate !== startDate || seen.nights !== nights;
    setSeen({ disabled, startDate, nights, today });
    setPendingStart(null);
    if (dateChanged && startDate !== null) setMonth(monthStart(startDate));
  }

  const handleTapDay = (date: string) => {
    if (disabled) return;
    const next = nextDateSelection(pendingStart, date, today);
    setPendingStart(next.pendingStart);
    if (next.apply) onApply(next.apply.startDate, next.apply.nights);
  };

  const todayMonth = monthStart(today);
  const canGoBack = month > todayMonth;
  // 막힌 부품에서는 달 넘김도 막는다(날짜 칸과 같은 기준).
  const prevDisabled = disabled || !canGoBack;
  // 막힘 흐림은 바깥이 흐리지 않을 때만 준다. 오늘 달 이전은 지난 답에서도 그대로 흐리게 둔다.
  const ownDim = disabled && !dimmedByParent;

  return (
    <PartCard>
      <View>
        <PartCaption>여행 날짜</PartCaption>
        {tripDate ? (
          <RangeTitle>{formatDamiTripRange(tripDate.startDate, tripDate.nights)}</RangeTitle>
        ) : null}
      </View>
      <View>
        <MonthRow>
          <MonthButton
            disabled={prevDisabled}
            $dimmed={ownDim || !canGoBack}
            onPress={() => setMonth(shiftMonth(month, -1))}
            accessibilityRole="button"
            accessibilityLabel="이전 달"
            accessibilityState={{ disabled: prevDisabled }}
          >
            <Ionicons name="chevron-back" size={18} color={COLORS.ink700} />
          </MonthButton>
          <MonthTitle>{formatMonthTitle(month)}</MonthTitle>
          <MonthButton
            disabled={disabled}
            $dimmed={ownDim}
            onPress={() => setMonth(shiftMonth(month, 1))}
            accessibilityRole="button"
            accessibilityLabel="다음 달"
            accessibilityState={{ disabled }}
          >
            <Ionicons name="chevron-forward" size={18} color={COLORS.ink700} />
          </MonthButton>
        </MonthRow>
        <Week>
          {WEEKDAY_HEADS.map((head) => (
            <WeekdayHead key={head}>{head}</WeekdayHead>
          ))}
        </Week>
        {calendarWeeks(month).map((week) => (
          <Week key={week[0].date}>
            {week.map(({ date, inMonth }) => {
              if (!inMonth) return <DayCell key={date} />;
              const mark = dayMark(date, { pendingStart, tripDate });
              const filled = mark === 'single' || mark === 'start' || mark === 'end';
              const past = date < today;
              const blocked = disabled || past;
              return (
                <DayCell key={date}>
                  {mark === 'start' || mark === 'end' || mark === 'middle' ? (
                    <RangeBand $mark={mark} />
                  ) : null}
                  <DayButton
                    $filled={filled}
                    disabled={blocked}
                    onPress={() => handleTapDay(date)}
                    accessibilityRole="button"
                    accessibilityLabel={dayAccessibilityLabel(date)}
                    accessibilityState={{ selected: mark !== null, disabled: blocked }}
                  >
                    <DayLabel $filled={filled} $muted={past}>
                      {Number(date.slice(8))}
                    </DayLabel>
                  </DayButton>
                </DayCell>
              );
            })}
          </Week>
        ))}
      </View>
      <PartHint>{pendingStart ? '끝나는 날을 눌러 주세요' : '시작일을 눌러 주세요'}</PartHint>
    </PartCard>
  );
}
