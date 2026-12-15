import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { CONTENT_THEME } from '../../constants/contentTheme';
import { SCREEN_SIDE_PADDING } from '../../constants/layout';
import { REGIONS } from '../../constants/regions';
import { FONT } from '../../constants/typography';

interface RegionSegmentProps {
  selectedRegionId: string;
  onSelectRegion: (regionId: string) => void;
}

// 시안 .segment: 회색 알약 안에서 한 지역만 흰 알약으로 떠오른다.
const Track = styled(View)`
  flex-direction: row;
  gap: 2px;
  height: 38px;
  padding: 3px;
  margin-horizontal: ${SCREEN_SIDE_PADDING}px;
  border-radius: 19px;
  background-color: ${COLORS.bgSoft};
`;

const Segment = styled(TouchableOpacity)<{ $active: boolean }>`
  flex: 1;
  align-items: center;
  justify-content: center;
  border-radius: 16px;
  background-color: ${({ $active }) => ($active ? COLORS.white : 'transparent')};
`;

const Label = styled(Text)<{ $active: boolean }>`
  font-family: ${({ $active }) => ($active ? FONT.semibold : FONT.medium)};
  font-size: 13px;
  color: ${({ $active }) => ($active ? COLORS.black : CONTENT_THEME.chipText)};
`;

const ACTIVE_SHADOW = {
  shadowColor: '#000',
  shadowOpacity: 0.1,
  shadowRadius: 3,
  shadowOffset: { width: 0, height: 1 },
  elevation: 1,
};

export function RegionSegment({ selectedRegionId, onSelectRegion }: RegionSegmentProps) {
  return (
    <Track accessibilityRole="tablist" accessibilityLabel="지역 선택">
      {REGIONS.map((region) => {
        const active = region.id === selectedRegionId;
        return (
          <Segment
            key={region.id}
            $active={active}
            style={active ? ACTIVE_SHADOW : undefined}
            onPress={() => onSelectRegion(region.id)}
            activeOpacity={0.8}
            // 보이는 알약은 32pt라 위아래로 넓혀 누르기 쉽게 한다.
            hitSlop={{ top: 6, bottom: 6 }}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
          >
            <Label $active={active}>{region.name}</Label>
          </Segment>
        );
      })}
    </Track>
  );
}
