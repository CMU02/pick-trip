import { LinearGradient } from 'expo-linear-gradient';
import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { CONTENT_THEME } from '../../constants/contentTheme';
import { FONT } from '../../constants/typography';
import type { Content } from '../../types/content';
import { buildContentMeta } from '../../utils/contentMeta';
import { AddToBasketButton } from '../atoms/AddToBasketButton';
import { PlacePhoto } from '../atoms/PlacePhoto';

interface ExploreFestivalCardProps {
  content: Content;
  added: boolean;
  onPress: () => void;
  onToggleBasket: () => void;
}

export const FESTIVAL_CARD_WIDTH = 272;
const CARD_HEIGHT = 190;
// 카드 아래쪽 이름·메타 두 줄이 차지하는 높이
const TEXT_AREA_HEIGHT = 54;

// 시안 .fest-card: 큰 사진 위에 이름·메타를 얹은 가로 카드.
// 콘텐츠 API에 축제 날짜가 없어서 시안의 날짜 배지는 두지 않는다.
const Card = styled(View)`
  width: ${FESTIVAL_CARD_WIDTH}px;
  height: ${CARD_HEIGHT}px;
  border-radius: 22px;
  overflow: hidden;
  background-color: ${COLORS.bgSoft};
`;

const Open = styled(TouchableOpacity)`
  flex: 1;
`;

const Shade = styled(LinearGradient)`
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  top: 0;
`;

const TextBlock = styled(View)`
  position: absolute;
  left: 16px;
  right: 16px;
  bottom: 14px;
`;

// 분류 그림은 바탕이 옅어 어두운 글자를 쓴다.
const Name = styled(Text)<{ $dark: boolean }>`
  font-family: ${FONT.semibold};
  font-size: 15px;
  line-height: 21px;
  color: ${({ $dark }) => ($dark ? COLORS.ink900 : COLORS.white)};
`;

const Meta = styled(Text)<{ $dark: boolean }>`
  margin-top: 2px;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${({ $dark }) => ($dark ? COLORS.ink700 : CONTENT_THEME.photoMetaText)};
`;

const AddSlot = styled(View)`
  position: absolute;
  top: 10px;
  right: 10px;
`;

export function ExploreFestivalCard({
  content,
  added,
  onPress,
  onToggleBasket,
}: ExploreFestivalCardProps) {
  // 섹션 제목이 이미 "축제"라 카테고리는 빼고 동네·실내만 보여 준다.
  const meta = buildContentMeta(content, { showCategory: false });

  return (
    <Card>
      <Open
        onPress={onPress}
        activeOpacity={0.85}
        accessibilityRole="button"
        accessibilityLabel={`${content.name} 자세히 보기`}
      >
        <PlacePhoto
          uri={content.imageUrl}
          category={content.category}
          width={FESTIVAL_CARD_WIDTH}
          height={CARD_HEIGHT}
          placeholderBottomInset={TEXT_AREA_HEIGHT}
        >
          {(isPlaceholder) => (
            <>
              {!isPlaceholder && (
                <Shade
                  colors={['rgba(0, 0, 0, 0)', CONTENT_THEME.photoShadeBottom]}
                  locations={[0.4, 1]}
                  pointerEvents="none"
                />
              )}
              <TextBlock pointerEvents="none">
                <Name $dark={isPlaceholder} numberOfLines={1}>
                  {content.name}
                </Name>
                {meta !== '' && (
                  <Meta $dark={isPlaceholder} numberOfLines={1}>
                    {meta}
                  </Meta>
                )}
              </TextBlock>
            </>
          )}
        </PlacePhoto>
      </Open>
      <AddSlot>
        <AddToBasketButton added={added} onPress={onToggleBasket} name={content.name} onPhoto />
      </AddSlot>
    </Card>
  );
}
