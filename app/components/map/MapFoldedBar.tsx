import { Ionicons } from '@expo/vector-icons';
import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import { DamiAvatar } from '../dami/DamiAvatar';
import { FLOATING_CARD_SHADOW } from '../dami/damiFloating';
import type { FoldedBar } from './conversationRules';
import { MapPlaceThumb } from './MapPlaceThumb';

interface MapFoldedBarProps {
  mood: string;
  text: string;
  // 추천한 곳의 사진. 없으면 펼치기 화살표만 둔다.
  photos?: FoldedBar['photos'];
  onPress: () => void;
}

const MAX_PHOTOS = 4;

const Bar = styled(TouchableOpacity)`
  min-height: 56px;
  padding: 8px 16px 8px 12px;
  border-radius: 28px;
  background-color: ${COLORS.white};
  flex-direction: row;
  align-items: center;
  gap: 10px;
`;

const Label = styled(Text)`
  flex: 1;
  font-family: ${FONT.medium};
  font-size: 14px;
  line-height: 20px;
  color: ${COLORS.ink900};
`;

const Photos = styled(View)`
  flex-direction: row;
`;

const Photo = styled(View)<{ $first: boolean }>`
  margin-left: ${({ $first }) => ($first ? 0 : -8)}px;
  border-width: 2px;
  border-color: ${COLORS.white};
  border-radius: 10px;
`;

// 대화 한 줄. 접었을 때, 질문을 쓰는 동안, 간단 정보를 보는 동안의 위 줄로 쓴다. 글은 foldedBar가 정한다.
export function MapFoldedBar({ mood, text, photos = [], onPress }: MapFoldedBarProps) {
  return (
    <Bar
      onPress={onPress}
      activeOpacity={0.85}
      style={FLOATING_CARD_SHADOW}
      accessibilityRole="button"
      accessibilityLabel={`${text}, 담이 대화 펼치기`}
      accessibilityState={{ expanded: false }}
    >
      <DamiAvatar mood={mood} />
      <Label numberOfLines={1} accessibilityLiveRegion="polite">
        {text}
      </Label>
      {photos.length > 0 && (
        <Photos>
          {photos.slice(0, MAX_PHOTOS).map((content, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 장식 사진이고 순서가 바뀌지 않는다
            <Photo key={index} $first={index === 0}>
              <MapPlaceThumb content={content} size={28} radius={8} />
            </Photo>
          ))}
        </Photos>
      )}
      <Ionicons name="chevron-up" size={20} color={COLORS.ink700} />
    </Bar>
  );
}
