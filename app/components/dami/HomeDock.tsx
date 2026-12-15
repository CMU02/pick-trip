import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { HOME_THEME } from '../../constants/homeTheme';
import { SCREEN_SIDE_PADDING, TAB_BAR_GAP, TAB_BAR_TOTAL } from '../../constants/layout';
import { FONT } from '../../constants/typography';
import { useRotatingPlaceholder } from '../../hooks/useRotatingPlaceholder';

interface HomeDockProps {
  // 담이 답을 기다리는 동안 입력·전송을 잠근다.
  pending: boolean;
  onSend: (text: string) => void;
  // 채팅을 닫았지만 대화가 남아 있으면 보내지 않고 다시 연다.
  onResume?: () => void;
  // 채팅 화면에서는 조건 예시 칩 줄을 숨기고 입력창만 둔다.
  showExamples?: boolean;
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

const Chip = styled(TouchableOpacity)<{ $pressed: boolean }>`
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
  background-color: ${({ $ready }) => ($ready ? COLORS.coral500 : COLORS.bgSoft)};
`;

export function HomeDock({ pending, onSend, onResume, showExamples = true }: HomeDockProps) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  // 마지막으로 누른 예시 칩. 직접 고쳐 쓰면 풀린다.
  const [pressedExample, setPressedExample] = useState<string | null>(null);
  // 다른 탭이나 지도 홈이 위에 있을 때는 홈이 안 보이므로 예시 문구를 돌리지 않는다.
  const screenFocused = useIsFocused();
  const placeholder = useRotatingPlaceholder(HINTS, !screenFocused || focused || text.length > 0);
  const ready = !pending && text.trim().length > 0;

  const submit = () => {
    if (!ready) return;
    onSend(text.trim());
    setText('');
    setPressedExample(null);
  };

  const handleChangeText = (value: string) => {
    setText(value);
    setPressedExample(null);
  };

  const handlePressExample = (example: ConditionExample) => {
    setText(example.prompt);
    setPressedExample(example.label);
  };

  return (
    <Dock>
      <Fade colors={['rgba(255, 255, 255, 0)', COLORS.white]} pointerEvents="none" />
      {showExamples && (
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
          {onResume && (
            <Chip
              $pressed={false}
              onPress={onResume}
              activeOpacity={0.7}
              accessibilityRole="button"
            >
              <ChipLabel $pressed={false}>담이 대화 이어보기</ChipLabel>
            </Chip>
          )}
          {EXAMPLES.map((example) => {
            const pressed = pressedExample === example.label;
            return (
              <Chip
                key={example.label}
                $pressed={pressed}
                disabled={pending}
                onPress={() => handlePressExample(example)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityState={{ selected: pressed, disabled: pending }}
                accessibilityHint="입력창에 이 조건을 채워요"
              >
                <ChipLabel $pressed={pressed}>{example.label}</ChipLabel>
              </Chip>
            );
          })}
        </ScrollView>
      )}
      <Composer>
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
      </Composer>
    </Dock>
  );
}
