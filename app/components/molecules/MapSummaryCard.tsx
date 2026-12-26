import { Text, View } from 'react-native';
import styled from 'styled-components';
import { CATEGORIES } from '../../constants/categories';
import { COLORS } from '../../constants/colors';
import { HOME_THEME } from '../../constants/homeTheme';
import { FONT } from '../../constants/typography';
import type { PlaceSummary } from '../../utils/mapHome';
import { MapCard, MapCardActions, MapCardButton, MapCardHeading } from '../map/MapCard';

interface MapSummaryCardProps {
  summary: PlaceSummary;
  // 지도가 화면 범위를 알려 줬는가. 아니면(지도 키 없음·지도 준비 전) 불러온 장소 전체를 센 값이다.
  hasBounds: boolean;
  regionName: string;
  // 이 지역에서 불러온 장소 수. 0이면 지도를 옮겨도 나올 곳이 없다고 말한다.
  placeCount?: number;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  // 보이는 곳이 없을 때 '모든 장소 보기'. 없으면 버튼을 그리지 않는다.
  onShowAll?: () => void;
}

const Bar = styled(View)`
  flex-direction: row;
  gap: 3px;
  height: 8px;
  margin-top: 14px;
`;

const BarPart = styled(View)<{ $color: string; $weight: number }>`
  flex: ${({ $weight }) => $weight};
  border-radius: 4px;
  background-color: ${({ $color }) => $color};
`;

const Legend = styled(View)`
  flex-direction: row;
  flex-wrap: wrap;
  column-gap: 14px;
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

const categoryLabel = (category: PlaceSummary['groups'][number]['category']) =>
  category === null ? '그 외' : (CATEGORIES.find((c) => c.id === category)?.label ?? category);

// 지도 홈의 담이 요약. 앱이 실제로 지도에 올린 장소만 센다.
export function MapSummaryCard({
  summary,
  hasBounds,
  regionName,
  placeCount,
  isLoading,
  isError,
  onRetry,
  onShowAll,
}: MapSummaryCardProps) {
  if (isError) {
    return (
      <MapCard>
        <MapCardHeading mood="sad" title="장소를 불러오지 못했어요" />
        <MapCardActions>
          <MapCardButton label="다시 불러오기" onPress={onRetry} />
        </MapCardActions>
      </MapCard>
    );
  }

  if (isLoading) {
    return (
      <MapCard>
        <MapCardHeading
          mood="happy"
          title={`${regionName} 장소를 지도에 올리고 있어요`}
          sub="잠깐만 기다려 주세요"
        />
      </MapCard>
    );
  }

  if (summary.total === 0) {
    const regionEmpty = !hasBounds || placeCount === 0;
    return (
      <MapCard>
        <MapCardHeading
          mood="happy"
          title={
            regionEmpty
              ? `${regionName}에는 아직 올릴 장소가 없어요`
              : '지금 지도에 보이는 곳이 없어요'
          }
          sub={regionEmpty ? '다른 지역을 둘러보세요' : '지도를 옮기거나 넓혀 보세요'}
        />
        {!regionEmpty && onShowAll ? (
          <MapCardActions>
            <MapCardButton label="모든 장소 보기" onPress={onShowAll} />
          </MapCardActions>
        ) : null}
      </MapCard>
    );
  }

  const legend = summary.groups.map((group, index) => ({
    key: group.category ?? 'other',
    label: `${categoryLabel(group.category)} ${group.count}`,
    count: group.count,
    color: HOME_THEME.summaryShades[index] ?? HOME_THEME.summaryShades[3],
  }));

  return (
    <MapCard>
      <MapCardHeading
        mood="happy"
        title={
          hasBounds
            ? `지금 지도에 보이는 곳은 ${summary.total}곳이에요`
            : `${regionName}에서 지도에 올린 곳은 ${summary.total}곳이에요`
        }
        sub={hasBounds ? '핀을 누르거나 담이에게 물어보세요' : '담이에게 물어보세요'}
      />
      <Bar accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {legend.map((item) => (
          <BarPart key={item.key} $color={item.color} $weight={item.count} />
        ))}
      </Bar>
      <Legend accessible>
        {legend.map((item) => (
          <LegendItem key={item.key}>
            <LegendDot $color={item.color} />
            <LegendLabel>{item.label}</LegendLabel>
          </LegendItem>
        ))}
      </Legend>
    </MapCard>
  );
}
