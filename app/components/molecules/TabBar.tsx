import { Ionicons } from '@expo/vector-icons';
import { Platform, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { TAB_BAR_BOTTOM, TAB_BAR_HEIGHT } from '../../constants/layout';
import { FONT } from '../../constants/typography';
import {
  CAPSULE_MAX_FONT_SCALE,
  capsuleSpacing,
  TABS,
  type TabKey,
  tabBarIcon,
} from '../../utils/tabBarLayout';
import { MaterialTabBar } from './MaterialTabBar';

export type { TabKey };

type Tab = (typeof TABS)[number];

// 시안은 활성·비활성 모두 같은 선 아이콘을 쓰고 색과 알약 배경으로만 구분한다.
const FADE_DURATION = 200;

interface TabBarProps {
  active: TabKey;
  onChange: (key: TabKey) => void;
  basketCount: number;
}

// 흐름에서 빠져 콘텐츠 위에 뜬다. 스크롤하면 콘텐츠가 캡슐 뒤로 지나간다.
// 가려지는 만큼의 여백은 각 화면이 constants/layout.ts 값으로 확보한다.
// 캡슐은 화면 폭을 채우지 않고 탭 내용만큼만 차지하며 가운데에 놓인다.
const Dock = styled(View)`
  position: absolute;
  left: 0;
  right: 0;
  bottom: ${TAB_BAR_BOTTOM}px;
  align-items: center;
`;

const Bar = styled(View)<{ $gap: number }>`
  height: ${TAB_BAR_HEIGHT}px;
  flex-direction: row;
  align-items: center;
  gap: ${({ $gap }) => $gap}px;
  padding: 6px;
  border-radius: 34px;
  border-width: 1px;
  border-color: ${COLORS.white};
  background-color: ${COLORS.tabBarBg};
  shadow-color: #000;
  shadow-opacity: 0.1;
  shadow-radius: 14px;
  shadow-offset: 0px 8px;
  elevation: 8;
`;

const TabButton = styled(TouchableOpacity)<{ $padding: number }>`
  height: 49px;
  padding-horizontal: ${({ $padding }) => $padding}px;
  align-items: center;
  justify-content: center;
  gap: 3px;
  border-radius: 26px;
`;

// 배경색을 transparent ↔ rgba로 보간하면 플랫폼별로 불안정해서,
// 알약을 따로 깔고 opacity만 애니메이션한다.
const ActivePill = styled(Animated.View)`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  border-radius: 26px;
  background-color: ${COLORS.tabActiveBg};
`;

const IconWrapper = styled(View)`
  position: relative;
`;

// 아이콘 가운데에서 오른쪽으로 3px 떨어진 곳에서 시작해 아이콘 위로 걸친다.
const CountBadge = styled(View)`
  position: absolute;
  top: -5px;
  left: 13px;
  min-width: 18px;
  height: 18px;
  padding-horizontal: 4px;
  border-radius: 9px;
  border-width: 2px;
  border-color: ${COLORS.white};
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
  font-size: 10px;
  line-height: 12px;
  font-family: ${FONT.medium};
  color: ${({ $active }) => ($active ? COLORS.coral500 : COLORS.ink500)};
`;

interface TabItemProps {
  tab: Tab;
  active: boolean;
  badgeCount: number;
  padding: number;
  onPress: () => void;
}

function TabItem({ tab, active, badgeCount, padding, onPress }: TabItemProps) {
  const pillStyle = useAnimatedStyle(() => ({
    opacity: withTiming(active ? 1 : 0, { duration: FADE_DURATION }),
  }));

  return (
    <TabButton
      $padding={padding}
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      accessibilityLabel={badgeCount > 0 ? `${tab.label}, ${badgeCount}곳 담김` : tab.label}
    >
      <ActivePill style={pillStyle} />
      <IconWrapper>
        <Ionicons
          name={tabBarIcon(tab.key, active, 'ios')}
          size={20}
          color={active ? COLORS.coral500 : COLORS.ink500}
        />
        {badgeCount > 0 && (
          <CountBadge>
            {/* 배지는 높이 18 고정이라 큰 글씨 설정에서도 키우지 않는다(숫자는 라벨이 읽어 준다). */}
            <CountBadgeLabel allowFontScaling={false}>{badgeCount}</CountBadgeLabel>
          </CountBadge>
        )}
      </IconWrapper>
      <Label $active={active} numberOfLines={1} maxFontSizeMultiplier={CAPSULE_MAX_FONT_SCALE}>
        {tab.label}
      </Label>
    </TabButton>
  );
}

// iOS(26 미만)는 떠 있는 캡슐, Android는 Material 3 하단 내비게이션 바를 그린다.
export function TabBar({ active, onChange, basketCount }: TabBarProps) {
  const spacing = capsuleSpacing(useWindowDimensions().width);
  if (Platform.OS === 'android') {
    return <MaterialTabBar active={active} onChange={onChange} basketCount={basketCount} />;
  }
  return (
    <Dock pointerEvents="box-none">
      <Bar $gap={spacing.gap} accessibilityRole="tablist">
        {TABS.map((tab) => (
          <TabItem
            key={tab.key}
            tab={tab}
            active={active === tab.key}
            badgeCount={tab.key === 'basket' ? basketCount : 0}
            padding={active === tab.key ? spacing.activePadding : spacing.padding}
            onPress={() => onChange(tab.key)}
          />
        ))}
      </Bar>
    </Dock>
  );
}
