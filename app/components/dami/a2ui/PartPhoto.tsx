import { useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { COLORS } from '../../../constants/colors';
import { SkeletonBox } from './SkeletonBox';

interface PartPhotoProps {
  uri: string | null;
  width: number | `${number}%`;
  height: number;
  radius: number;
}

// 부품 안 장소 사진. 사진을 받는 동안만 스켈레톤을 덮고, 받았거나 실패하면 걷는다.
// 사진 주소가 없거나 빈 문자열이면 반짝임 없이 빈 바탕만 둔다(영원히 불러오는 것처럼 보이지 않게).
export function PartPhoto({ uri, width, height, radius }: PartPhotoProps) {
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const loading = Boolean(uri) && loadedUri !== uri;
  const markDone = () => setLoadedUri(uri);

  return (
    <View
      style={{
        width,
        height,
        borderRadius: radius,
        overflow: 'hidden',
        backgroundColor: COLORS.bgSoft,
      }}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          onLoad={markDone}
          onError={markDone}
          accessibilityIgnoresInvertColors
        />
      ) : null}
      {loading ? (
        <View style={StyleSheet.absoluteFill}>
          <SkeletonBox width="100%" height={height} radius={radius} />
        </View>
      ) : null}
    </View>
  );
}
