import { Ionicons } from '@expo/vector-icons';
import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import {
  PROFILE_CARD_RADIUS,
  PROFILE_CARD_SHADOW,
  PROFILE_COLORS,
} from '../../constants/profileTheme';
import { FONT } from '../../constants/typography';
import type { Content } from '../../types/content';
import { formatFavoriteSummary } from '../../utils/profileSummary';
import { PlacePhoto } from '../atoms/PlacePhoto';

interface FavoritePlacesRowProps {
  // 찜 목록 앞쪽부터 불러온 장소(겹친 사진과 이름 요약에 쓴다)
  previews: Content[];
  total: number;
  onPress: () => void;
}

const THUMB_SIZE = 36;
const THUMB_BORDER = 2;

// 내 정보 "찜한 장소" 진입 줄. 찜이 0개여도 찜 목록 화면(빈 상태 안내)으로 들어갈 수 있게 늘 보인다.
const Card = styled(TouchableOpacity)`
  min-height: 66px;
  padding: 14px;
  flex-direction: row;
  align-items: center;
  gap: 12px;
  border-width: 1px;
  border-color: ${COLORS.lineCard};
  border-radius: ${PROFILE_CARD_RADIUS}px;
  background-color: ${COLORS.white};
`;

const Stack = styled(View)`
  flex-direction: row;
`;

const Thumb = styled(View)<{ $first: boolean }>`
  width: ${THUMB_SIZE}px;
  height: ${THUMB_SIZE}px;
  border-radius: ${THUMB_SIZE / 2}px;
  border-width: ${THUMB_BORDER}px;
  border-color: ${COLORS.white};
  margin-left: ${({ $first }) => ($first ? 0 : -10)}px;
  overflow: hidden;
  background-color: ${COLORS.bgSoft};
  align-items: center;
  justify-content: center;
`;

const EmptyIcon = styled(View)`
  width: ${THUMB_SIZE}px;
  height: ${THUMB_SIZE}px;
  border-radius: ${THUMB_SIZE / 2}px;
  background-color: ${COLORS.bgSoft};
  align-items: center;
  justify-content: center;
`;

const Body = styled(View)`
  flex: 1;
  min-width: 0;
`;

const Title = styled(Text)`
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

export function FavoritePlacesRow({ previews, total, onPress }: FavoritePlacesRowProps) {
  const summary = formatFavoriteSummary(
    previews.map((content) => content.name),
    total,
  );
  return (
    <Card
      onPress={onPress}
      activeOpacity={0.8}
      style={PROFILE_CARD_SHADOW}
      accessibilityRole="button"
      accessibilityLabel={`찜한 장소, ${summary}`}
    >
      {previews.length > 0 ? (
        <Stack>
          {previews.map((content, index) => (
            <Thumb key={content.id} $first={index === 0}>
              <PlacePhoto
                uri={content.imageUrl}
                category={content.category}
                width={THUMB_SIZE - THUMB_BORDER * 2}
                height={THUMB_SIZE - THUMB_BORDER * 2}
              />
            </Thumb>
          ))}
        </Stack>
      ) : (
        <EmptyIcon>
          <Ionicons name="heart-outline" size={18} color={COLORS.ink700} />
        </EmptyIcon>
      )}
      <Body>
        <Title>찜한 장소</Title>
        <Meta numberOfLines={1}>{summary}</Meta>
      </Body>
      <Ionicons name="chevron-forward" size={18} color={PROFILE_COLORS.chevron} />
    </Card>
  );
}
