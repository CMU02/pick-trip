import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import type { TalkSummary } from '../../types/talk';
import { talkMetaLabel } from '../../utils/talks';
import { DamiAvatar } from '../dami/DamiAvatar';
import { MapPlaceThumb } from '../map/MapPlaceThumb';

const THUMB_SIZE = 48;
const THUMB_RADIUS = 12;

const Row = styled(View)<{ $first: boolean }>`
  flex-direction: row;
  align-items: center;
  gap: 12px;
  border-top-width: ${({ $first }) => ($first ? 0 : 1)}px;
  border-top-color: ${COLORS.line};
`;

const Main = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 12px;
  padding-vertical: 10px;
`;

const Texts = styled(View)`
  flex: 1;
  gap: 2px;
`;

const Title = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 15px;
  line-height: 21px;
  color: ${COLORS.ink900};
`;

const Meta = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12.5px;
  line-height: 18px;
  color: ${COLORS.gray500};
`;

const Badge = styled(View)`
  padding: 3px 9px;
  border-radius: 999px;
  background-color: ${COLORS.coral50};
`;

const BadgeLabel = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 11.5px;
  line-height: 16px;
  color: ${COLORS.coral600};
`;

const RemoveButton = styled(TouchableOpacity)`
  width: 44px;
  height: 44px;
  border-radius: 22px;
  border-width: 1px;
  border-color: ${COLORS.coral100};
  align-items: center;
  justify-content: center;
`;

interface TalkRowProps {
  talk: TalkSummary;
  // 묶음의 첫 줄에는 위쪽 선을 긋지 않는다.
  first: boolean;
  current: boolean;
  // 담이가 답하는 중
  waiting: boolean;
  editing: boolean;
  now: number;
  onOpen: () => void;
  onRemove: () => void;
}

export function TalkRow({
  talk,
  first,
  current,
  waiting,
  editing,
  now,
  onOpen,
  onRemove,
}: TalkRowProps) {
  const meta = talkMetaLabel(talk, { now, waiting: current && waiting });
  const blocked = waiting && !current;
  return (
    <Row $first={first}>
      {/* TouchableOpacity는 accessibilityState가 disabled면 누름까지 막는다. 막힌 줄도 누르면 까닭을 알려야 한다. */}
      <Pressable
        disabled={editing || undefined}
        onPress={onOpen}
        style={({ pressed }) => ({ flex: 1, opacity: blocked ? 0.45 : pressed ? 0.7 : 1 })}
        accessibilityRole={editing ? undefined : 'button'}
        accessibilityLabel={[talk.title, current && '지금 대화', meta].filter(Boolean).join(', ')}
        accessibilityHint={blocked ? '담이가 답한 뒤에 열 수 있어요' : undefined}
        accessibilityState={{ disabled: blocked }}
      >
        <Main>
          {talk.thumb ? (
            <MapPlaceThumb content={talk.thumb} size={THUMB_SIZE} radius={THUMB_RADIUS} />
          ) : (
            <DamiAvatar mood="happy" size={THUMB_SIZE} radius={THUMB_RADIUS} />
          )}
          <Texts>
            <Title numberOfLines={1}>{talk.title}</Title>
            <Meta>{meta}</Meta>
          </Texts>
          {current && !editing && (
            <Badge>
              <BadgeLabel maxFontSizeMultiplier={1.3}>지금 대화</BadgeLabel>
            </Badge>
          )}
        </Main>
      </Pressable>
      {editing && (
        <RemoveButton
          onPress={onRemove}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel={`${talk.title} 대화 지우기`}
        >
          <Ionicons name="trash-outline" size={18} color={COLORS.coral600} />
        </RemoveButton>
      )}
    </Row>
  );
}
