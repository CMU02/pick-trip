import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef } from 'react';
import {
  StyleSheet,
  TextInput,
  type TextInputInstance,
  TouchableOpacity,
  View,
} from 'react-native';
import Animated, { Easing, useAnimatedStyle, withDelay, withTiming } from 'react-native-reanimated';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import { LIQUID_GLASS } from '../../services/liquidGlass';
import { GlassSurface } from '../atoms/GlassSurface';
import { ROUND_ICON_BUTTON_SIZE } from '../atoms/RoundIconButton';

interface HeaderSearchProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // 펼쳤을 때의 폭. 같은 줄의 다른 버튼을 가리지 않는 만큼만 늘어난다.
  expandedWidth: number;
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  onSubmit?: (query: string) => void;
}

const EXPAND_DURATION = 320;
// 시안의 cubic-bezier(0.22, 1, 0.36, 1)
const EXPAND_EASING = Easing.bezier(0.22, 1, 0.36, 1);

const Box = styled(Animated.View)`
  height: ${ROUND_ICON_BUTTON_SIZE}px;
  flex-direction: row;
  align-items: center;
  overflow: hidden;
  border-radius: ${ROUND_ICON_BUTTON_SIZE / 2}px;
  border-width: 1px;
  border-color: ${COLORS.roundButtonBorder};
`;

// 유리일 때는 테두리 대신 같은 두께의 패딩을 둬서 안쪽 버튼(38px) 위치를 대체 모양과 맞춘다.
const GLASS_BOX = { borderWidth: 0, padding: 1 } as const;
const OPEN_GLASS_TINT = 'rgba(255,255,255,0.76)';
// 닫기는 누르는 버튼이라 유리 위에서는 설계의 최소 글자색(ink700)으로 진하게 쓴다.
const CLOSE_ICON_COLOR = LIQUID_GLASS ? COLORS.ink700 : COLORS.ink500;

const IconButton = styled(TouchableOpacity)`
  width: ${ROUND_ICON_BUTTON_SIZE - 2}px;
  height: ${ROUND_ICON_BUTTON_SIZE - 2}px;
  align-items: center;
  justify-content: center;
`;

const CloseButton = styled(TouchableOpacity)`
  width: 34px;
  height: ${ROUND_ICON_BUTTON_SIZE - 2}px;
  align-items: center;
  justify-content: center;
`;

const InputSlot = styled(View)`
  flex: 1;
  min-width: 0;
`;

const SearchInput = styled(TextInput).attrs({
  placeholderTextColor: COLORS.ink500,
})`
  font-family: ${FONT.regular};
  font-size: 14px;
  color: ${COLORS.ink900};
  padding: 0;
`;

// 앱 바의 원형 검색 버튼. 누르면 왼쪽으로 펼쳐져 입력창이 되고, 닫기로 접힌다.
export function HeaderSearch({
  open,
  onOpenChange,
  expandedWidth,
  value,
  onChangeText,
  placeholder,
  onSubmit,
}: HeaderSearchProps) {
  const inputRef = useRef<TextInputInstance>(null);
  // 사용자가 버튼으로 펼쳤을 때만 키보드를 올린다. 다른 화면에서 검색어를 들고 펼친 채로
  // 들어온 경우에는 결과 목록을 가리지 않도록 포커스하지 않는다.
  const focusOnOpen = useRef(false);

  const boxStyle = useAnimatedStyle(() => ({
    width: withTiming(open ? expandedWidth : ROUND_ICON_BUTTON_SIZE, {
      duration: EXPAND_DURATION,
      easing: EXPAND_EASING,
    }),
  }));

  // 시안처럼 폭이 어느 정도 펼쳐진 뒤(120ms) 입력창이 나타난다.
  const inputStyle = useAnimatedStyle(() => ({
    opacity: open
      ? withDelay(120, withTiming(1, { duration: 160 }))
      : withTiming(0, { duration: 160 }),
  }));

  useEffect(() => {
    if (!open) {
      inputRef.current?.blur();
      return;
    }
    if (!focusOnOpen.current) return;
    focusOnOpen.current = false;
    // 폭이 어느 정도 펼쳐진 뒤 포커스해야 키보드가 올라오며 입력창이 튀지 않는다.
    const timer = setTimeout(() => inputRef.current?.focus(), 200);
    return () => clearTimeout(timer);
  }, [open]);

  const submit = () => {
    const query = value.trim();
    if (query) onSubmit?.(query);
  };

  const handlePressSearch = () => {
    if (!open) {
      focusOnOpen.current = true;
      onOpenChange(true);
      return;
    }
    if (value.trim() && onSubmit) submit();
    else inputRef.current?.focus();
  };

  const handleClose = () => {
    onChangeText('');
    onOpenChange(false);
  };

  return (
    <Box
      style={[
        boxStyle,
        LIQUID_GLASS
          ? GLASS_BOX
          : { backgroundColor: open ? COLORS.searchOpenBg : COLORS.roundButtonBg },
      ]}
    >
      {LIQUID_GLASS && (
        // 유리는 폭이 애니메이션되는 Box를 채우는 배경으로만 둔다. 누름 반응은 쓰지 않는다(열림에서는
        // 입력창이라서). 열리면 흰 틴트를 더해 입력 글자를 읽기 쉽게 한다.
        <GlassSurface
          radius={ROUND_ICON_BUTTON_SIZE / 2}
          tint={open ? OPEN_GLASS_TINT : undefined}
          style={StyleSheet.absoluteFill}
          fallbackStyle={null}
          pointerEvents="none"
        />
      )}
      <IconButton
        onPress={handlePressSearch}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel={open ? '검색' : '검색 열기'}
        accessibilityState={{ expanded: open }}
      >
        <Ionicons name="search-outline" size={19} color={COLORS.black} />
      </IconButton>
      <InputSlot
        pointerEvents={open ? 'auto' : 'none'}
        // 접힌 입력창은 스크린리더·외부 키보드가 잡지 못하게 한다(시안의 tabindex="-1").
        accessibilityElementsHidden={!open}
        importantForAccessibility={open ? 'auto' : 'no-hide-descendants'}
      >
        <Animated.View style={inputStyle}>
          <SearchInput
            ref={inputRef}
            editable={open}
            value={value}
            onChangeText={onChangeText}
            placeholder={placeholder}
            returnKeyType="search"
            onSubmitEditing={submit}
            accessibilityLabel="검색어"
          />
        </Animated.View>
      </InputSlot>
      {open && (
        <CloseButton
          onPress={handleClose}
          activeOpacity={0.7}
          accessibilityRole="button"
          accessibilityLabel="검색 닫기"
        >
          <Ionicons name="close" size={18} color={CLOSE_ICON_COLOR} />
        </CloseButton>
      )}
    </Box>
  );
}
