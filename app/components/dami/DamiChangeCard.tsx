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

// 말로 바꾼 결과 카드(시안 edit-card). 버튼 줄은 카드 아래 담이 답의 버튼 줄로 둔다.
const Card = styled(View)`
  padding: 14px 16px;
  border-width: 1px;
  border-color: ${COLORS.lineCard};
  border-radius: 18px;
  background-color: ${COLORS.white};
`;

const Title = styled(Text)`
  margin-bottom: 8px;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;

const Row = styled(View)<{ $first: boolean }>`
  flex-direction: row;
  gap: 12px;
  padding-vertical: 6px;
  border-top-width: ${({ $first }) => ($first ? 0 : 1)}px;
  border-top-color: ${COLORS.lineCard};
`;

const RowLabel = styled(Text)`
  width: 72px;
  font-family: ${FONT.regular};
  font-size: 14px;
  line-height: 20px;
  color: ${COLORS.ink500};
`;

const RowValue = styled(Text)`
  flex: 1;
  font-family: ${FONT.semibold};
  font-size: 14px;
  line-height: 20px;
  color: ${COLORS.ink900};
`;

const Before = styled(Text)`
  font-family: ${FONT.regular};
  color: ${COLORS.ink500};
  text-decoration-line: line-through;
`;

const Actions = styled(View)`
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
`;

const Button = styled(TouchableOpacity)`
  height: 40px;
  padding-horizontal: 16px;
  border-radius: 20px;
  justify-content: center;
  border-width: 1px;
  border-color: ${COLORS.lineStrong};
  background-color: ${COLORS.white};
`;

const ButtonLabel = styled(Text)<{ $muted?: boolean }>`
  font-family: ${FONT.semibold};
  font-size: 13px;
  color: ${({ $muted }) => ($muted ? COLORS.ink500 : COLORS.ink900)};
`;

const Note = styled(Text)`
  flex-shrink: 1;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 18px;
  color: ${COLORS.ink500};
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
    <>
      <Card>
        <Title>이렇게 바꿨어요</Title>
        {change.rows.map((row, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: 행은 렌더 뒤 바뀌거나 재정렬되지 않고, 같은 이름의 장소 두 곳이면 label이 겹친다
          <Row key={`${i}-${row.label}`} $first={i === 0}>
            <RowLabel>{row.label}</RowLabel>
            <RowValue>
              <Before>{row.before}</Before>
              {' → '}
              {row.after}
            </RowValue>
          </Row>
        ))}
      </Card>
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
            accessibilityRole="button"
            accessibilityLabel="되돌리기"
            accessibilityState={{ disabled: area === 'button-disabled' }}
            disabled={area === 'button-disabled'}
            onPress={onUndo}
            activeOpacity={0.8}
          >
            <ButtonLabel $muted={area === 'button-disabled'}>되돌리기</ButtonLabel>
          </Button>
        )}
        {area !== 'none' && area !== 'button' && area !== 'button-disabled' && (
          <Note>{UNDO_NOTES[area]}</Note>
        )}
      </Actions>
    </>
  );
}
