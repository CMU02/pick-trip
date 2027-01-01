import { Ionicons } from '@expo/vector-icons';
import { Children, Fragment, type ReactNode } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { PROFILE_CARD_RADIUS, PROFILE_COLORS } from '../../constants/profileTheme';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import { ToggleSwitch } from '../atoms/ToggleSwitch';

// 내 정보 "설정"의 둥근 목록. 항목 사이에 얇은 선을 넣는다.
const Group = styled(View)<{ $spaced: boolean }>`
  border-width: 1px;
  border-color: ${COLORS.lineCard};
  border-radius: ${PROFILE_CARD_RADIUS}px;
  overflow: hidden;
  margin-top: ${({ $spaced }) => ($spaced ? 10 : 0)}px;
`;

const Divider = styled(View)`
  height: 1px;
  background-color: ${COLORS.lineCard};
`;

const IS_ANDROID = Platform.OS === 'android';

// Android는 줄 전체에 Material 물결을 그린다. 줄 바탕이 불투명해서 앞쪽(foreground)에 그려야 보인다.
// 둥근 목록 모서리는 Group의 overflow: hidden이 잘라 준다.
const ANDROID_ROW_RIPPLE = IS_ANDROID
  ? { color: COLORS.pressOverlay, foreground: true }
  : undefined;

// iOS는 눌린 동안만 배경을 시안 .menu-item:active(#fafafa)로 바꾼다. 글자·스위치는 흐리게 하지 않는다.
// Android는 물결이 눌림을 알리므로 배경을 바꾸지 않는다.
const Row = styled(View)<{ $tall: boolean; $pressed: boolean }>`
  min-height: ${({ $tall }) => ($tall ? 64 : 54)}px;
  padding: 0 14px;
  flex-direction: row;
  align-items: center;
  gap: 12px;
  background-color: ${({ $pressed }) =>
    $pressed && !IS_ANDROID ? PROFILE_COLORS.rowPressed : COLORS.white};
`;

const Body = styled(View)`
  flex: 1;
  min-width: 0;
`;

const Label = styled(Text)<{ $muted: boolean }>`
  font-family: ${FONT.medium};
  font-size: ${({ $muted }) => ($muted ? 14 : 15)}px;
  line-height: 21px;
  color: ${({ $muted }) => ($muted ? COLORS.ink500 : COLORS.ink900)};
`;

const Meta = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 17px;
  color: ${COLORS.ink500};
`;

interface ProfileMenuGroupProps {
  children: ReactNode;
  // 앞 목록과 띄울지(시안 .menu + .menu)
  spaced?: boolean;
}

export function ProfileMenuGroup({ children, spaced = false }: ProfileMenuGroupProps) {
  const items = Children.toArray(children);
  return (
    <Group $spaced={spaced}>
      {items.map((child, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 고정된 메뉴 항목이라 순서가 바뀌지 않는다
        <Fragment key={index}>
          {index > 0 && <Divider />}
          {child}
        </Fragment>
      ))}
    </Group>
  );
}

interface ProfileMenuItemProps {
  label: string;
  onPress: () => void;
  meta?: string;
  // 오른쪽 화살표(다른 화면으로 이동하는 항목). Android 설정 목록처럼 Android에서는 그리지 않는다.
  chevron?: boolean;
  // 회원 탈퇴처럼 한 단계 흐리게 보이는 항목
  muted?: boolean;
}

export function ProfileMenuItem({
  label,
  onPress,
  meta,
  chevron = false,
  muted = false,
}: ProfileMenuItemProps) {
  return (
    <Pressable
      onPress={onPress}
      android_ripple={ANDROID_ROW_RIPPLE}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {({ pressed }) => (
        <Row $tall={Boolean(meta)} $pressed={pressed}>
          <Body>
            <Label $muted={muted}>{label}</Label>
            {meta && <Meta>{meta}</Meta>}
          </Body>
          {chevron && !IS_ANDROID && (
            <Ionicons name="chevron-forward" size={18} color={PROFILE_COLORS.chevron} />
          )}
        </Row>
      )}
    </Pressable>
  );
}

interface ProfileMenuSwitchItemProps {
  label: string;
  meta?: string;
  value: boolean;
  onChange: (next: boolean) => void;
}

// 줄 전체가 스위치다. 눌린 값은 onChange로 넘기고, 실제 켜짐 여부는 value가 정한다
// (권한 거부 등으로 바뀌지 않을 수 있어서).
export function ProfileMenuSwitchItem({
  label,
  meta,
  value,
  onChange,
}: ProfileMenuSwitchItemProps) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      android_ripple={ANDROID_ROW_RIPPLE}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={meta}
      accessibilityState={{ checked: value }}
    >
      {({ pressed }) => (
        <Row $tall={Boolean(meta)} $pressed={pressed}>
          <Body>
            <Label $muted={false}>{label}</Label>
            {meta && <Meta>{meta}</Meta>}
          </Body>
          <ToggleSwitch value={value} />
        </Row>
      )}
    </Pressable>
  );
}
