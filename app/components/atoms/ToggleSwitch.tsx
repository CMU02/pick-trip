import { useEffect } from 'react';
import { Platform, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { COLORS } from '../../constants/colors';
import { PROFILE_COLORS } from '../../constants/profileTheme';

interface ToggleSwitchProps {
  value: boolean;
}

const IS_ANDROID = Platform.OS === 'android';

// iOS는 시안의 둥근 스위치(46×28, 손잡이 22), Android는 Material 3 스위치(52×32)를 그린다.
// Android는 꺼지면 흰 바탕에 회색 테두리·작은 손잡이, 켜지면 브랜드색 바탕에 큰 흰 손잡이다.
const TRACK_WIDTH = IS_ANDROID ? 52 : 46;
const TRACK_HEIGHT = IS_ANDROID ? 32 : 28;
const KNOB_OFF = IS_ANDROID ? 16 : 22;
const KNOB_ON = IS_ANDROID ? 24 : 22;
// 손잡이 왼쪽 위치(꺼짐 → 켜짐)
const KNOB_LEFT_OFF = IS_ANDROID ? 8 : 3;
const KNOB_LEFT_ON = IS_ANDROID ? 24 : 21;

// 눌림 처리는 감싸는 줄(메뉴 항목)이 맡는다. 이 컴포넌트는 상태만 그린다.
export function ToggleSwitch({ value }: ToggleSwitchProps) {
  const progress = useSharedValue(value ? 1 : 0);

  useEffect(() => {
    progress.value = withTiming(value ? 1 : 0, {
      duration: 220,
      easing: Easing.bezier(0.22, 1, 0.36, 1),
    });
  }, [value, progress]);

  const trackStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      progress.value,
      [0, 1],
      [IS_ANDROID ? COLORS.white : PROFILE_COLORS.switchOff, COLORS.coral500],
    ),
    borderColor: interpolateColor(
      progress.value,
      [0, 1],
      [IS_ANDROID ? PROFILE_COLORS.switchOffAndroid : PROFILE_COLORS.switchOff, COLORS.coral500],
    ),
  }));

  const knobStyle = useAnimatedStyle(() => {
    const size = interpolate(progress.value, [0, 1], [KNOB_OFF, KNOB_ON]);
    return {
      width: size,
      height: size,
      borderRadius: size / 2,
      top: (TRACK_HEIGHT - size) / 2,
      left: interpolate(progress.value, [0, 1], [KNOB_LEFT_OFF, KNOB_LEFT_ON]),
      backgroundColor: IS_ANDROID
        ? interpolateColor(progress.value, [0, 1], [PROFILE_COLORS.switchOffAndroid, COLORS.white])
        : COLORS.white,
    };
  });

  return (
    <View pointerEvents="none">
      <Animated.View
        style={[
          {
            width: TRACK_WIDTH,
            height: TRACK_HEIGHT,
            borderRadius: TRACK_HEIGHT / 2,
            // Android 꺼짐 상태의 회색 테두리. 켜지면 테두리도 바탕색과 같아져 보이지 않는다.
            borderWidth: IS_ANDROID ? 2 : 0,
          },
          trackStyle,
        ]}
      >
        <Animated.View
          style={[
            // absolute 위치는 테두리 안쪽부터 재므로, 테두리만큼 당겨 트랙 바깥 기준 좌표를 맞춘다.
            {
              position: 'absolute',
              marginLeft: IS_ANDROID ? -2 : 0,
              marginTop: IS_ANDROID ? -2 : 0,
            },
            !IS_ANDROID && {
              shadowColor: '#000000',
              shadowOpacity: 0.2,
              shadowRadius: 1.5,
              shadowOffset: { width: 0, height: 1 },
            },
            knobStyle,
          ]}
        />
      </Animated.View>
    </View>
  );
}
