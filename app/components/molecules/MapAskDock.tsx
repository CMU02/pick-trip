import { Ionicons } from '@expo/vector-icons';
import { useIsFocused } from '@react-navigation/native';
import { useState } from 'react';
import { ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { HOME_THEME } from '../../constants/homeTheme';
import { SCREEN_SIDE_PADDING } from '../../constants/layout';
import { FONT } from '../../constants/typography';
import { useRotatingPlaceholder } from '../../hooks/useRotatingPlaceholder';
import { LIQUID_GLASS } from '../../services/liquidGlass';
import { GlassPressable } from '../atoms/GlassPressable';
import { GlassSurface } from '../atoms/GlassSurface';

export interface MapQuestion {
  label: string;
  prompt: string;
}

interface MapAskDockProps {
  // 추천 질문 칩. 누르면 입력창을 채우고, 보내기는 사용자가 한다.
  questions: MapQuestion[];
  onSend: (text: string) => void;
  // 담이가 답하는 중이면 보내기를 잠근다. 다음 질문은 미리 써 둘 수 있다.
  pending: boolean;
  // 추천 질문 앞에 두는 화면 전환 칩(대화 이어보기·지도 요약 보기). 누르면 바로 실행한다.
  leadChip?: { label: string; onPress: () => void };
  bottomInset: number;
  // 입력창 포커스가 바뀔 때. 지도 홈은 이 입력창이 띄운 키보드에만 하단을 올린다.
  onFocusChange?: (focused: boolean) => void;
}

const PLACEHOLDER = '지도에 보이는 곳에 대해 물어보세요';
const HINTS = [
  PLACEHOLDER,
  '이 근처 아이랑 갈 만한 곳 있어?',
  '비 오는 날 갈 만한 실내 장소는?',
  '이번 주말에 열리는 축제 있어?',
];
const BOTTOM_GAP = 14;

// 지도 홈 하단: 추천 질문 칩 → 지도 기준 입력창. 지도가 비쳐 보이도록 바탕은 투명하다.
const Dock = styled(View)<{ $bottom: number }>`
  padding: 0 ${SCREEN_SIDE_PADDING}px ${({ $bottom }) => $bottom}px;
`;

const Chip = styled(TouchableOpacity)`
  margin-right: 8px;
  padding: 7px 12px;
  border-radius: 30px;
  border-width: 1px;
  border-color: ${COLORS.line};
  background-color: ${COLORS.white};
`;

// 유리 위 글자는 최소 ink700이다(지도가 비쳐도 읽히게).
const ChipLabel = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12px;
  line-height: 16px;
  color: ${LIQUID_GLASS ? COLORS.ink700 : COLORS.ink500};
`;

// 유리(iOS 26 이상): 칩과 입력창을 유리로 그린다. 크기·여백은 지금 값과 같다.
const GLASS_CHIP = { paddingVertical: 7, paddingHorizontal: 12 } as const;
const GLASS_CHIP_OUTER = { marginRight: 8 } as const;
const GLASS_COMPOSER = {
  flexDirection: 'row',
  alignItems: 'center',
  gap: 10,
  paddingVertical: 11,
  paddingHorizontal: 14,
} as const;
const GLASS_COMPOSER_TINT = 'rgba(255,255,255,0.5)';

const Composer = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 10px;
  padding: 11px 14px;
  border-radius: 30px;
  border-width: 1px;
  border-color: ${COLORS.line};
  background-color: ${COLORS.white};
  shadow-color: #000;
  shadow-opacity: 0.03;
  shadow-radius: 8px;
  shadow-offset: 0px 2px;
  elevation: 1;
`;

const Input = styled(TextInput).attrs({ placeholderTextColor: COLORS.ink500 })`
  flex: 1;
  min-height: 20px;
  font-family: ${FONT.regular};
  font-size: 14px;
  color: ${COLORS.ink900};
  padding: 0px;
`;

const SendButton = styled(TouchableOpacity)`
  width: 28px;
  height: 28px;
  align-items: center;
  justify-content: center;
`;

export function MapAskDock({
  questions,
  onSend,
  pending,
  leadChip,
  bottomInset,
  onFocusChange,
}: MapAskDockProps) {
  const [text, setText] = useState('');
  const [focused, setFocused] = useState(false);
  // 장소 상세 등 다른 화면이 위에 올라와 지도 홈이 안 보일 때는 예시 문구를 돌리지 않는다(HomeDock과 같다).
  const screenFocused = useIsFocused();
  const placeholder = useRotatingPlaceholder(HINTS, !screenFocused || focused || text.length > 0);
  const ready = !pending && text.trim().length > 0;

  const submit = () => {
    if (!ready) return;
    onSend(text.trim());
    setText('');
  };

  const renderChip = (label: string, onPress: () => void, accessibilityHint?: string) =>
    LIQUID_GLASS ? (
      <GlassPressable
        key={label}
        radius={30}
        style={GLASS_CHIP}
        outerStyle={GLASS_CHIP_OUTER}
        fallbackStyle={null}
        fallbackActiveOpacity={0.7}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityHint={accessibilityHint}
      >
        <ChipLabel>{label}</ChipLabel>
      </GlassPressable>
    ) : (
      <Chip
        key={label}
        onPress={onPress}
        activeOpacity={0.7}
        accessibilityRole="button"
        accessibilityHint={accessibilityHint}
      >
        <ChipLabel>{label}</ChipLabel>
      </Chip>
    );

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
        accessibilityLabel="지도에 보이는 곳에 대해 질문"
        // 서버 검증(message 500자)과 맞춘다(HomeDock과 같다).
        maxLength={500}
        returnKeyType="send"
        onSubmitEditing={submit}
      />
      <SendButton
        disabled={!ready}
        onPress={submit}
        activeOpacity={0.6}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="질문 보내기"
        accessibilityState={{ disabled: !ready }}
      >
        <Ionicons name="arrow-up" size={18} color={ready ? COLORS.ink900 : HOME_THEME.sendIdle} />
      </SendButton>
    </>
  );

  return (
    <Dock $bottom={bottomInset + BOTTOM_GAP}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        accessibilityLabel="추천 질문"
        style={{ marginBottom: 10, marginHorizontal: -SCREEN_SIDE_PADDING }}
        contentContainerStyle={{ paddingHorizontal: SCREEN_SIDE_PADDING }}
      >
        {leadChip && renderChip(leadChip.label, leadChip.onPress)}
        {questions.map((question) =>
          renderChip(question.label, () => setText(question.prompt), '입력창에 이 질문을 채워요'),
        )}
      </ScrollView>
      {LIQUID_GLASS ? (
        <GlassSurface
          radius={30}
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
