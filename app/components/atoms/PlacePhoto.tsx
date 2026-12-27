import { Ionicons } from '@expo/vector-icons';
import { type ReactNode, useState } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { COLORS } from '../../constants/colors';
import type { ContentCategory } from '../../types/content';
import { placePhotoIcon, placePhotoIconSize, placePhotoView } from '../../utils/placePhoto';

interface PlacePhotoProps {
  // undefined면 사진이 있는지 아직 모르는 것이라 바탕만 둔다.
  uri: string | null | undefined;
  // 모르면 공통 그림을 쓴다.
  category?: ContentCategory;
  width: number | `${number}%`;
  height: number;
  radius?: number;
  // 사진을 받는 동안의 바탕
  loadingColor?: string;
  // 아래쪽에 글자를 얹는 칸에서 아이콘이 글자와 겹치지 않게 비울 높이
  placeholderBottomInset?: number;
  onSettled?: (uri: string, loaded: boolean) => void;
  // 사진 위에 얹는 것. 분류 그림은 바탕이 옅어 흰 글자가 안 읽히므로 어느 쪽인지 알려 준다.
  children?: (isPlaceholder: boolean) => ReactNode;
}

// 장소 사진. 사진이 없거나 받지 못하면 분류 그림을 보여 준다. 이름은 옆의 글자가 말하므로 읽지 않는다.
export function PlacePhoto({
  uri,
  category,
  width,
  height,
  radius = 0,
  loadingColor = COLORS.bgSoft,
  placeholderBottomInset = 0,
  onSettled,
  children,
}: PlacePhotoProps) {
  const [failedUri, setFailedUri] = useState<string | null>(null);
  // 다른 사진을 거쳐 같은 주소로 돌아와도 다시 받아 보게, 주소가 바뀌면 실패를 잊는다.
  if (failedUri !== null && failedUri !== uri?.trim()) setFailedUri(null);
  const view = placePhotoView(uri, failedUri);
  const isPlaceholder = view.kind === 'placeholder';

  return (
    <View style={{ width, height, borderRadius: radius, overflow: 'hidden' }}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[
          StyleSheet.absoluteFill,
          {
            alignItems: 'center',
            justifyContent: 'center',
            paddingBottom: placeholderBottomInset,
            backgroundColor: isPlaceholder ? COLORS.coral50 : loadingColor,
          },
        ]}
      >
        {view.kind === 'photo' ? (
          // 주소마다 Image를 새로 만들어, 앞 사진이 남거나 앞 주소의 늦은 콜백이 섞이지 않게 한다.
          <Image
            key={view.uri}
            source={{ uri: view.uri }}
            style={StyleSheet.absoluteFill}
            onLoad={() => onSettled?.(view.uri, true)}
            onError={() => {
              setFailedUri(view.uri);
              onSettled?.(view.uri, false);
            }}
            accessibilityIgnoresInvertColors
          />
        ) : null}
        {isPlaceholder ? (
          <Ionicons
            name={placePhotoIcon(category)}
            size={placePhotoIconSize(width, height)}
            color={COLORS.coral500}
          />
        ) : null}
      </View>
      {children?.(isPlaceholder)}
    </View>
  );
}
