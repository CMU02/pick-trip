import { useEffect, useState } from 'react';
import { ActivityIndicator, type StyleProp, View, type ViewStyle } from 'react-native';
import { COLORS } from '../../constants/colors';
import { appleAuth, isAppleLoginAvailable } from '../../services/appleAuth';

interface AppleLoginButtonProps {
  loading: boolean;
  cornerRadius: number;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}

// 옆의 카카오·Google 버튼과 같은 높이
const HEIGHT = 52;

// 화면을 열자마자 보이도록 앱을 켤 때 한 번만 확인해 둔다.
let available = false;
const checked = isAppleLoginAvailable().then((result) => {
  available = result;
});

// 로고·글자·화면 읽기 문구는 Apple이 그리는 것을 그대로 쓴다. 버튼 위에 무엇을 겹치거나 흐리게 하는 것도
// Apple 규칙에 어긋나므로, 진행 중에는 버튼을 빼고 같은 크기의 자리를 보인다.
// https://developer.apple.com/design/human-interface-guidelines/sign-in-with-apple
export function AppleLoginButton({ loading, cornerRadius, onPress, style }: AppleLoginButtonProps) {
  const [visible, setVisible] = useState(available);
  useEffect(() => {
    void checked.then(() => setVisible(available));
  }, []);

  if (!appleAuth || !visible) return null;
  if (loading) {
    return (
      <View
        accessible
        accessibilityLabel="Apple로 로그인하는 중"
        style={[
          {
            height: HEIGHT,
            borderRadius: cornerRadius,
            backgroundColor: COLORS.black,
            justifyContent: 'center',
          },
          style,
        ]}
      >
        <ActivityIndicator color={COLORS.white} />
      </View>
    );
  }
  const {
    AppleAuthenticationButton,
    AppleAuthenticationButtonType,
    AppleAuthenticationButtonStyle,
  } = appleAuth;
  // 모서리를 높이의 1/3보다 둥글게 주면 iOS가 버튼을 5%쯤 낮게 그려 옆 버튼보다 작아진다.
  // 그래서 각진 버튼을 받아 바깥에서 둥글게 자른다.
  return (
    <View style={[{ height: HEIGHT, borderRadius: cornerRadius, overflow: 'hidden' }, style]}>
      <AppleAuthenticationButton
        buttonType={AppleAuthenticationButtonType.SIGN_IN}
        buttonStyle={AppleAuthenticationButtonStyle.BLACK}
        cornerRadius={0}
        onPress={onPress}
        style={{ flex: 1 }}
      />
    </View>
  );
}
