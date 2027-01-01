import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import type { DamiChange } from '../../hooks/useDamiChat';
import { useIosAnnouncement } from '../../hooks/useIosAnnouncement';
import { changeCardRows, type DamiChangeRow } from '../../utils/damiChanges';
import { changeCardUndoArea } from './damiCardRules';
import { FLOATING_CARD_SHADOW, useDamiFloating } from './damiFloating';
import { Appear, RaisedView } from './Entrance';

interface DamiChangeCardProps {
  change: DamiChange;
  // 그 뒤로 사용자가 말하지 않은 마지막 답의 카드인가.
  isLatest: boolean;
  pending: boolean;
  // 되돌리면 말풍선의 말도 바뀌어 화면이 그 말을 읽는가. 그러면 여기서 또 읽지 않는다.
  undoneSpoken?: boolean;
  onOpenBasket: () => void;
  onUndo: () => void;
}

const UNDO_NOTES = {
  stayLimit: '머무는 시간은 바구니에서 다시 바꿔 주세요.',
  changed: '그 뒤로 바뀐 것이 있어 되돌릴 수 없어요.',
  failed: '되돌리지 못했어요. 바구니에서 확인해 주세요.',
} as const;

const LABEL_WIDTH = 66;
const LABEL_GAP = 12;

const Card = styled(RaisedView)<{ $floating: boolean }>`
  padding: 14px 16px;
  border-width: ${({ $floating }) => ($floating ? 0 : 1)}px;
  border-color: ${COLORS.lineCard};
  border-radius: ${({ $floating }) => ($floating ? 20 : 18)}px;
  background-color: ${COLORS.white};
`;

const Row = styled(View)<{ $first: boolean }>`
  padding-top: ${({ $first }) => ($first ? 0 : 11)}px;
  padding-bottom: 11px;
  border-top-width: ${({ $first }) => ($first ? 0 : 1)}px;
  border-top-color: ${COLORS.line};
`;

const Values = styled(View)`
  flex-direction: row;
  gap: ${LABEL_GAP}px;
`;

const RowLabel = styled(Text)`
  width: ${LABEL_WIDTH}px;
  font-family: ${FONT.regular};
  font-size: 13px;
  line-height: 21px;
  color: ${COLORS.gray500};
`;

const RowValue = styled(Text).attrs(WORD_WRAP)`
  flex: 1;
  font-family: ${FONT.semibold};
  font-size: 14px;
  line-height: 21px;
  color: ${COLORS.ink900};
`;

const Before = styled(Text)`
  font-family: ${FONT.regular};
  color: ${COLORS.gray500};
  text-decoration-line: line-through;
`;

const Reason = styled(Text).attrs(WORD_WRAP)`
  margin-top: 3px;
  margin-left: ${LABEL_WIDTH + LABEL_GAP}px;
  font-family: ${FONT.regular};
  font-size: 13px;
  line-height: 19px;
  color: ${COLORS.ink700};
`;

const Note = styled(Text).attrs(WORD_WRAP)`
  margin-bottom: 9px;
  font-family: ${FONT.regular};
  font-size: 12.5px;
  line-height: 18px;
  color: ${COLORS.gray500};
`;

const Actions = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 8px;
`;

const Button = styled(TouchableOpacity)`
  flex: 1;
  align-self: stretch;
  min-height: 42px;
  padding: 8px 12px;
  border-radius: 21px;
  align-items: center;
  justify-content: center;
  border-width: 1px;
  border-color: ${COLORS.lineStrong};
  background-color: ${COLORS.white};
`;

const ButtonLabel = styled(Text)<{ $muted?: boolean }>`
  text-align: center;
  font-family: ${FONT.semibold};
  font-size: 13.5px;
  line-height: 18px;
  color: ${({ $muted }) => ($muted ? COLORS.ink500 : COLORS.ink900)};
`;

const Undone = styled(Text)`
  flex: 1;
  text-align: center;
  font-family: ${FONT.medium};
  font-size: 13px;
  line-height: 18px;
  color: ${COLORS.ink700};
`;

const UNDONE = '되돌렸어요';

// 취소선은 읽어 주지 않으므로 이전과 이후를 말로 나눈다.
const rowLabel = ({ label, before, after, reason }: DamiChangeRow) =>
  [before === null ? `${label}, ${after}` : `${label}, 이전 ${before}, 이후 ${after}`, reason]
    .filter(Boolean)
    .join('. ');

// 담이가 바꾼 것과 그 까닭. 처음 정한 값만 있으면 바꾼 것이 아니므로 그리지 않는다.
export function DamiChangeCard({
  change,
  isLatest,
  pending,
  undoneSpoken = false,
  onOpenBasket,
  onUndo,
}: DamiChangeCardProps) {
  const floating = useDamiFloating();
  const rows = changeCardRows(change);
  const area = changeCardUndoArea(change, { isLatest, pending });
  const note =
    area === 'stayLimit' || area === 'changed' || area === 'failed' ? UNDO_NOTES[area] : null;
  const undone = area === 'undone';
  useIosAnnouncement(undone ? UNDONE : note, undone && undoneSpoken);
  if (!rows.length) return null;
  const undoDisabled = area === 'button-disabled';
  return (
    <Appear name="change">
      <Card $floating={floating} shadow={floating && FLOATING_CARD_SHADOW}>
        {rows.map((row, index) => (
          <Row key={row.key} $first={index === 0} accessible accessibilityLabel={rowLabel(row)}>
            <Values>
              <RowLabel>{row.label}</RowLabel>
              <RowValue>
                {row.before === null ? null : (
                  <>
                    <Before>{row.before}</Before>
                    {' → '}
                  </>
                )}
                {row.after}
              </RowValue>
            </Values>
            {row.reason ? <Reason>{row.reason}</Reason> : null}
          </Row>
        ))}
        {note ? <Note accessibilityLiveRegion="polite">{note}</Note> : null}
        <Actions>
          <Button
            accessibilityRole="button"
            onPress={onOpenBasket}
            activeOpacity={0.8}
            hitSlop={{ top: 1, bottom: 1 }}
          >
            <ButtonLabel>바구니에서 보기</ButtonLabel>
          </Button>
          {area === 'button' || undoDisabled ? (
            <Button
              accessibilityRole="button"
              accessibilityState={{ disabled: undoDisabled }}
              disabled={undoDisabled}
              onPress={onUndo}
              activeOpacity={0.8}
              hitSlop={{ top: 1, bottom: 1 }}
            >
              <ButtonLabel $muted={undoDisabled}>되돌리기</ButtonLabel>
            </Button>
          ) : null}
          {undone ? <Undone accessibilityLiveRegion="polite">{UNDONE}</Undone> : null}
        </Actions>
      </Card>
    </Appear>
  );
}
