import { Ionicons } from '@expo/vector-icons';
import { View } from 'react-native';
import { CATEGORIES } from '../../constants/categories';
import { COLORS } from '../../constants/colors';
import { HOME_THEME } from '../../constants/homeTheme';
import type { Content } from '../../types/content';
import { PartPhoto } from '../dami/a2ui/PartPhoto';

interface MapPlaceThumbProps {
  content: Pick<Content, 'imageUrl' | 'category'>;
  size: number;
  radius: number;
}

// 장소 사진. 사진이 없으면 분류 아이콘을 그린다.
export function MapPlaceThumb({ content, size, radius }: MapPlaceThumbProps) {
  if (content.imageUrl?.trim()) {
    return <PartPhoto uri={content.imageUrl} width={size} height={size} radius={radius} />;
  }
  const icon = CATEGORIES.find((category) => category.id === content.category)?.icon;
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor: COLORS.bgSoft,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Ionicons
        name={icon ?? 'location-outline'}
        size={Math.round(size * 0.4)}
        color={HOME_THEME.mapControlIcon}
      />
    </View>
  );
}
