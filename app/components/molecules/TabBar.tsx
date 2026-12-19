import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, TouchableOpacity, View } from 'react-native';
import Animated, { useAnimatedStyle, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { TAB_BAR_BOTTOM, TAB_BAR_HEIGHT } from '../../constants/layout';
import { FONT } from '../../constants/typography';
import { LIQUID_GLASS } from '../../services/liquidGlass';
import type { IoniconName } from '../../types/icon';
import { glassTabBarBottom } from '../../utils/glassLayout';
import { GlassSurface } from '../atoms/GlassSurface';

export type TabKey = 'home' | 'explore' | 'basket' | 'profile';

interface Tab {
  key: TabKey;
  label: string;
  icon: IoniconName;
}

// 시안은 활성·비활성 모두 같은 선 아이콘을 쓰고 색과 알약 배경으로만 구분한다.
const TABS: Tab[] = [
  { key: 'home', label: '홈', icon: 'home-outline' },
  { key: 'explore', label: '탐색', icon: 'search-outline' },
  { key: 'basket', label: '바구니', icon: 'basket-outline' },
  { key: 'profile', label: '내 정보', icon: 'person-outline' },
];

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

const Bar = styled(View)`
  height: ${TAB_BAR_HEIGHT}px;
  flex-direction: row;
  align-items: center;
  gap: 8px;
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

const TabButton = styled(TouchableOpacity)<{ $active: boolean }>`
  height: 49px;
  padding-horizontal: ${({ $active }) => ($active ? 18 : 16)}px;
  align-items: center;
  justify-content: center;
  gap: 3px;
  border-radius: 26px;
`;

// 유리일 때의 탭 버튼. 누름에 투명도를 쓰면 유리 위 알약과 글자가 흐려져서 쓰지 않는다.
const GlassTabButton = styled(Pressable)<{ $active: boolean }>`
  height: 49px;
  padding-horizontal: ${({ $active }) => ($active ? 18 : 16)}px;
  align-items: center;
  justify-content: center;
  gap: 3px;
  border-radius: 26px;
`;

// 유리 캡슐의 배치. 테두리·바탕·그림자는 유리가 대신한다. 테두리 1px만큼 안쪽 여백을 늘려 높이를 맞춘다.
const GLASS_BAR = {
  height: TAB_BAR_HEIGHT,
  flexDirection: 'row',
  alignItems: 'center',
  gap: 8,
  padding: 7,
} as const;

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

// 유리 위 글자는 배경이 비쳐 옅어 보이므로 비활성도 ink700으로 진하게 쓴다.
const INACTIVE_COLOR = LIQUID_GLASS ? COLORS.ink700 : COLORS.ink500;

const Label = styled(Text)<{ $active: boolean }>`
  font-size: 10px;
  line-height: 12px;
  font-family: ${FONT.medium};
  color: ${({ $active }) => ($active ? COLORS.coral500 : INACTIVE_COLOR)};
`;

interface TabItemProps {
  tab: Tab;
  active: boolean;
  badgeCount: number;
  onPress: () => void;
}

function TabItem({ tab, active, badgeCount, onPress }: TabItemProps) {
  const pillStyle = useAnimatedStyle(() => ({
    opacity: withTiming(active ? 1 : 0, { duration: FADE_DURATION }),
  }));

  const content = (
    <>
      <ActivePill style={pillStyle} />
      <IconWrapper>
        <Ionicons name={tab.icon} size={20} color={active ? COLORS.coral500 : INACTIVE_COLOR} />
        {badgeCount > 0 && (
          <CountBadge>
            <CountBadgeLabel>{badgeCount}</CountBadgeLabel>
          </CountBadge>
        )}
      </IconWrapper>
      <Label $active={active} numberOfLines={1}>
        {tab.label}
      </Label>
    </>
  );
  const a11y = {
    accessibilityRole: 'tab',
    accessibilityState: { selected: active },
    accessibilityLabel: badgeCount > 0 ? `${tab.label}, ${badgeCount}곳 담김` : tab.label,
  } as const;

  if (LIQUID_GLASS) {
    return (
      <GlassTabButton $active={active} onPress={onPress} {...a11y}>
        {content}
      </GlassTabButton>
    );
  }
  return (
    <TabButton $active={active} onPress={onPress} activeOpacity={0.7} {...a11y}>
      {content}
    </TabButton>
  );
}

export function TabBar({ active, onChange, basketCount }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const items = TABS.map((tab) => (
    <TabItem
      key={tab.key}
      tab={tab}
      active={active === tab.key}
      badgeCount={tab.key === 'basket' ? basketCount : 0}
      onPress={() => onChange(tab.key)}
    />
  ));

  if (LIQUID_GLASS) {
    // 유리일 때는 탭 화면이 아래 안전 영역까지 그려지므로, 홈 인디케이터 위로 직접 띄운다.
    return (
      <Dock
        pointerEvents="box-none"
        style={{ bottom: glassTabBarBottom(insets.bottom, TAB_BAR_BOTTOM) }}
      >
        <View accessibilityRole="tablist">
          <GlassSurface radius={34} style={GLASS_BAR} fallbackStyle={null}>
            {items}
          </GlassSurface>
        </View>
      </Dock>
    );
  }

  return (
    <Dock pointerEvents="box-none">
      <Bar accessibilityRole="tablist">{items}</Bar>
    </Dock>
  );
}
