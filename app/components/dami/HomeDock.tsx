import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { TAB_BAR_GAP, TAB_BAR_TOTAL } from '../../constants/layout';
import { FONT } from '../../constants/typography';

interface HomeDockProps {
  // 담이 답을 기다리는 동안 입력·전송을 잠근다.
  pending: boolean;
  onSend: (text: string) => void;
  // 채팅을 닫았지만 대화가 남아 있으면 보내지 않고 다시 연다.
  onResume?: () => void;
}

const EXAMPLES = [
  '경상도 쪽 여행지 추천해 줘',
  '아이랑 1박 2일 어디가 좋아?',
  '비 와도 갈 만한 곳 알려 줘',
];
const PLACEHOLDER_INTERVAL_MS = 4000;

// 떠 있는 탭 바 바로 위에 붙는다(탭 바는 MainTabNavigator가 그린다).
const Dock = styled(View)`
  padding-top: 10px;
  margin-bottom: ${TAB_BAR_TOTAL}px;
  background-color: ${COLORS.white};
`;

const Chip = styled(TouchableOpacity)`
  height: 34px;
  padding-horizontal: 14px;
  margin-right: 8px;
  border-radius: 17px;
  justify-content: center;
  border-width: 1px;
  border-color: ${COLORS.gray200};
  background-color: ${COLORS.white};
`;

const ChipLabel = styled(Text)`
  font-family: ${FONT.medium};
  font-size: 13px;
  color: ${COLORS.gray700};
`;

const Composer = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 8px;
  height: 52px;
  margin: 10px 14px ${TAB_BAR_GAP}px;
  padding: 0 6px 0 18px;
  border-radius: 26px;
  border-width: 1px;
  border-color: ${COLORS.gray100};
  background-color: ${COLORS.white};
  shadow-color: #000;
  shadow-opacity: 0.1;
  shadow-radius: 20px;
  shadow-offset: 0px 6px;
  elevation: 4;
`;

const Input = styled(TextInput).attrs({ placeholderTextColor: COLORS.gray400 })`
  flex: 1;
  font-family: ${FONT.regular};
  font-size: 14px;
  color: ${COLORS.gray900};
  padding: 0px;
`;

const SendButton = styled(TouchableOpacity)<{ $ready: boolean }>`
  width: 40px;
  height: 40px;
  border-radius: 20px;
  align-items: center;
  justify-content: center;
  background-color: ${({ $ready }) => ($ready ? COLORS.gray900 : COLORS.gray100)};
`;

export function HomeDock({ pending, onSend, onResume }: HomeDockProps) {
  const [text, setText] = useState('');
  const [hintIndex, setHintIndex] = useState(0);
  const ready = !pending && text.trim().length > 0;

  useEffect(() => {
    const timer = setInterval(
      () => setHintIndex((i) => (i + 1) % EXAMPLES.length),
      PLACEHOLDER_INTERVAL_MS,
    );
    return () => clearInterval(timer);
  }, []);

  const submit = () => {
    if (!ready) return;
    onSend(text.trim());
    setText('');
  };

  return (
    <Dock>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 14 }}
      >
        {onResume && (
          <Chip onPress={onResume} activeOpacity={0.7}>
            <ChipLabel>담이 대화 이어보기</ChipLabel>
          </Chip>
        )}
        {EXAMPLES.map((example) => (
          <Chip
            key={example}
            disabled={pending}
            onPress={() => onSend(example)}
            activeOpacity={0.7}
          >
            <ChipLabel>{example}</ChipLabel>
          </Chip>
        ))}
      </ScrollView>
      <Composer>
        <Input
          value={text}
          onChangeText={setText}
          placeholder={EXAMPLES[hintIndex]}
          accessibilityLabel="담이에게 메시지 보내기"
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
          accessibilityLabel="보내기"
        >
          <Ionicons name="arrow-up" size={18} color={ready ? COLORS.white : COLORS.gray400} />
        </SendButton>
      </Composer>
    </Dock>
  );
}
