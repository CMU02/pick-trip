import { ScrollView, Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { TIMELINE_COLORS } from '../../constants/timelineTheme';
import { FONT } from '../../constants/typography';
import type { ItineraryStop } from '../../types/itinerary';
import { formatSegmentDay } from '../../utils/tripLabels';

interface ItineraryDayTabsProps {
  totalDays: number;
  activeDay: number;
  stops: ItineraryStop[];
  onSelectDay: (day: number) => void;
  // 화면마다 헤더 안 여백이 조금 달라서(결과 16px, 저장한 일정 14px) 위 간격만 받는다.
  marginTop: number;
  // underline: 밑줄 탭(저장한 일정). segment: 일정 결과 시안의 둥근 세그먼트. 기본값은 underline.
  variant?: 'underline' | 'segment';
  // segment에서 일차 옆 작은 글씨로 날짜를 보여 준다. 없으면 그날 장소 수를 보여 준다.
  travelDate?: string | null;
}

// 일차 전환 탭. 리스트·동선 섹션이 이 하나의 선택을 같이 쓴다(따로 지도 위에 일차 칩을
// 또 두지 않는다). 안이 하나뿐인 여행(당일치기 등)엔 고를 대상이 없으므로 숨긴다.
const DayTabsRow = styled(View)<{ $marginTop: number }>`
  flex-direction: row;
  margin-top: ${({ $marginTop }) => $marginTop}px;
`;

const DayTabButton = styled(TouchableOpacity)`
  flex: 1;
  align-items: center;
  gap: 10px;
  padding-bottom: 10px;
`;

const DayTabTextRow = styled(View)`
  flex-direction: row;
  align-items: baseline;
  gap: 6px;
`;

const DayTabLabel = styled(Text)<{ $active: boolean }>`
  font-size: 14px;
  font-family: ${({ $active }) => ($active ? FONT.bold : FONT.medium)};
  color: ${({ $active }) => ($active ? COLORS.coral700 : COLORS.gray500)};
`;

const DayTabCount = styled(Text)<{ $active: boolean }>`
  font-size: 10.5px;
  font-family: ${FONT.regular};
  color: ${({ $active }) => ($active ? COLORS.coral600 : COLORS.gray400)};
`;

const DayTabUnderline = styled(View)<{ $active: boolean }>`
  width: 100%;
  height: 3px;
  border-radius: 2px;
  background-color: ${({ $active }) => ($active ? COLORS.coral500 : 'transparent')};
`;

// 시안 .seg: 회색 트랙 안에서 고른 일차만 브랜드색 알약으로 채운다.
const SegmentTrack = styled(View)<{ $marginTop: number }>`
  flex-direction: row;
  gap: 4px;
  padding: 4px;
  border-radius: 24px;
  background-color: ${COLORS.bgSoft};
  margin-top: ${({ $marginTop }) => $marginTop}px;
`;

// 시안은 1박 2일 기준 두 칸을 나눠 채운다. 일차가 많으면(최대 31일) 칸을 나누면 글자가 깨지므로
// SEGMENT_FILL_MAX_DAYS를 넘으면 칸을 내용 폭으로 두고 가로로 스크롤한다.
const SEGMENT_FILL_MAX_DAYS = 3;

const SegmentButton = styled(TouchableOpacity)<{ $active: boolean; $fill: boolean }>`
  ${({ $fill }) => ($fill ? 'flex: 1;' : 'padding-horizontal: 16px;')}
  height: 40px;
  border-radius: 20px;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  gap: 6px;
  background-color: ${({ $active }) => ($active ? COLORS.coral500 : 'transparent')};
`;

const SegmentLabel = styled(Text)<{ $active: boolean }>`
  font-family: ${FONT.semibold};
  font-size: 13px;
  color: ${({ $active }) => ($active ? COLORS.white : COLORS.ink700)};
`;

const SegmentSub = styled(Text)<{ $active: boolean }>`
  font-family: ${FONT.regular};
  font-size: 12px;
  color: ${({ $active }) => ($active ? TIMELINE_COLORS.segmentSubActive : COLORS.ink500)};
`;

export function ItineraryDayTabs({
  totalDays,
  activeDay,
  stops,
  onSelectDay,
  marginTop,
  variant = 'underline',
  travelDate = null,
}: ItineraryDayTabsProps) {
  if (totalDays <= 1) return null;
  const dayList = Array.from({ length: totalDays }, (_, i) => i + 1);
  const countOf = (day: number) => stops.filter((stop) => stop.day === day).length;

  if (variant === 'segment') {
    const fill = totalDays <= SEGMENT_FILL_MAX_DAYS;
    const buttons = dayList.map((day) => {
      const active = day === activeDay;
      return (
        <SegmentButton
          key={day}
          $active={active}
          $fill={fill}
          onPress={() => onSelectDay(day)}
          activeOpacity={0.8}
          accessibilityRole="tab"
          accessibilityState={{ selected: active }}
        >
          <SegmentLabel $active={active} numberOfLines={1}>
            {day}일차
          </SegmentLabel>
          <SegmentSub $active={active} numberOfLines={1} style={{ flexShrink: 1 }}>
            {travelDate ? formatSegmentDay(travelDate, day) : `${countOf(day)}곳`}
          </SegmentSub>
        </SegmentButton>
      );
    });
    return (
      <SegmentTrack $marginTop={marginTop} accessibilityRole="tablist">
        {fill ? (
          buttons
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 4 }}
          >
            {buttons}
          </ScrollView>
        )}
      </SegmentTrack>
    );
  }
  return (
    <DayTabsRow $marginTop={marginTop}>
      {dayList.map((day) => {
        const active = day === activeDay;
        return (
          <DayTabButton key={day} onPress={() => onSelectDay(day)} activeOpacity={0.7}>
            <DayTabTextRow>
              <DayTabLabel $active={active}>{day}일차</DayTabLabel>
              <DayTabCount $active={active}>{countOf(day)}곳</DayTabCount>
            </DayTabTextRow>
            <DayTabUnderline $active={active} />
          </DayTabButton>
        );
      })}
    </DayTabsRow>
  );
}
