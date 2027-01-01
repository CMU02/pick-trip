import { Platform } from 'react-native';
import { Screen, ScreenContainer } from 'react-native-screens';

interface IosStatusBarStyleProps {
  style: 'light' | 'dark';
}

// 아이폰에서 이 부품을 그린 화면의 상태 바 글자색을 정한다.
// react-native-screens가 상태 바 색을 지금 화면의 네이티브 Screen에게 묻게 바꿔 두어서, 아이폰에서는
// setStatusBarStyle이 무시된다. JS 스택은 Screen에 색을 넘기지 않으므로, 색을 아는 빈 Screen을 화면 안에
// 하나 넣어 대신 답하게 한다. 이 화면을 벗어나면 저절로 원래 색(어두운 글자)으로 돌아간다.
// 안드로이드는 expo-status-bar의 StatusBar를 쓴다.
export function IosStatusBarStyle({ style }: IosStatusBarStyleProps) {
  if (Platform.OS !== 'ios') return null;
  return (
    <ScreenContainer style={EMPTY} pointerEvents="none">
      <Screen activityState={2} statusBarStyle={style} />
    </ScreenContainer>
  );
}

const EMPTY = { position: 'absolute', width: 0, height: 0 } as const;
