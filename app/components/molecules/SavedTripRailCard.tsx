import { Ionicons } from '@expo/vector-icons';
import { Image, Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import type { SavedItinerarySummary } from '../../services/itineraryHistoryStorage';
import { getTripBadge } from '../../utils/itineraryHistory';
import { formatSavedTripMeta } from '../../utils/profileSummary';

export const SAVED_TRIP_RAIL_CARD_WIDTH = 152;

interface SavedTripRailCardProps {
  item: SavedItinerarySummary;
  // 첫 방문지 사진. undefined면 아직 불러오는 중, null이면 사진이 없다
  // (hooks/useItineraryFirstStopPhotos.ts 참고).
  photoUrl: string | null | undefined;
  onPress: () => void;
}

// 내 정보 "저장한 일정" 가로 스크롤 카드. 홈·전체 목록이 쓰는 SavedTripCard와 모양이 달라 따로 둔다.
const Card = styled(TouchableOpacity)`
  width: ${SAVED_TRIP_RAIL_CARD_WIDTH}px;
`;

const Photo = styled(View)`
  height: 112px;
  border-radius: 16px;
  overflow: hidden;
  background-color: ${COLORS.bgSoft};
  align-items: center;
  justify-content: center;
`;

const PhotoImage = styled(Image)`
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
`;

const Tag = styled(View)<{ $dark: boolean }>`
  position: absolute;
  top: 8px;
  left: 8px;
  height: 22px;
  padding: 0 8px;
  border-radius: 999px;
  border-width: 1px;
  justify-content: center;
  background-color: ${({ $dark }) => ($dark ? COLORS.coral600 : COLORS.glass)};
  border-color: ${({ $dark }) => ($dark ? COLORS.coral600 : 'rgba(255, 255, 255, 0.9)')};
`;

const TagLabel = styled(Text)<{ $dark: boolean }>`
  font-family: ${FONT.semibold};
  font-size: 11px;
  color: ${({ $dark }) => ($dark ? COLORS.white : COLORS.ink900)};
`;

const Name = styled(Text)`
  margin-top: 8px;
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

export function SavedTripRailCard({ item, photoUrl, onPress }: SavedTripRailCardProps) {
  const badge = getTripBadge(item.travelDate, item.duration);
  const meta = formatSavedTripMeta(item);
  // 다가오는·진행 중인 여행은 코랄 태그로 눈에 띄게, 지난 여행은 흐린 유리 태그로 둔다.
  const isDark = badge?.tone === 'upcoming';
  return (
    <Card
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={[item.title, badge?.label, meta].filter(Boolean).join(', ')}
    >
      <Photo>
        {photoUrl === null && <Ionicons name="image-outline" size={24} color={COLORS.ink500} />}
        {photoUrl && <PhotoImage source={{ uri: photoUrl }} resizeMode="cover" />}
        {badge && (
          <Tag $dark={isDark}>
            <TagLabel $dark={isDark}>{badge.label}</TagLabel>
          </Tag>
        )}
      </Photo>
      <Name numberOfLines={1}>{item.title}</Name>
      {meta !== '' && <Meta numberOfLines={1}>{meta}</Meta>}
    </Card>
  );
}
