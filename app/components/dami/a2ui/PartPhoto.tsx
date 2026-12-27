import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { ContentCategory } from '../../../types/content';
import { PlacePhoto } from '../../atoms/PlacePhoto';
import { SkeletonBox } from './SkeletonBox';

interface PartPhotoProps {
  uri: string | null;
  category?: ContentCategory;
  width: number | `${number}%`;
  height: number;
  radius: number;
}

// 부품 안 장소 사진. 사진을 받는 동안만 스켈레톤을 덮고, 받았거나 실패하면 걷는다.
export function PartPhoto({ uri, category, width, height, radius }: PartPhotoProps) {
  const src = uri?.trim() || null;
  const [settledUri, setSettledUri] = useState<string | null>(null);
  const loading = src !== null && settledUri !== src;

  return (
    <PlacePhoto
      uri={src}
      category={category}
      width={width}
      height={height}
      radius={radius}
      onSettled={(settled) => setSettledUri(settled)}
    >
      {() =>
        loading ? (
          <View style={StyleSheet.absoluteFill}>
            <SkeletonBox width="100%" height={height} radius={radius} />
          </View>
        ) : null
      }
    </PlacePhoto>
  );
}
