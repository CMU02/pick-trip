import { Ionicons } from '@expo/vector-icons';
import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { CATEGORIES } from '../../constants/categories';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import type { Content } from '../../types/content';
import { PlacePhoto } from '../atoms/PlacePhoto';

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

// 담기 버튼이 따로 포커스·실행되도록 바깥 줄은 View로 두고, 상세 열기(사진+정보)와 담기 버튼을 형제로 둔다.
const Row = styled(View)<{ $first: boolean }>`
  flex-direction: row;
  align-items: center;
  gap: 12px;
  padding: 10px;
  border-top-width: ${({ $first }) => ($first ? 0 : 1)}px;
  border-top-color: ${COLORS.lineCard};
`;

const Main = styled(TouchableOpacity)`
  flex: 1;
  flex-direction: row;
  align-items: center;
  gap: 12px;
`;

const Info = styled(View)`
  flex: 1;
`;

const Name = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 15px;
  line-height: 21px;
  color: ${COLORS.ink900};
`;

const Meta = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;

const Reason = styled(Text)`
  margin-top: 2px;
  font-family: ${FONT.regular};
  font-size: 13px;
  line-height: 18px;
  color: ${COLORS.ink700};
`;

const AddButton = styled(TouchableOpacity)<{ $added: boolean }>`
  width: 36px;
  height: 36px;
  border-radius: 18px;
  border-width: 1px;
  border-color: ${({ $added }) => ($added ? COLORS.coral500 : COLORS.lineStrong)};
  background-color: ${({ $added }) => ($added ? COLORS.coral500 : COLORS.white)};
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
    <Row $first={first}>
      <Main
        onPress={onPress}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityHint="장소 상세를 열어요"
      >
        <PlacePhoto
          uri={content.imageUrl}
          category={content.category}
          width={56}
          height={56}
          radius={12}
        />
        <Info>
          <Name numberOfLines={1}>{content.name}</Name>
          {meta ? <Meta numberOfLines={1}>{meta}</Meta> : null}
          {reason ? <Reason numberOfLines={1}>{reason}</Reason> : null}
        </Info>
      </Main>
      {showAdd && (
        <AddButton
          $added={added}
          disabled={disabled}
          onPress={onToggle}
          activeOpacity={0.7}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={`${content.name} ${added ? '바구니에서 빼기' : '바구니에 담기'}`}
          accessibilityState={{ selected: added, disabled }}
        >
          <Ionicons
            name={added ? 'checkmark' : 'add'}
            size={18}
            color={added ? COLORS.white : COLORS.black}
          />
        </AddButton>
      )}
    </Row>
  );
}
