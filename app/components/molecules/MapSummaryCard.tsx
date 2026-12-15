import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { CATEGORIES } from '../../constants/categories';
import { COLORS } from '../../constants/colors';
import { HOME_THEME } from '../../constants/homeTheme';
import { FONT } from '../../constants/typography';
import type { PlaceSummary } from '../../utils/mapHome';

interface MapSummaryCardProps {
  summary: PlaceSummary;
  // 지도가 화면 범위를 알려 줬는가. 아니면(지도 키 없음·지도 준비 전) 불러온 장소 전체를 센 값이다.
  hasBounds: boolean;
  regionName: string;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

// 지도 홈의 담이 요약 말풍선(시안 answer-card + ai-bubble). 앱이 실제로 지도에 올린 장소만 센다.
const Card = styled(View)`
  align-self: flex-start;
  width: 94%;
  padding: 14px 14px 12px;
  border-radius: 22px;
  border-bottom-left-radius: 6px;
  border-width: 1px;
  border-color: ${HOME_THEME.glassLine};
  background-color: ${COLORS.white};
  shadow-color: #000;
  shadow-opacity: 0.12;
  shadow-radius: 24px;
  shadow-offset: 0px 8px;
  elevation: 6;
`;

const Label = styled(Text)`
  margin-bottom: 4px;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 18px;
  color: ${COLORS.ink500};
`;

const Title = styled(Text)`
  margin-bottom: 10px;
  font-family: ${FONT.medium};
  font-size: 15px;
  line-height: 21px;
  letter-spacing: -0.2px;
  color: ${COLORS.ink900};
`;

const Count = styled(Text)`
  margin: 2px 0 12px;
  font-family: ${FONT.bold};
  font-size: 34px;
  line-height: 40px;
  letter-spacing: -1px;
  color: ${COLORS.black};
`;

const CountUnit = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 16px;
  letter-spacing: 0px;
`;

const Bar = styled(View)`
  flex-direction: row;
  gap: 3px;
  height: 8px;
`;

const BarPart = styled(View)<{ $color: string; $weight: number }>`
  flex: ${({ $weight }) => $weight};
  border-radius: 4px;
  background-color: ${({ $color }) => $color};
`;

const Legend = styled(View)`
  flex-direction: row;
  flex-wrap: wrap;
  column-gap: 12px;
  row-gap: 4px;
  margin-top: 10px;
`;

const LegendItem = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 5px;
`;

const LegendDot = styled(View)<{ $color: string }>`
  width: 7px;
  height: 7px;
  border-radius: 4px;
  background-color: ${({ $color }) => $color};
`;

const LegendLabel = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 11.5px;
  line-height: 16px;
  color: ${COLORS.ink700};
`;

const Hint = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink700};
`;

const RetryButton = styled(TouchableOpacity)`
  align-self: flex-start;
  height: 32px;
  padding-horizontal: 12px;
  border-radius: 16px;
  justify-content: center;
  background-color: ${COLORS.bgSoft};
`;

const RetryLabel = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 12px;
  color: ${COLORS.ink700};
`;

const categoryLabel = (category: PlaceSummary['groups'][number]['category']) =>
  category === null ? '그 외' : (CATEGORIES.find((c) => c.id === category)?.label ?? category);

export function MapSummaryCard({
  summary,
  hasBounds,
  regionName,
  isLoading,
  isError,
  onRetry,
}: MapSummaryCardProps) {
  if (isError) {
    return (
      <Card>
        <Label>담이</Label>
        <Title>장소를 불러오지 못했어요</Title>
        <RetryButton onPress={onRetry} activeOpacity={0.7} accessibilityRole="button">
          <RetryLabel>다시 불러오기</RetryLabel>
        </RetryButton>
      </Card>
    );
  }

  if (isLoading) {
    return (
      <Card accessibilityLiveRegion="polite">
        <Label>담이</Label>
        <Title>{regionName} 장소를 지도에 올리고 있어요</Title>
      </Card>
    );
  }

  const legend = summary.groups.map((group, index) => ({
    key: group.category ?? 'other',
    label: `${categoryLabel(group.category)} ${group.count}`,
    count: group.count,
    color: HOME_THEME.summaryShades[index] ?? HOME_THEME.summaryShades[3],
  }));

  return (
    <Card accessible>
      <Label>담이</Label>
      <Title>
        {hasBounds ? '지금 지도에 보이는 곳은 이래요' : `${regionName}에서 지도에 올린 곳이에요`}
      </Title>
      <Count>
        {summary.total}
        <CountUnit> 곳</CountUnit>
      </Count>
      {summary.total > 0 ? (
        <>
          <Bar accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {legend.map((item) => (
              <BarPart key={item.key} $color={item.color} $weight={item.count} />
            ))}
          </Bar>
          <Legend>
            {legend.map((item) => (
              <LegendItem key={item.key}>
                <LegendDot $color={item.color} />
                <LegendLabel>{item.label}</LegendLabel>
              </LegendItem>
            ))}
          </Legend>
        </>
      ) : (
        <Hint>{hasBounds ? '지도를 옮기거나 넓혀 보세요.' : '아직 올릴 장소가 없어요.'}</Hint>
      )}
    </Card>
  );
}
