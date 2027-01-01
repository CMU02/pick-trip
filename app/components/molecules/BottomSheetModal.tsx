import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  ScrollView,
  type ScrollViewInstance,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  SafeAreaProvider,
  useSafeAreaFrame,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import { useKeyboardHeight } from '../../hooks/useKeyboardHeight';
import { sheetBottomPadding } from '../../utils/bottomInsetPadding';
import { keyboardLift } from '../../utils/keyboardLift';

interface BottomSheetModalProps {
  visible: boolean;
  title: string;
  // 바깥 누르기·Android 뒤로 가기
  onClose: () => void;
  // 내용이 길거나 글씨가 크면 이 부분만 넘겨 보고, footer(버튼)는 늘 보인다.
  children: ReactNode;
  footer: ReactNode;
  // 창 전체를 덮는 화면(방침 등). 아래 창은 지우지 않고 그대로 둔다.
  cover?: ReactNode;
  // 입력칸이 있는 창. 키보드가 뜨면 창을 그 위로 올린다.
  followKeyboard?: boolean;
}

const Overlay = styled(View)`
  flex: 1;
  justify-content: flex-end;
  background-color: rgba(0, 0, 0, 0.4);
`;

const Backdrop = styled(TouchableOpacity)`
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
`;

const Sheet = styled(View)`
  flex-shrink: 1;
  border-top-left-radius: 22px;
  border-top-right-radius: 22px;
  padding: 22px 20px 0;
  background-color: ${COLORS.white};
`;

const Body = styled(ScrollView)`
  flex-grow: 0;
  flex-shrink: 1;
`;

const Title = styled(Text).attrs(WORD_WRAP)`
  margin-bottom: 6px;
  font-family: ${FONT.bold};
  font-size: 18px;
  line-height: 26px;
  color: ${COLORS.ink900};
`;

// 상태 표시줄은 덮지 않는다. 창이 떠 있는 동안 그 글자가 흰색이라 흰 바탕에서는 보이지 않는다.
const Cover = styled(View)`
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  border-top-left-radius: 22px;
  border-top-right-radius: 22px;
  overflow: hidden;
  background-color: ${COLORS.white};
`;

const Buttons = styled(View)`
  flex-direction: row;
  gap: 8px;
  margin-top: 14px;
`;

const Button = styled(TouchableOpacity)<{ $primary: boolean; $off: boolean }>`
  flex: 1;
  min-height: 48px;
  padding: 8px;
  border-radius: 12px;
  align-items: center;
  justify-content: center;
  border-width: 1px;
  border-color: ${({ $primary, $off }) => ($primary && !$off ? COLORS.coral600 : COLORS.gray200)};
  background-color: ${({ $primary, $off }) =>
    $primary ? ($off ? COLORS.gray200 : COLORS.coral600) : COLORS.white};
`;

const ButtonLabel = styled(Text)<{ $primary: boolean; $off: boolean }>`
  text-align: center;
  font-family: ${FONT.semibold};
  font-size: 15px;
  color: ${({ $primary, $off }) => ($off ? SHEET_MUTED : $primary ? COLORS.white : COLORS.gray700)};
`;

// 꺼진 버튼의 글자. 회색 바탕 위에서도 읽히는 색이다.
const SHEET_MUTED = '#767676';
const LIFTED_BOTTOM = 12;

interface SheetButtonsProps {
  cancelLabel: string;
  confirmLabel: string;
  cancelDisabled?: boolean;
  confirmDisabled?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function SheetButtons({
  cancelLabel,
  confirmLabel,
  cancelDisabled = false,
  confirmDisabled = false,
  onCancel,
  onConfirm,
}: SheetButtonsProps) {
  const button = (label: string, primary: boolean, disabled: boolean, onPress: () => void) => (
    <Button
      $primary={primary}
      $off={disabled}
      disabled={disabled}
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
    >
      <ButtonLabel $primary={primary} $off={disabled}>
        {label}
      </ButtonLabel>
    </Button>
  );
  return (
    <Buttons>
      {button(cancelLabel, false, cancelDisabled, onCancel)}
      {button(confirmLabel, true, confirmDisabled, onConfirm)}
    </Buttons>
  );
}

// 화면 바닥에 붙는 창. 내용은 창 안에서 넘기고 버튼은 아래에 고정한다.
export function BottomSheetModal({ visible, onClose, ...content }: BottomSheetModalProps) {
  const frame = useSafeAreaFrame();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      {/* Modal은 별도 창이라 안전 영역을 이 창에서 다시 잰다. */}
      <SafeAreaProvider initialMetrics={{ frame, insets }}>
        <SheetBody visible={visible} onClose={onClose} {...content} />
      </SafeAreaProvider>
    </Modal>
  );
}

function SheetBody({
  visible,
  title,
  onClose,
  children,
  footer,
  cover,
  followKeyboard = false,
}: BottomSheetModalProps) {
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight(visible && followKeyboard);
  const [height, setHeight] = useState(0);
  const fullHeight = useRef(0);
  const lift = keyboardLift({ keyboardHeight, fullHeight: fullHeight.current, height });
  const typing = keyboardHeight > 0;

  // 창이 좁아져도 쓰고 있는 입력칸(내용 맨 아래)이 보이게 한다.
  const bodyRef = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    if (!typing) return;
    const frameId = requestAnimationFrame(() => bodyRef.current?.scrollToEnd({ animated: true }));
    return () => cancelAnimationFrame(frameId);
  }, [typing]);

  const covered = cover !== undefined && cover !== null;
  // iOS 키보드 높이에는 아래 안전 영역이 들어 있고, Android는 시스템 버튼 높이가 빠져 있다.
  const bottom = typing
    ? LIFTED_BOTTOM + (Platform.OS === 'android' ? insets.bottom : 0)
    : sheetBottomPadding(insets.bottom, Platform.OS);

  return (
    <Overlay
      style={{ paddingTop: insets.top + 12, paddingBottom: lift }}
      onLayout={(event) => {
        const next = event.nativeEvent.layout.height;
        fullHeight.current = Math.max(fullHeight.current, next);
        setHeight(next);
      }}
    >
      {/* 화면 읽기에서는 아래의 취소 버튼으로 닫는다. */}
      <Backdrop
        accessible={false}
        importantForAccessibility="no"
        activeOpacity={1}
        onPress={onClose}
      />
      <Sheet
        style={{ paddingBottom: bottom }}
        accessibilityViewIsModal={!covered}
        accessibilityElementsHidden={covered}
        importantForAccessibility={covered ? 'no-hide-descendants' : 'auto'}
        onAccessibilityEscape={onClose}
      >
        <Body ref={bodyRef} keyboardShouldPersistTaps="handled" alwaysBounceVertical={false}>
          <Title accessibilityRole="header">{title}</Title>
          {children}
        </Body>
        {footer}
      </Sheet>
      {covered && (
        <Cover style={{ top: insets.top }} accessibilityViewIsModal onAccessibilityEscape={onClose}>
          {cover}
        </Cover>
      )}
    </Overlay>
  );
}
