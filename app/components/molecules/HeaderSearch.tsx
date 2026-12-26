import { Ionicons } from '@expo/vector-icons';
import { type ReactElement, useEffect, useRef, useState } from 'react';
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
import { useHideWhileSearching } from '../../hooks/useHideWhileSearching';
import { LIQUID_GLASS } from '../../services/liquidGlass';
import {
  changeSearchMotion,
  headerSearchControls,
  initialSearchMotion,
  SEARCH_EXPAND_MS,
  searchSettleDelay,
} from '../../utils/headerSearchMotion';
import { GlassSurface } from '../atoms/GlassSurface';
import { ROUND_ICON_BUTTON_SIZE } from '../atoms/RoundIconButton';

interface HeaderSearchProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // 펼쳤을 때의 폭. 앱 바 양쪽 여백을 뺀 전체 폭이다.
  expandedWidth: number;
  // 검색 오른쪽의 원형 버튼들. 펼치면 검색이 그 자리까지 덮고 버튼은 숨는다.
  sideButtons?: ReactElement[];
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  onSubmit?: (query: string) => void;
}

// 시안의 cubic-bezier(0.22, 1, 0.36, 1)
const EXPAND_EASING = Easing.bezier(0.22, 1, 0.36, 1);
const BUTTON_GAP = 8;
const CLOSE_TOUCH_SIZE = 44;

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

// 닫기는 Box 안(overflow hidden, 40px)에서는 누르는 영역이 잘려서, Box 위에 겹쳐 둔다.
const CloseSlot = styled(Animated.View)`
  position: absolute;
  right: 1px;
  top: ${(ROUND_ICON_BUTTON_SIZE - CLOSE_TOUCH_SIZE) / 2}px;
`;

const CloseButton = styled(TouchableOpacity)`
  width: ${CLOSE_TOUCH_SIZE}px;
  height: ${CLOSE_TOUCH_SIZE}px;
  align-items: center;
  justify-content: center;
`;

// 겹친 닫기 버튼 밑으로 입력 글자가 들어가지 않게 비워 두는 자리.
const CloseSpace = styled(View)`
  width: ${CLOSE_TOUCH_SIZE}px;
`;

// 숨은 버튼보다 위에 그려야 펼치고 접는 동안 버튼이 검색창을 덮지 않는다.
const SearchSlot = styled(Animated.View)`
  z-index: 1;
`;

// 흐름에서 빼 두어야 검색이 펼쳐질 때 행을 밀어내지 않는다.
const SideButtons = styled(Animated.View)`
  position: absolute;
  right: 0;
  top: 0;
  flex-direction: row;
  align-items: center;
  gap: ${BUTTON_GAP}px;
`;

const REMOVED = { display: 'none' } as const;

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
  sideButtons,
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
      duration: SEARCH_EXPAND_MS,
      easing: EXPAND_EASING,
    }),
  }));

  // 접혔을 때 버튼 자리만큼 왼쪽에 있다가, 펼치면 폭과 함께 오른쪽 여백까지 간다.
  const reservedWidth = (sideButtons?.length ?? 0) * (ROUND_ICON_BUTTON_SIZE + BUTTON_GAP);
  const slotStyle = useAnimatedStyle(() => ({
    marginRight: withTiming(open ? 0 : reservedWidth, {
      duration: SEARCH_EXPAND_MS,
      easing: EXPAND_EASING,
    }),
  }));
  const { style: sideButtonsStyle, a11yProps: sideButtonsA11y } = useHideWhileSearching(open);
  // 바뀐 open을 effect에서 반영하면 그 사이 한 번은 눌리는 채로 그려져서, 그리는 중에 맞춘다.
  const [motion, setMotion] = useState(() => initialSearchMotion(open));
  const nextMotion = changeSearchMotion(motion, open);
  if (nextMotion !== motion) setMotion(nextMotion);
  useEffect(() => {
    const delay = searchSettleDelay(motion);
    if (delay === null) return;
    // 그사이 방향이 바뀌었으면 지난 타이머가 새 상태를 덮지 않는다.
    const settle = () => setMotion((now) => (now === motion ? { ...motion, settled: true } : now));
    const timer = setTimeout(settle, delay);
    return () => clearTimeout(timer);
  }, [motion]);
  const { closeTouchable, sideButtonsTouchable, sideButtonsRemoved } =
    headerSearchControls(nextMotion);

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
    <>
      <SearchSlot style={slotStyle}>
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
          {open && <CloseSpace />}
        </Box>
        {open && (
          // 입력창과 같이 늦게 나타난다. 처음부터 보이면 아직 좁은 검색창의 돋보기를 덮는다.
          <CloseSlot style={inputStyle} pointerEvents={closeTouchable ? 'auto' : 'none'}>
            <CloseButton
              onPress={handleClose}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="검색 닫기"
            >
              <Ionicons name="close" size={18} color={CLOSE_ICON_COLOR} />
            </CloseButton>
          </CloseSlot>
        )}
      </SearchSlot>
      {sideButtons && (
        <SideButtons
          style={[sideButtonsStyle, sideButtonsRemoved && REMOVED]}
          pointerEvents={sideButtonsTouchable ? 'auto' : 'none'}
          {...sideButtonsA11y}
        >
          {sideButtons}
        </SideButtons>
      )}
    </>
  );
}
