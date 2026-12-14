import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import type { DamiChange } from '../../hooks/useDamiChat';
import { changeCardUndoArea } from './damiCardRules';

interface DamiChangeCardProps {
  change: DamiChange;
  // 그 뒤로 사용자가 말하지 않은 가장 최근 변경 카드인가.
  isLatest: boolean;
  pending: boolean;
  onOpenBasket: () => void;
  onUndo: () => void;
}

const UNDO_NOTES = {
  undone: '되돌렸어요',
  stayLimit: '머무는 시간은 바구니에서 다시 바꿔 주세요.',
  changed: '그 뒤로 바뀐 것이 있어 되돌릴 수 없어요.',
  failed: '되돌리지 못했어요. 바구니에서 확인해 주세요.',
} as const;

const Card = styled(View)`
  gap: 10px;
  padding: 14px 16px;
  border-width: 1px;
  border-color: ${COLORS.gray100};
  border-radius: 18px;
  background-color: ${COLORS.white};
`;

const Title = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 14px;
  color: ${COLORS.gray900};
`;

const Row = styled(View)`
  gap: 2px;
`;

const RowLabel = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 12px;
  color: ${COLORS.gray500};
`;

const RowValue = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 14px;
  line-height: 20px;
  color: ${COLORS.gray900};
`;

const Before = styled(Text)`
  color: ${COLORS.gray400};
`;

const Actions = styled(View)`
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`;

const Button = styled(TouchableOpacity)<{ $primary?: boolean }>`
  height: 36px;
  padding-horizontal: 14px;
  border-radius: 18px;
  justify-content: center;
  border-width: 1px;
  border-color: ${({ $primary }) => ($primary ? COLORS.gray900 : COLORS.gray300)};
  background-color: ${({ $primary }) => ($primary ? COLORS.gray900 : COLORS.white)};
  opacity: ${({ disabled }) => (disabled ? 0.4 : 1)};
`;

const ButtonLabel = styled(Text)<{ $primary?: boolean }>`
  font-family: ${FONT.semibold};
  font-size: 13px;
  color: ${({ $primary }) => ($primary ? COLORS.white : COLORS.gray900)};
`;

const Note = styled(Text)`
  flex-shrink: 1;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 18px;
  color: ${COLORS.gray500};
`;

export function DamiChangeCard({
  change,
  isLatest,
  pending,
  onOpenBasket,
  onUndo,
}: DamiChangeCardProps) {
  const area = changeCardUndoArea(change, { isLatest, pending });
  return (
    <Card>
      <Title>이렇게 바꿨어요</Title>
      {change.rows.map((row, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 행은 렌더 뒤 바뀌거나 재정렬되지 않고, 같은 이름의 장소 두 곳이면 label이 겹친다
        <Row key={`${i}-${row.label}`}>
          <RowLabel>{row.label}</RowLabel>
          <RowValue>
            <Before>{row.before}</Before>
            {' → '}
            {row.after}
          </RowValue>
        </Row>
      ))}
      <Actions>
        <Button
          accessibilityRole="button"
          accessibilityLabel="바구니에서 보기"
          onPress={onOpenBasket}
          activeOpacity={0.8}
        >
          <ButtonLabel>바구니에서 보기</ButtonLabel>
        </Button>
        {(area === 'button' || area === 'button-disabled') && (
          <Button
            $primary
            accessibilityRole="button"
            accessibilityLabel="되돌리기"
            disabled={area === 'button-disabled'}
            onPress={onUndo}
            activeOpacity={0.8}
          >
            <ButtonLabel $primary>되돌리기</ButtonLabel>
          </Button>
        )}
        {area !== 'none' && area !== 'button' && area !== 'button-disabled' && (
          <Note>{UNDO_NOTES[area]}</Note>
        )}
      </Actions>
    </Card>
  );
}
