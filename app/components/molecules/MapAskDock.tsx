import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { HOME_THEME } from '../../constants/homeTheme';
import { SCREEN_SIDE_PADDING, TAB_BAR_GAP } from '../../constants/layout';
import { FONT } from '../../constants/typography';
import { useRotatingPlaceholder } from '../../hooks/useRotatingPlaceholder';
import { LIQUID_GLASS } from '../../services/liquidGlass';
import { clearIfSame, sendThenClear } from '../../utils/sendThenClear';
import { GlassPressable } from '../atoms/GlassPressable';
import { GlassSurface } from '../atoms/GlassSurface';

// 입력창 위 칩. prompt가 있으면 입력창을 채우고 보내기는 사용자가 한다. onPress가 있으면 바로 실행한다.
export type MapChip = { label: string } & (
  | { prompt: string }
  | { onPress: () => void; hint?: string; disabled?: boolean }
);

interface MapAskDockProps {
  // 비어 있으면 칩 줄을 숨긴다.
  chips: MapChip[];
  // 보냈으면 true. false면 적던 글을 입력창에 남긴다.
  onSend: (text: string) => Promise<boolean>;
  // 담이가 답하거나 답을 적용하는 중이면 보내기를 잠근다. 다음 질문은 미리 써 둘 수 있다.
  pending: boolean;
  // 담이의 답을 기다리는 중
  awaiting: boolean;
  bottomInset: number;
  // 돌아가며 보여 줄 예시 문구와 화면 읽기 이름. 기본은 지도에서 묻는 말이다.
  hints?: readonly string[];
  inputLabel?: string;
  // 입력창 포커스가 바뀔 때. 지도 홈은 이 입력창이 띄운 키보드에만 하단을 올린다.
  onFocusChange?: (focused: boolean) => void;
}

const PLACEHOLDER = '지도에 보이는 곳에 대해 물어보세요';
const MAP_HINTS = [
  PLACEHOLDER,
  '이 근처 아이랑 갈 만한 곳 있어?',
  '비 오는 날 갈 만한 실내 장소는?',
  '이번 주말에 열리는 축제 있어?',
];
const WAITING = '담이가 답하고 있어요';
const CHIP_HEIGHT = 32;
const COMPOSER_HEIGHT = 52;

// 지도 홈 하단: 추천 질문 칩 → 지도 기준 입력창. 지도가 비쳐 보이도록 바탕은 투명하다.
const Dock = styled(View)<{ $bottom: number }>`
  padding: 0 ${SCREEN_SIDE_PADDING}px ${({ $bottom }) => $bottom}px;
`;

// 화면 양 끝까지 넘겨지도록 옆 여백을 지운다. 칩이 짧으면 스크롤도 짧아져 오른쪽 빈 곳은 지도가 받는다.
const ChipRow = styled(View).attrs({ pointerEvents: 'box-none' })`
  flex-direction: row;
  margin: 0 -${SCREEN_SIDE_PADDING}px;
`;

// 지도 위에서 투명해지면 글자가 안 읽혀서, 막힌 칩은 글자만 옅게 한다.
const Chip = styled(TouchableOpacity)`
  min-height: ${CHIP_HEIGHT}px;
  margin-right: 8px;
  padding: 6px 13px;
  border-radius: ${CHIP_HEIGHT / 2}px;
  justify-content: center;
  border-width: 1px;
  border-color: ${COLORS.line};
  background-color: ${COLORS.white};
  shadow-color: #000;
  shadow-opacity: 0.06;
  shadow-radius: 6px;
  shadow-offset: 0px 2px;
  elevation: 2;
`;

const ChipLabel = styled(Text)<{ $dimmed: boolean }>`
  font-family: ${FONT.medium};
  font-size: 12.5px;
  line-height: 16px;
  color: ${({ $dimmed }) => ($dimmed ? COLORS.ink500 : COLORS.ink700)};
`;

// 유리(iOS 26 이상): 칩과 입력창을 유리로 그린다. 크기·여백은 지금 값과 같다.
const GLASS_CHIP = {
  minHeight: CHIP_HEIGHT,
  paddingVertical: 6,
  paddingHorizontal: 13,
  justifyContent: 'center',
} as const;
const GLASS_CHIP_OUTER = { marginRight: 8 } as const;
const GLASS_COMPOSER = {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 8,
  minHeight: COMPOSER_HEIGHT,
  paddingVertical: 5,
  paddingLeft: 18,
  paddingRight: 6,
} as const;
const GLASS_COMPOSER_TINT = 'rgba(255,255,255,0.5)';
// 보낼 글이 없을 때 보내기 바탕. 유리 위에서는 단색 회색 대신 옅은 그늘로 둔다.
const SEND_IDLE_BG = LIQUID_GLASS ? 'rgba(0,0,0,0.06)' : COLORS.bgSoft;

const Composer = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 8px;
  min-height: ${COMPOSER_HEIGHT}px;
  padding: 5px 6px 5px 18px;
  border-radius: ${COMPOSER_HEIGHT / 2}px;
  border-width: 1px;
  border-color: ${COLORS.lineCard};
  background-color: ${COLORS.white};
  shadow-color: #000;
  shadow-opacity: 0.1;
  shadow-radius: 20px;
  shadow-offset: 0px 6px;
  elevation: 4;
`;

const Input = styled(TextInput).attrs({ placeholderTextColor: COLORS.ink500 })`
  flex: 1;
  min-height: 20px;
  font-family: ${FONT.regular};
  font-size: 14px;
  color: ${COLORS.ink900};
  padding: 0px;
`;

const SendButton = styled(TouchableOpacity)<{ $ready: boolean }>`
  width: 40px;
  height: 40px;
  border-radius: 20px;
  align-items: center;
  justify-content: center;
  background-color: ${({ $ready }) => ($ready ? COLORS.coral500 : SEND_IDLE_BG)};
`;

export function MapAskDock({
  chips,
  onSend,
  pending,
  awaiting,
  bottomInset,
  hints = MAP_HINTS,
  inputLabel = '지도에 보이는 곳에 대해 질문',
  onFocusChange,
}: MapAskDockProps) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  // 장소 상세 등 다른 화면이 위에 올라와 지도 홈이 안 보일 때는 예시 문구를 돌리지 않는다(HomeDock과 같다).
  const screenFocused = useIsFocused();
  const hint = useRotatingPlaceholder(
    hints,
    !screenFocused || focused || awaiting || text.length > 0,
  );
  const placeholder = awaiting ? WAITING : hint;
  const ready = !pending && text.trim().length > 0;

  const submit = () => {
    if (!ready) return;
    void sendThenClear(text, onSend, () => setText(clearIfSame(text)));
  };

  const renderChip = (chip: MapChip, index: number) => {
    const fills = 'prompt' in chip;
    const disabled = fills ? false : (chip.disabled ?? false);
    // 답의 제안 문장이 다른 칩과 같은 글일 수 있어 순서를 함께 쓴다.
    const key = `${index}-${chip.label}`;
    const press = {
      onPress: fills ? () => setText(chip.prompt) : chip.onPress,
      disabled,
      hitSlop: { top: 6, bottom: 6 },
      accessibilityRole: 'button',
      accessibilityHint: fills ? '입력창에 이 질문을 채워요' : chip.hint,
      accessibilityState: { disabled },
    } as const;
    return LIQUID_GLASS ? (
      <GlassPressable
        key={key}
        {...press}
        radius={CHIP_HEIGHT / 2}
        style={GLASS_CHIP}
        outerStyle={GLASS_CHIP_OUTER}
        fallbackStyle={null}
        fallbackActiveOpacity={0.7}
      >
        <ChipLabel $dimmed={disabled}>{chip.label}</ChipLabel>
      </GlassPressable>
    ) : (
      <Chip key={key} {...press} activeOpacity={0.7}>
        <ChipLabel $dimmed={disabled}>{chip.label}</ChipLabel>
      </Chip>
    );
  };

  const composerContent = (
    <>
      <Input
        value={text}
        onChangeText={setText}
        onFocus={() => {
          setFocused(true);
          onFocusChange?.(true);
        }}
        onBlur={() => {
          setFocused(false);
          onFocusChange?.(false);
        }}
        placeholder={placeholder}
        accessibilityLabel={inputLabel}
        // 서버 검증(message 500자)과 맞춘다(HomeDock과 같다).
        maxLength={500}
        returnKeyType="send"
        // 빈칸이거나 기다리는 중이면 보내지 않으므로 키보드도 그대로 둔다. 보낸 뒤에는 화면이 내린다.
        submitBehavior="submit"
        onSubmitEditing={submit}
      />
      <SendButton
        $ready={ready}
        disabled={!ready}
        onPress={submit}
        activeOpacity={0.7}
        hitSlop={2}
        accessibilityRole="button"
        accessibilityLabel="질문 보내기"
        accessibilityState={{ disabled: !ready }}
      >
        <Ionicons name="arrow-up" size={18} color={ready ? COLORS.white : HOME_THEME.sendIdle} />
      </SendButton>
    </>
  );

  return (
    <Dock $bottom={bottomInset + TAB_BAR_GAP} pointerEvents="box-none">
      {chips.length > 0 && (
        <ChipRow>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            accessibilityLabel="추천 질문"
            style={{ flexGrow: 0 }}
            contentContainerStyle={{
              paddingHorizontal: SCREEN_SIDE_PADDING,
              // 칩 그림자와 누르는 영역이 위아래에서 잘리지 않게 한다.
              paddingTop: 6,
              paddingBottom: 10,
            }}
          >
            {chips.map((chip, index) => renderChip(chip, index))}
          </ScrollView>
        </ChipRow>
      )}
      {LIQUID_GLASS ? (
        <GlassSurface
          radius={COMPOSER_HEIGHT / 2}
          tint={GLASS_COMPOSER_TINT}
          style={GLASS_COMPOSER}
          fallbackStyle={null}
        >
          {composerContent}
        </GlassSurface>
      ) : (
        <Composer>{composerContent}</Composer>
      )}
    </Dock>
  );
}
