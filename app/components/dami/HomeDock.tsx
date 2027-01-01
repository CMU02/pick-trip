import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import {
  type LayoutChangeEvent,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { HOME_THEME } from '../../constants/homeTheme';
import { SCREEN_SIDE_PADDING, TAB_BAR_GAP, TAB_BAR_TOTAL } from '../../constants/layout';
import { FONT } from '../../constants/typography';
import { useRotatingPlaceholder } from '../../hooks/useRotatingPlaceholder';
import { LIQUID_GLASS } from '../../services/liquidGlass';
import { clearIfSame, sendThenClear } from '../../utils/sendThenClear';
import { FeedbackPressable } from '../atoms/FeedbackPressable';
import { GlassPressable } from '../atoms/GlassPressable';
import { GlassSurface } from '../atoms/GlassSurface';

interface HomeDockProps {
  // 담이 답을 기다리는 동안 입력·전송을 잠근다.
  pending: boolean;
  // 보냈으면 true. false면 적던 글을 입력창에 남긴다.
  onSend: (text: string) => Promise<boolean>;
  // 채팅을 닫았지만 대화가 남아 있으면 보내지 않고 다시 연다.
  onResume?: () => void;
  // 채팅 화면에서는 조건 예시 칩 줄을 숨기고 입력창만 둔다.
  showExamples?: boolean;
  // 유리 화면에서 주면 입력창 묶음을 화면 아래에서 이만큼 띄워 본문 위에 놓는다(탭 바 위 또는 키보드 위).
  floatingBottom?: number;
  // 지도 홈이 위를 덮는 동안처럼 보이지 않을 때 예시 문구를 돌리지 않는다.
  paused?: boolean;
  // 떠 있을 때 입력창 묶음의 높이. 화면은 이 값으로 본문 아래쪽 여백과 그라데이션 높이를 잡는다.
  onHeightChange?: (height: number) => void;
}

interface ConditionExample {
  label: string;
  prompt: string;
}

// 자주 쓰는 여행 조건 예시. 누르면 입력창을 채우고, 보내기는 사용자가 한다.
const EXAMPLES: ConditionExample[] = [
  { label: '하동 · 당일치기', prompt: '하동 당일치기, 가볍게 다녀오고 싶어요' },
  { label: '영주 · 1박 2일 · 부모님과 함께', prompt: '영주 1박 2일, 부모님과 함께 가요' },
  { label: '예천 · 1박 2일 · 아이와 함께', prompt: '예천 1박 2일, 아이와 함께 가요' },
];
const PLACEHOLDER = '하동 1박 2일, 아이랑 가요';
const HINTS = [PLACEHOLDER, ...EXAMPLES.map((e) => e.prompt)];
// 시안: 위쪽 18px은 흐려지며 본문이 비친다.
const FADE_HEIGHT = 18;

// 떠 있는 탭 바 바로 위에 붙는다(탭 바는 MainTabNavigator가 그린다).
const Dock = styled(View)`
  margin-bottom: ${TAB_BAR_TOTAL}px;
  background-color: ${COLORS.white};
`;

const Fade = styled(LinearGradient)`
  position: absolute;
  top: -${FADE_HEIGHT}px;
  left: 0;
  right: 0;
  height: ${FADE_HEIGHT}px;
`;

const Chip = styled(FeedbackPressable)<{ $pressed: boolean }>`
  height: 34px;
  padding-horizontal: 14px;
  margin-right: 8px;
  border-radius: 17px;
  justify-content: center;
  border-width: 1px;
  border-color: ${({ $pressed }) => ($pressed ? COLORS.coral500 : HOME_THEME.glassLine)};
  background-color: ${({ $pressed }) => ($pressed ? COLORS.coral500 : HOME_THEME.glassFill)};
  shadow-color: #000;
  shadow-opacity: 0.08;
  shadow-radius: 14px;
  shadow-offset: 0px 4px;
  elevation: 2;
`;

const ChipLabel = styled(Text)<{ $pressed: boolean }>`
  font-family: ${FONT.medium};
  font-size: 13px;
  color: ${({ $pressed }) => ($pressed ? COLORS.white : COLORS.ink700)};
`;

const Composer = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 8px;
  height: 52px;
  margin: 0 ${SCREEN_SIDE_PADDING}px ${TAB_BAR_GAP}px;
  padding: 0 6px 0 18px;
  border-radius: 26px;
  border-width: 1px;
  border-color: ${COLORS.lineCard};
  background-color: ${COLORS.white};
  shadow-color: #000;
  shadow-opacity: 0.1;
  shadow-radius: 20px;
  shadow-offset: 0px 6px;
  elevation: 4;
`;

// 유리일 때 입력창. 테두리·바탕·그림자는 유리가 대신한다.
const GLASS_COMPOSER = {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 8,
  height: 52,
  marginHorizontal: SCREEN_SIDE_PADDING,
  marginBottom: TAB_BAR_GAP,
  paddingLeft: 18,
  paddingRight: 6,
} as const;
const GLASS_COMPOSER_TINT = 'rgba(255,255,255,0.5)';
const GLASS_CHIP = { height: 34, paddingHorizontal: 14, justifyContent: 'center' } as const;
const GLASS_CHIP_OUTER = { marginRight: 8 } as const;
const GLASS_SEND_IDLE = 'rgba(0,0,0,0.06)';
// 보낼 글이 없을 때 보내기 바탕. 유리 위에서는 단색 회색 대신 옅은 그늘로 둔다.
const SEND_IDLE_BG = LIQUID_GLASS ? GLASS_SEND_IDLE : COLORS.bgSoft;

const Input = styled(TextInput).attrs({ placeholderTextColor: COLORS.ink500 })`
  flex: 1;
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

export function HomeDock({
  pending,
  onSend,
  onResume,
  showExamples = true,
  floatingBottom,
  paused = false,
  onHeightChange,
}: HomeDockProps) {
  // 유리 화면이 위치를 주면 떠 있는 유리 묶음으로, 아니면 지금 모양 그대로 그린다.
  const glass = LIQUID_GLASS && floatingBottom !== undefined;
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  // 마지막으로 누른 예시 칩. 직접 고쳐 쓰면 풀린다.
  const [pressedExample, setPressedExample] = useState<string | null>(null);
  // 다른 탭이나 지도 홈이 위에 있을 때는 홈이 안 보이므로 예시 문구를 돌리지 않는다.
  const screenFocused = useIsFocused();
  const placeholder = useRotatingPlaceholder(
    HINTS,
    paused || !screenFocused || focused || text.length > 0,
  );
  const ready = !pending && text.trim().length > 0;

  const submit = () => {
    if (!ready) return;
    void sendThenClear(text, onSend, () => {
      setText(clearIfSame(text));
      setPressedExample(null);
    });
  };

  const handleChangeText = (value: string) => {
    setText(value);
    setPressedExample(null);
  };

  const handlePressExample = (example: ConditionExample) => {
    setText(example.prompt);
    setPressedExample(example.label);
  };

  // 칩 하나. 유리일 때 눌리지 않은 칩은 유리, 눌린 칩은 코랄 단색 부품으로 바꿔 끼운다
  // (유리의 isInteractive는 실행 중에 바꾸지 않는다).
  const renderChip = (
    key: string,
    label: string,
    pressed: boolean,
    onPress: () => void,
    extra: {
      disabled?: boolean;
      accessibilityState?: { selected?: boolean; disabled?: boolean };
      accessibilityHint?: string;
    } = {},
  ) => {
    if (glass && !pressed) {
      return (
        <GlassPressable
          key={key}
          radius={17}
          style={GLASS_CHIP}
          outerStyle={GLASS_CHIP_OUTER}
          fallbackStyle={null}
          fallbackActiveOpacity={0.7}
          onPress={onPress}
          accessibilityRole="button"
          {...extra}
        >
          <ChipLabel $pressed={false}>{label}</ChipLabel>
        </GlassPressable>
      );
    }
    return (
      <Chip
        key={key}
        $pressed={pressed}
        onPress={onPress}
        activeOpacity={0.7}
        accessibilityRole="button"
        {...extra}
      >
        <ChipLabel $pressed={pressed}>{label}</ChipLabel>
      </Chip>
    );
  };

  const examples = showExamples && (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      accessibilityLabel="자주 쓰는 조건 예시"
      contentContainerStyle={{
        paddingHorizontal: SCREEN_SIDE_PADDING,
        paddingTop: 2,
        paddingBottom: 10,
      }}
    >
      {onResume && renderChip('resume', '담이 대화 이어보기', false, onResume)}
      {EXAMPLES.map((example) => {
        const pressed = pressedExample === example.label;
        return renderChip(
          example.label,
          example.label,
          pressed,
          () => handlePressExample(example),
          {
            disabled: pending,
            accessibilityState: { selected: pressed, disabled: pending },
            accessibilityHint: '입력창에 이 조건을 채워요',
          },
        );
      })}
    </ScrollView>
  );

  const composerContent = (
    <>
      <Input
        value={text}
        onChangeText={handleChangeText}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        accessibilityLabel="담이에게 여행 조건 말하기"
        // 서버 검증(message 500자)과 맞춘다. 넘으면 400이라 보내기 전에 막는다.
        maxLength={500}
        editable={!pending}
        returnKeyType="send"
        onSubmitEditing={submit}
      />
      <SendButton
        $ready={ready}
        disabled={!ready}
        onPress={submit}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityLabel="보내기"
        accessibilityState={{ disabled: !ready }}
      >
        <Ionicons name="arrow-up" size={18} color={ready ? COLORS.white : HOME_THEME.sendIdle} />
      </SendButton>
    </>
  );

  if (glass) {
    const handleLayout = (event: LayoutChangeEvent) =>
      onHeightChange?.(event.nativeEvent.layout.height);
    // 흰 바탕과 위쪽 흐림 띠는 없다. 본문이 비치는 그라데이션은 화면이 이 묶음 아래에 깐다.
    return (
      <View
        style={{ position: 'absolute', left: 0, right: 0, bottom: floatingBottom }}
        onLayout={handleLayout}
        pointerEvents="box-none"
      >
        {examples}
        <GlassSurface
          radius={26}
          tint={GLASS_COMPOSER_TINT}
          style={GLASS_COMPOSER}
          fallbackStyle={null}
        >
          {composerContent}
        </GlassSurface>
      </View>
    );
  }

  return (
    <Dock>
      <Fade colors={['rgba(255, 255, 255, 0)', COLORS.white]} pointerEvents="none" />
      {examples}
      <Composer>{composerContent}</Composer>
    </Dock>
  );
}
