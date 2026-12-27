import { Ionicons } from '@expo/vector-icons';
import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { PROFILE_CARD_RADIUS, PROFILE_TRIP_CARD_SHADOW } from '../../constants/profileTheme';
import { FONT } from '../../constants/typography';
import type { SavedItinerarySummary } from '../../services/itineraryHistoryStorage';
import { formatUpcomingTripMeta } from '../../utils/profileSummary';

interface UpcomingTripCardProps {
  trip: SavedItinerarySummary;
  // 뱃지 문구("D-9", "D-DAY", "여행 중"). utils/profileSummary.ts pickUpcomingTrip의 label이다.
  badgeLabel: string;
  onPress: () => void;
}

// 내 정보 맨 위의 코랄 카드. 저장 일정 요약(제목·지역·날짜·기간)에 있는 값만 보여 준다.
const Card = styled(TouchableOpacity)`
  margin-top: 20px;
  padding: 16px;
  border-radius: ${PROFILE_CARD_RADIUS}px;
  background-color: ${COLORS.coral600};
`;

// 코랄 바탕에서는 회색 보조 글자가 읽히지 않는다. coral100은 4.5:1에 못 미쳐 coral50을 쓴다.
const Eyebrow = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.coral50};
`;

const TitleRow = styled(View)`
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 4px;
`;

const Title = styled(Text)`
  flex: 1;
  font-family: ${FONT.bold};
  font-size: 20px;
  line-height: 27px;
  letter-spacing: -0.4px;
  color: ${COLORS.white};
`;

const Dday = styled(View)`
  padding: 5px 9px;
  border-radius: 999px;
  background-color: ${COLORS.white};
`;

const DdayLabel = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 12px;
  line-height: 14px;
  color: ${COLORS.black};
`;

const Meta = styled(Text)`
  margin-top: 4px;
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.coral50};
`;

const Foot = styled(View)`
  flex-direction: row;
  justify-content: flex-end;
  margin-top: 14px;
`;

const ViewButton = styled(View)`
  height: 30px;
  padding: 0 12px;
  border-radius: 15px;
  flex-direction: row;
  align-items: center;
  gap: 2px;
  background-color: ${COLORS.white};
`;

const ViewButtonLabel = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 12px;
  color: ${COLORS.ink900};
`;

export function UpcomingTripCard({ trip, badgeLabel, onPress }: UpcomingTripCardProps) {
  const meta = formatUpcomingTripMeta(trip);
  return (
    <Card
      onPress={onPress}
      activeOpacity={0.85}
      style={PROFILE_TRIP_CARD_SHADOW}
      accessibilityRole="button"
      accessibilityLabel={`다가오는 여행 ${trip.title}, ${badgeLabel}, 일정 보기`}
    >
      <Eyebrow>다가오는 여행</Eyebrow>
      <TitleRow>
        <Title numberOfLines={1}>{trip.title}</Title>
        <Dday>
          <DdayLabel>{badgeLabel}</DdayLabel>
        </Dday>
      </TitleRow>
      {meta !== '' && <Meta numberOfLines={1}>{meta}</Meta>}
      <Foot>
        <ViewButton>
          <ViewButtonLabel>일정 보기</ViewButtonLabel>
          <Ionicons name="chevron-forward" size={14} color={COLORS.ink900} />
        </ViewButton>
      </Foot>
    </Card>
  );
}
