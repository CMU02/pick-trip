import { useIsFocused } from '@react-navigation/native';
import { StatusBar } from 'expo-status-bar';
import { Platform } from 'react-native';
import { IosStatusBarStyle } from './IosStatusBarStyle';

interface ScreenStatusBarProps {
  style: 'light' | 'dark';
}

// 이 부품을 그린 화면이 앞에 있는 동안만 상태 바 글자색을 정한다. 화면을 벗어나면 App.tsx의 기본값(dark)으로 돌아간다.
// 안드로이드에서 포커스마다 setStatusBarStyle을 부르면, 새 화면이 색을 정한 뒤에 가려지는 화면의 뒷정리가
// 실행되어 기본색으로 덮는다. StatusBar는 그려져 있는 것만 합쳐서 정하므로 순서와 상관없다.
export function ScreenStatusBar({ style }: ScreenStatusBarProps) {
  const isFocused = useIsFocused();
  if (Platform.OS === 'ios') return <IosStatusBarStyle style={style} />;
  return isFocused ? <StatusBar style={style} /> : null;
}
