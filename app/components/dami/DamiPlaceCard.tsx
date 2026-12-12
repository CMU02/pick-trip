import { Ionicons } from '@expo/vector-icons';
import { Image, Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { CATEGORIES } from '../../constants/categories';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import type { Content } from '../../types/content';

interface DamiPlaceCardProps {
  content: Content;
  reason: string;
  first: boolean;
  showAdd: boolean;
  added: boolean;
  disabled: boolean;
  onPress: () => void;
  onToggle: () => void;
}

const Row = styled(TouchableOpacity)<{ $first: boolean }>`
  flex-direction: row;
  align-items: center;
  gap: 12px;
  padding: 10px;
  border-top-width: ${({ $first }) => ($first ? 0 : 1)}px;
  border-top-color: ${COLORS.gray100};
`;

const Photo = styled(Image)`
  width: 56px;
  height: 56px;
  border-radius: 12px;
  background-color: ${COLORS.gray100};
`;

const Info = styled(View)`
  flex: 1;
`;

const Name = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 15px;
  color: ${COLORS.gray900};
`;

const Meta = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  color: ${COLORS.gray400};
`;

const Reason = styled(Text)`
  margin-top: 2px;
  font-family: ${FONT.regular};
  font-size: 13px;
  color: ${COLORS.gray700};
`;

const AddButton = styled(TouchableOpacity)<{ $added: boolean }>`
  width: 36px;
  height: 36px;
  border-radius: 18px;
  border-width: 1px;
  border-color: ${({ $added }) => ($added ? COLORS.gray900 : COLORS.gray300)};
  background-color: ${({ $added }) => ($added ? COLORS.gray900 : COLORS.white)};
  align-items: center;
  justify-content: center;
`;

export function DamiPlaceCard({
  content,
  reason,
  first,
  showAdd,
  added,
  disabled,
  onPress,
  onToggle,
}: DamiPlaceCardProps) {
  const category = CATEGORIES.find((c) => c.id === content.category);
  const meta = [category?.label, content.address].filter(Boolean).join(' · ');
  return (
    <Row $first={first} onPress={onPress} activeOpacity={0.8}>
      <Photo source={content.imageUrl ? { uri: content.imageUrl } : undefined} />
      <Info>
        <Name numberOfLines={1}>{content.name}</Name>
        {meta ? <Meta numberOfLines={1}>{meta}</Meta> : null}
        {reason ? <Reason numberOfLines={2}>{reason}</Reason> : null}
      </Info>
      {showAdd && (
        <AddButton
          $added={added}
          disabled={disabled}
          onPress={onToggle}
          activeOpacity={0.7}
          accessibilityLabel={`${content.name} ${added ? '바구니에서 빼기' : '바구니에 담기'}`}
          accessibilityState={{ selected: added, disabled }}
        >
          <Ionicons
            name={added ? 'checkmark' : 'add'}
            size={18}
            color={added ? COLORS.white : COLORS.gray900}
          />
        </AddButton>
      )}
    </Row>
  );
}
