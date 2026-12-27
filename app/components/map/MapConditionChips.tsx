import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import type { DamiCondition } from '../../types/dami';
import type { IoniconName } from '../../types/icon';
import { chipRowSlop } from '../../utils/chipRowSlop';
import type { DamiConditionChip } from '../../utils/damiConditions';
import { FLOATING_BUTTON_SHADOW, useFloatingShadow } from '../dami/damiFloating';

interface MapConditionChipsProps {
  chips: DamiConditionChip[];
  // 지금 고치고 있는 조건
  editing: DamiCondition | null;
  // 답을 기다리는 동안과 지난 답에서는 누를 수 없다.
  disabled: boolean;
  onPress: (condition: DamiCondition) => void;
}

const ICONS: Record<DamiCondition, IoniconName> = {
  // biome-ignore-start lint/style/useNamingConvention: 서버 enum 이름을 그대로 쓴다
  MAP_AREA: 'location-outline',
  REGION: 'location-outline',
  TRIP_DATE: 'calendar-outline',
  COMPANION: 'people-outline',
  TRAVEL_MODES: 'car-outline',
  STYLES: 'heart-outline',
  // biome-ignore-end lint/style/useNamingConvention: 서버 enum 이름을 그대로 쓴다
};

const Row = styled(View)`
  flex-direction: row;
  flex-wrap: wrap;
  gap: 6px;
`;

const Chip = styled(TouchableOpacity)`
  max-width: 100%;
  min-height: 32px;
  padding: 6px 11px 6px 9px;
  border-radius: 16px;
  border-width: 1px;
  border-color: ${COLORS.line};
  background-color: ${COLORS.white};
  flex-direction: row;
  align-items: center;
  gap: 5px;
`;

const Label = styled(Text)<{ $dimmed: boolean }>`
  flex-shrink: 1;
  font-family: ${FONT.medium};
  font-size: 12.5px;
  line-height: 16px;
  color: ${({ $dimmed }) => ($dimmed ? COLORS.ink500 : COLORS.ink900)};
`;

// 담이가 이번 답에 쓴 조건. 누르면 고칠 수 있다. 칩이 없으면 자리도 두지 않는다.
export function MapConditionChips({ chips, editing, disabled, onPress }: MapConditionChipsProps) {
  const [rowHeight, setRowHeight] = useState(0);
  const shadow = useFloatingShadow(FLOATING_BUTTON_SHADOW);
  if (!chips.length) return null;
  const slop = chipRowSlop(rowHeight);
  return (
    <Row
      accessibilityLabel="담이가 알아들은 조건"
      pointerEvents="box-none"
      onLayout={(event) => setRowHeight(event.nativeEvent.layout.height)}
    >
      {chips.map(({ key, label, editable }) => {
        const blocked = disabled || !editable;
        return (
          <Chip
            key={key}
            disabled={blocked}
            onPress={() => onPress(key)}
            activeOpacity={0.8}
            hitSlop={{ top: slop, bottom: slop, left: 3, right: 3 }}
            style={shadow}
            accessibilityRole="button"
            accessibilityLabel={`${label} 조건 고치기`}
            accessibilityState={{ expanded: editing === key, disabled: blocked }}
          >
            <Ionicons name={ICONS[key]} size={14} color={blocked ? COLORS.ink500 : COLORS.ink700} />
            <Label numberOfLines={1} $dimmed={blocked}>
              {label}
            </Label>
          </Chip>
        );
      })}
    </Row>
  );
}
