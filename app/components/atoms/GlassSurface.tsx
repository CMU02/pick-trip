import type { ReactNode } from 'react';
import {
  type ColorValue,
  type StyleProp,
  StyleSheet,
  View,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { NativeGlassView } from '../../services/liquidGlass';

export type GlassRadius =
  | number
  | { topLeft?: number; topRight?: number; bottomLeft?: number; bottomRight?: number };

export interface GlassSurfaceProps {
  radius: GlassRadius;
  glassStyle?: 'regular' | 'clear';
  tint?: ColorValue;
  // 마운트 뒤에 바꿔도 반영된다는 보장이 없어 고정값으로만 쓴다. 상태가 바뀌면 부품을 바꿔 끼운다.
  interactive?: boolean;
  // 크기·패딩·정렬처럼 표면 자체의 배치. 두 모양에서 같게 적용된다.
  style?: StyleProp<ViewStyle>;
  // 유리일 때만 쓰는 그림자. 유리 표면과 분리된 바깥 뷰에 둔다(같은 뷰에서 클리핑과 그림자가 충돌한다).
  shadowStyle?: StyleProp<ViewStyle>;
  // 유리일 때만 두르는 테두리 색. 흰 바탕 위의 흰 유리가 묻히지 않게 한다. 유리는 자기 테두리를 덮어 그려서
  // style의 border로는 보이지 않는다.
  outline?: ColorValue;
  // 유리를 쓸 수 없을 때(Android, iOS 26 미만) 지금 부품이 쓰던 바탕·테두리·그림자 그대로.
  fallbackStyle: StyleProp<ViewStyle>;
  children?: ReactNode;
  pointerEvents?: ViewProps['pointerEvents'];
}

export function radiusStyle(radius: GlassRadius): ViewStyle {
  if (typeof radius === 'number') return { borderRadius: radius };
  return {
    borderTopLeftRadius: radius.topLeft ?? 0,
    borderTopRightRadius: radius.topRight ?? 0,
    borderBottomLeftRadius: radius.bottomLeft ?? 0,
    borderBottomRightRadius: radius.bottomRight ?? 0,
  };
}

// 유리 바탕 하나. iOS 26+에서는 GlassView, 그 밖에서는 fallbackStyle을 입힌 View를 그린다.
export function GlassSurface({
  radius,
  glassStyle = 'regular',
  tint,
  interactive = false,
  style,
  shadowStyle,
  outline,
  fallbackStyle,
  children,
  pointerEvents,
}: GlassSurfaceProps) {
  const corners = radiusStyle(radius);

  if (!NativeGlassView) {
    return (
      <View style={[style, corners, fallbackStyle]} pointerEvents={pointerEvents}>
        {children}
      </View>
    );
  }

  const glass = (
    <NativeGlassView
      style={[style, corners]}
      glassEffectStyle={glassStyle}
      tintColor={tint}
      isInteractive={interactive}
      colorScheme="light"
      pointerEvents={pointerEvents}
    >
      {children}
      {outline && (
        <View
          style={[StyleSheet.absoluteFill, corners, { borderWidth: 1, borderColor: outline }]}
          pointerEvents="none"
        />
      )}
    </NativeGlassView>
  );

  if (!shadowStyle) return glass;
  return (
    <View style={[corners, shadowStyle]} pointerEvents="box-none">
      {glass}
    </View>
  );
}
