import { Ionicons } from '@expo/vector-icons';
import { Image, Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { CATEGORIES } from '../../constants/categories';
import { COLORS } from '../../constants/colors';
import { SCREEN_SIDE_PADDING } from '../../constants/layout';
import { FONT } from '../../constants/typography';
import type { Content } from '../../types/content';
import { buildContentMeta } from '../../utils/contentMeta';
import { AddToBasketButton } from '../atoms/AddToBasketButton';

interface ExploreContentRowProps {
  content: Content;
  added: boolean;
  onPress: () => void;
  onToggleBasket: () => void;
  // 지역이 섞인 검색 결과에서는 메타 줄 앞에 지역 이름을 붙인다.
  showRegion?: boolean;
}

const THUMB_SIZE = 50;

// 시안 .row: 썸네일 + 이름·메타 + 오른쪽 담기 버튼.
const Row = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 10px;
  min-height: 58px;
  padding-horizontal: ${SCREEN_SIDE_PADDING}px;
`;

const Main = styled(TouchableOpacity)`
  flex: 1;
  flex-direction: row;
  align-items: center;
  gap: 12px;
`;

const Thumb = styled(Image)`
  width: ${THUMB_SIZE}px;
  height: ${THUMB_SIZE}px;
  border-radius: 12px;
  background-color: ${COLORS.bgSoft};
`;

const ThumbFallback = styled(View)<{ $color: string }>`
  width: ${THUMB_SIZE}px;
  height: ${THUMB_SIZE}px;
  border-radius: 12px;
  align-items: center;
  justify-content: center;
  background-color: ${({ $color }) => `${$color}33`};
`;

const TextColumn = styled(View)`
  flex: 1;
`;

const Name = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 15px;
  line-height: 21px;
  color: ${COLORS.ink900};
`;

const Meta = styled(Text)`
  margin-top: 1px;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;

export function ExploreContentRow({
  content,
  added,
  onPress,
  onToggleBasket,
  showRegion = false,
}: ExploreContentRowProps) {
  const category = CATEGORIES.find((c) => c.id === content.category);
  const meta = buildContentMeta(content, { showRegion });

  return (
    <Row>
      <Main
        onPress={onPress}
        activeOpacity={0.6}
        accessibilityRole="button"
        accessibilityLabel={`${content.name} 자세히 보기`}
      >
        {content.imageUrl ? (
          <Thumb source={{ uri: content.imageUrl }} resizeMode="cover" />
        ) : (
          <ThumbFallback $color={category?.color ?? COLORS.gray400}>
            <Ionicons
              name={category?.icon ?? 'location-outline'}
              size={20}
              color={COLORS.gray500}
            />
          </ThumbFallback>
        )}
        <TextColumn>
          <Name numberOfLines={1}>{content.name}</Name>
          {meta !== '' && <Meta numberOfLines={1}>{meta}</Meta>}
        </TextColumn>
      </Main>
      <AddToBasketButton added={added} onPress={onToggleBasket} name={content.name} />
    </Row>
  );
}
