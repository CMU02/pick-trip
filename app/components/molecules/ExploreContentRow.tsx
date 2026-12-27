import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { SCREEN_SIDE_PADDING } from '../../constants/layout';
import { FONT } from '../../constants/typography';
import type { Content } from '../../types/content';
import { buildContentMeta } from '../../utils/contentMeta';
import { AddToBasketButton } from '../atoms/AddToBasketButton';
import { PlacePhoto } from '../atoms/PlacePhoto';

interface ExploreContentRowProps {
  content: Content;
  added: boolean;
  onPress: () => void;
  onToggleBasket: () => void;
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
}: ExploreContentRowProps) {
  const meta = buildContentMeta(content);

  return (
    <Row>
      <Main
        onPress={onPress}
        activeOpacity={0.6}
        accessibilityRole="button"
        accessibilityLabel={`${content.name} 자세히 보기`}
      >
        <PlacePhoto
          uri={content.imageUrl}
          category={content.category}
          width={THUMB_SIZE}
          height={THUMB_SIZE}
          radius={12}
        />
        <TextColumn>
          <Name numberOfLines={1}>{content.name}</Name>
          {meta !== '' && <Meta numberOfLines={1}>{meta}</Meta>}
        </TextColumn>
      </Main>
      <AddToBasketButton added={added} onPress={onToggleBasket} name={content.name} />
    </Row>
  );
}
