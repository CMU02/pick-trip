import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { TAB_BAR_HEIGHT } from '../../constants/layout';
import { FONT } from '../../constants/typography';
import { type TabKey, tabBarIcon } from '../../utils/tabBarLayout';

// Android 전용 Material 3 하단 내비게이션 바.
// 폭 전체를 쓰고 화면 바닥(시스템 버튼 영역 바로 위)에 붙는다. 시스템 버튼 영역도 같은 바탕이라
// (MainTabNavigator의 ScreenContainer) 둘이 한 덩어리로 보인다.
// 고른 탭은 아이콘 뒤 64×32 알약(코랄 50) + 속이 찬 코랄 아이콘 + 굵은 코랄 글자다.

const TABS: { key: TabKey; label: string }[] = [
  { key: 'home', label: '홈' },
  { key: 'explore', label: '탐색' },
  { key: 'basket', label: '바구니' },
  { key: 'profile', label: '내 정보' },
];

const INDICATOR_WIDTH = 64;
const INDICATOR_HEIGHT = 32;
const FADE_DURATION = 200;

const Dock = styled(View)`
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: ${TAB_BAR_HEIGHT}px;
  flex-direction: row;
  background-color: ${COLORS.navBarBg};
`;

// 위 여백을 바가 아니라 버튼에 둬서, 바 80 높이 전체가 눌린다.
const TabButton = styled(Pressable)`
  flex: 1;
  padding-top: 12px;
  align-items: center;
  gap: 4px;
`;

const Indicator = styled(View)`
  width: ${INDICATOR_WIDTH}px;
  height: ${INDICATOR_HEIGHT}px;
  border-radius: ${INDICATOR_HEIGHT / 2}px;
  align-items: center;
  justify-content: center;
  overflow: hidden;
`;

// 고른 탭 알약은 따로 깔고 opacity만 바꾼다(배경색 보간은 플랫폼별로 불안정하다).
const ActiveFill = styled(Animated.View)`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: ${COLORS.coral50};
`;

// Material 누름 상태층: 탭 어디를 눌러도 알약 자리에 옅은 회색이 깔린다.
const PressedFill = styled(View)`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background-color: ${COLORS.pressOverlay};
`;

// 아이콘 가운데에서 오른쪽으로 걸치는 개수 배지. 테두리는 바 바탕색으로 잘라 보이게 한다.
const CountBadge = styled(View)`
  position: absolute;
  top: -1px;
  left: ${INDICATOR_WIDTH / 2 + 2}px;
  min-width: 18px;
  height: 18px;
  padding-horizontal: 4px;
  border-radius: 9px;
  border-width: 2px;
  border-color: ${COLORS.navBarBg};
  background-color: ${COLORS.coral500};
  align-items: center;
  justify-content: center;
`;

const CountBadgeLabel = styled(Text)`
  font-size: 10px;
  line-height: 13px;
  font-family: ${FONT.bold};
  color: ${COLORS.white};
`;

const Label = styled(Text)<{ $active: boolean }>`
  font-size: 12px;
  line-height: 16px;
  font-family: ${({ $active }) => ($active ? FONT.bold : FONT.medium)};
  color: ${({ $active }) => ($active ? COLORS.coral500 : COLORS.ink700)};
`;

interface TabItemProps {
  tabKey: TabKey;
  label: string;
  active: boolean;
  badgeCount: number;
  onPress: () => void;
}

function TabItem({ tabKey, label, active, badgeCount, onPress }: TabItemProps) {
  const activeStyle = useAnimatedStyle(() => ({
    opacity: withTiming(active ? 1 : 0, { duration: FADE_DURATION }),
  }));

  return (
    <TabButton
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={badgeCount > 0 ? `${label}, ${badgeCount}곳 담김` : label}
    >
      {({ pressed }) => (
        <>
          <View>
            <Indicator>
              <ActiveFill style={activeStyle} />
              {pressed && <PressedFill />}
              <Ionicons
                name={tabBarIcon(tabKey, active, 'android')}
                size={24}
                color={active ? COLORS.coral500 : COLORS.ink700}
              />
            </Indicator>
            {badgeCount > 0 && (
              <CountBadge>
                {/* 배지는 높이 18 고정이라 큰 글씨 설정에서도 키우지 않는다(숫자는 라벨이 읽어 준다). */}
                <CountBadgeLabel allowFontScaling={false}>{badgeCount}</CountBadgeLabel>
              </CountBadge>
            )}
          </View>
          {/* 바 높이가 80으로 정해져 있어 큰 글씨 설정에서 1.3배까지만 키운다. */}
          <Label $active={active} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {label}
          </Label>
        </>
      )}
    </TabButton>
  );
}

interface MaterialTabBarProps {
  active: TabKey;
  onChange: (key: TabKey) => void;
  basketCount: number;
}

export function MaterialTabBar({ active, onChange, basketCount }: MaterialTabBarProps) {
  return (
    <Dock accessibilityRole="tablist">
      {TABS.map((tab) => (
        <TabItem
          key={tab.key}
          tabKey={tab.key}
          label={tab.label}
          active={active === tab.key}
          badgeCount={tab.key === 'basket' ? basketCount : 0}
          onPress={() => onChange(tab.key)}
        />
      ))}
    </Dock>
  );
}
