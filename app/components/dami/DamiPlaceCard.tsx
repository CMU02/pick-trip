import { Ionicons } from '@expo/vector-icons';
import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { CATEGORIES } from '../../constants/categories';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import type { Content } from '../../types/content';
import { PlacePhoto } from '../atoms/PlacePhoto';
import { DamiButton } from './DamiButton';
import { type cardAddMode, GONE_TEXT } from './damiCardRules';
import { SWAP_LABEL } from './stepButtons';

interface DamiPlaceCardProps {
  content: Content;
  reason: string;
  first: boolean;
  addMode: ReturnType<typeof cardAddMode>;
  added: boolean;
  gone: boolean;
  disabled: boolean;
  // 막힌 담기 버튼을 흐리게 그린다.
  dimmed: boolean;
  onPress: () => void;
  onToggle: () => void;
  onSwap: () => void;
}

// 담기 버튼이 따로 포커스·실행되도록 바깥 줄은 View로 두고, 상세 열기(사진+정보)와 담기 버튼을 형제로 둔다.
// 바꾸기 버튼은 글이 길어 좁은 화면에서 이름을 밀어내므로 아래 줄에 둔다($stacked).
const Row = styled(View)<{ $first: boolean; $stacked: boolean }>`
  flex-direction: ${({ $stacked }) => ($stacked ? 'column' : 'row')};
  align-items: ${({ $stacked }) => ($stacked ? 'stretch' : 'center')};
  gap: ${({ $stacked }) => ($stacked ? 10 : 12)}px;
  padding: 10px;
  border-top-width: ${({ $first }) => ($first ? 0 : 1)}px;
  border-top-color: ${COLORS.lineCard};
`;

const Main = styled(TouchableOpacity)<{ $stacked: boolean }>`
  ${({ $stacked }) => ($stacked ? '' : 'flex: 1;')}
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

const AddButton = styled(TouchableOpacity)<{ $added: boolean; $dimmed: boolean }>`
  width: 36px;
  height: 36px;
  border-radius: 18px;
  border-width: 1px;
  border-color: ${({ $added }) => ($added ? COLORS.coral500 : COLORS.lineStrong)};
  background-color: ${({ $added }) => ($added ? COLORS.coral500 : COLORS.white)};
  align-items: center;
  justify-content: center;
  opacity: ${({ $dimmed }) => ($dimmed ? 0.4 : 1)};
`;

export function DamiPlaceCard({
  content,
  reason,
  first,
  addMode,
  added,
  gone,
  disabled,
  dimmed,
  onPress,
  onToggle,
  onSwap,
}: DamiPlaceCardProps) {
  const category = CATEGORIES.find((c) => c.id === content.category);
  const note = gone ? GONE_TEXT : reason;
  const meta = [category?.label, content.address].filter(Boolean).join(' · ');
  const stacked = addMode === 'swap';
  return (
    <Row $first={first} $stacked={stacked}>
      <Main
        $stacked={stacked}
        onPress={onPress}
        disabled={gone}
        activeOpacity={0.8}
        accessibilityRole={gone ? undefined : 'button'}
        accessibilityHint={gone ? undefined : '장소 상세를 열어요'}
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
          {note ? <Reason numberOfLines={1}>{note}</Reason> : null}
        </Info>
      </Main>
      {addMode === 'swap' && (
        <DamiButton
          label={SWAP_LABEL}
          accessibilityLabel={`${content.name} ${SWAP_LABEL}`}
          disabled={disabled}
          onPress={onSwap}
        />
      )}
      {addMode === 'add' && (
        <AddButton
          $added={added}
          $dimmed={dimmed}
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
