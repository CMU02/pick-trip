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
// 사진 주소가 없거나 공백뿐이면 반짝임 없이 빈 바탕만 둔다(영원히 불러오는 것처럼 보이지 않게).
export function PartPhoto({ uri, width, height, radius }: PartPhotoProps) {
  const src = uri?.trim() || null;
  const [loadedUri, setLoadedUri] = useState<string | null>(null);
  const loading = src !== null && loadedUri !== src;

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
      {src ? (
        // 주소마다 Image를 새로 만들어, 바뀌기 전 주소의 늦은 콜백이 새 사진의 스켈레톤을
        // 걷지 못하게 한다. onLoadEnd는 성공·실패 모두 한 번 온다.
        <Image
          key={src}
          source={{ uri: src }}
          style={StyleSheet.absoluteFill}
          onLoadEnd={() => setLoadedUri(src)}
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
