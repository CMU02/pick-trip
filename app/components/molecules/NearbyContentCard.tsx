import { Ionicons } from '@expo/vector-icons';
import { Image, Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { CATEGORIES } from '../../constants/categories';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import type { NearbyContentItem } from '../../types/nearbyContent';

interface NearbyContentCardProps {
  item: NearbyContentItem;
  onPress: () => void;
}

const THUMB_SIZE = 50;
const ARROW_BUTTON_SIZE = 34;

// 콘텐츠 상세 "근처 장소"의 한 줄(시안 .row). 근처 장소 응답엔 좌표가 없고 세 지역 밖일 수도
// 있어 바구니에 담을 콘텐츠를 만들 수 없다 — 그래서 담기 버튼 없이 줄 전체가 상세로 간다.
const Row = styled(TouchableOpacity)`
  flex-direction: row;
  align-items: center;
  min-height: 54px;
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

const Info = styled(View)`
  flex: 1;
  margin-left: 12px;
  margin-right: 8px;
`;

const Name = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 15px;
  line-height: 20px;
  color: ${COLORS.ink900};
`;

const Meta = styled(Text)`
  margin-top: 3px;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;

const ArrowCircle = styled(View)`
  width: ${ARROW_BUTTON_SIZE}px;
  height: ${ARROW_BUTTON_SIZE}px;
  border-radius: ${ARROW_BUTTON_SIZE / 2}px;
  border-width: 1px;
  border-color: ${COLORS.lineStrong};
  align-items: center;
  justify-content: center;
`;

export function NearbyContentCard({ item, onPress }: NearbyContentCardProps) {
  const category = CATEGORIES.find((c) => c.id === item.category);
  // durationMinutes는 실제 도로 경로를 구했을 때만 있다(직선거리 폴백이면 null).
  const distanceLabel =
    item.durationMinutes != null
      ? `${item.distanceKm.toFixed(1)}km · 차로 ${item.durationMinutes}분`
      : `${item.distanceKm.toFixed(1)}km`;
  const meta = [category?.label, distanceLabel].filter(Boolean).join(' · ');

  return (
    <Row
      onPress={onPress}
      activeOpacity={0.6}
      accessibilityRole="button"
      accessibilityLabel={`${item.title} 자세히 보기, ${meta}`}
    >
      {item.imageUrl ? (
        <Thumb source={{ uri: item.imageUrl }} resizeMode="cover" />
      ) : (
        <ThumbFallback $color={category?.color ?? COLORS.gray400}>
          <Ionicons name={category?.icon ?? 'location-outline'} size={20} color={COLORS.gray500} />
        </ThumbFallback>
      )}
      <Info>
        <Name numberOfLines={1}>{item.title}</Name>
        <Meta numberOfLines={1}>{meta}</Meta>
      </Info>
      <ArrowCircle>
        {/* 시안의 ↗ 화살표. Ionicons에 대각선 화살표가 없어 위쪽 화살표를 45도 돌린다. */}
        <Ionicons
          name="arrow-up"
          size={17}
          color={COLORS.ink900}
          style={{ transform: [{ rotate: '45deg' }] }}
        />
      </ArrowCircle>
    </Row>
  );
}
