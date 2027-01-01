import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Text, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import type { Content } from '../../types/content';
import { PlacePhoto } from '../atoms/PlacePhoto';

export interface GeneratingStep {
  label: string;
  desc: string;
}

interface GeneratingProgressProps {
  steps: GeneratingStep[];
  // 제목 아래 컨텍스트 문구(예: "예천 · 5곳 · 9.19 - 9.21").
  metaText: string;
  // 큰 제목. 로그인 사용자는 AI가, 게스트는 앱이 일정을 만든다.
  title: string;
  // 담은 장소 사진(앞에서부터 최대 5장 겹쳐 보여 준다).
  photos?: Pick<Content, 'id' | 'imageUrl' | 'category'>[];
  stepIntervalMs?: number;
}

// 백엔드가 생성 진행 상황을 단계별 이벤트로 내려주지 않고 한 번의 요청/응답으로만
// 결과를 주기 때문에, 실제 단계 이벤트에 연결하는 대신 이 화면 자체의 타이머로
// 단계를 넘긴다. 마지막 단계에서 멈춘 채로 기다리게 해서(다음 단계로 넘어가지
// 않음) 실제 생성이 이보다 오래 걸려도 "다 끝난 것처럼 보이는데 안 끝나는" 상태가
// 되지 않게 한다. 호출부(ItineraryResultScreen)가 이 값을 기준으로 최소 로딩
// 시간을 잡아서, 응답이 이보다 빨리 와도 마지막 단계("마무리")까지는 보여준다.
// 디자인 레퍼런스의 데모 타이머 간격(1.6초)을 그대로 쓴다.
export const DEFAULT_STEP_INTERVAL_MS = 1600;

const MAX_THUMBNAILS = 5;
const THUMB_SIZE = 48;
const THUMB_BORDER = 2;

const Body = styled(View)`
  flex: 1;
  padding: 22px 24px 0;
`;

const ThumbStack = styled(View)`
  flex-direction: row;
`;

const Thumb = styled(View)`
  width: ${THUMB_SIZE}px;
  height: ${THUMB_SIZE}px;
  border-radius: 12px;
  border-width: ${THUMB_BORDER}px;
  border-color: ${COLORS.white};
  overflow: hidden;
  background-color: ${COLORS.bgSoft};
`;

const Title = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.bold};
  font-size: 26px;
  line-height: 34px;
  letter-spacing: -0.4px;
  color: ${COLORS.black};
`;

const Sub = styled(Text).attrs(WORD_WRAP)`
  margin-top: 6px;
  font-family: ${FONT.regular};
  font-size: 14px;
  color: ${COLORS.ink500};
`;

const ProgressTrack = styled(View)`
  margin-top: 26px;
  height: 4px;
  border-radius: 2px;
  background-color: ${COLORS.lineCard};
  overflow: hidden;
`;

const ProgressFill = styled(View)`
  height: 100%;
  border-radius: 2px;
  background-color: ${COLORS.coral500};
`;

const StepList = styled(View)`
  margin-top: 26px;
  gap: 18px;
`;

const STEP_STATE_LABELS = { done: '완료', now: '진행 중', pending: '대기' } as const;

const StepRow = styled(View)`
  flex-direction: row;
  align-items: center;
  gap: 12px;
`;

const Mark = styled(View)<{ $done: boolean }>`
  width: 22px;
  height: 22px;
  border-radius: 11px;
  border-width: 1.5px;
  border-color: ${({ $done }) => ($done ? COLORS.coral500 : COLORS.lineStrong)};
  background-color: ${({ $done }) => ($done ? COLORS.coral500 : 'transparent')};
  align-items: center;
  justify-content: center;
`;

const Spinner = styled(Animated.View)`
  width: 22px;
  height: 22px;
  border-radius: 11px;
  border-width: 1.5px;
  border-color: ${COLORS.lineCard};
  border-top-color: ${COLORS.coral500};
`;

const StepText = styled(Text).attrs(WORD_WRAP)<{ $state: 'done' | 'now' | 'pending' }>`
  flex: 1;
  font-family: ${({ $state }) => ($state === 'now' ? FONT.semibold : FONT.regular)};
  font-size: 14px;
  line-height: 21px;
  color: ${({ $state }) =>
    $state === 'now' ? COLORS.ink900 : $state === 'done' ? COLORS.ink700 : COLORS.ink500};
`;

export function GeneratingProgress({
  steps,
  metaText,
  title,
  photos = [],
  stepIntervalMs = DEFAULT_STEP_INTERVAL_MS,
}: GeneratingProgressProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [reduceMotion, setReduceMotion] = useState(false);
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    let cancelled = false;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (!cancelled) setReduceMotion(enabled);
    });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduceMotion);
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) return;
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 800,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, spin]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: 마운트 시 1회만 단계 타이머 시작
  useEffect(() => {
    const timers = steps
      .slice(0, -1)
      .map((_, i) => setTimeout(() => setStepIndex(i + 1), stepIntervalMs * (i + 1)));
    return () => timers.forEach(clearTimeout);
  }, []);

  // accessibilityLiveRegion은 Android 전용이고, 단계 문구 자체는 바뀌지 않아(아이콘·색만 바뀜) 변경
  // 알림이 나지 않는다. 단계가 넘어갈 때 지금 단계 문구를 직접 읽어 준다(iOS·Android 공통).
  useEffect(() => {
    if (stepIndex === 0) return;
    const step = steps[stepIndex];
    if (step) AccessibilityInfo.announceForAccessibility(step.desc);
  }, [stepIndex, steps]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  // 지금 단계의 절반까지 채운다(시안 .progress: (k + 0.5) / 단계 수).
  const percent = Math.round(((stepIndex + 0.5) / steps.length) * 100);
  const shownThumbnails = photos.slice(0, MAX_THUMBNAILS);

  return (
    <Body>
      {shownThumbnails.length > 0 && (
        <ThumbStack accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {shownThumbnails.map(({ id, imageUrl, category }, index) => (
            <Thumb key={id} style={index > 0 ? { marginLeft: -12 } : undefined}>
              <PlacePhoto
                uri={imageUrl}
                category={category}
                width={THUMB_SIZE - THUMB_BORDER * 2}
                height={THUMB_SIZE - THUMB_BORDER * 2}
              />
            </Thumb>
          ))}
        </ThumbStack>
      )}
      <Title style={shownThumbnails.length > 0 ? { marginTop: 24 } : undefined}>{title}</Title>
      <Sub>{metaText}</Sub>
      <ProgressTrack accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <ProgressFill style={{ width: `${percent}%` }} />
      </ProgressTrack>
      <StepList>
        {steps.map((step, index) => {
          const state = index < stepIndex ? 'done' : index === stepIndex ? 'now' : 'pending';
          return (
            <StepRow
              key={step.label}
              accessible
              accessibilityLabel={`${step.desc}, ${STEP_STATE_LABELS[state]}`}
            >
              {state === 'now' ? (
                <Spinner style={!reduceMotion && { transform: [{ rotate }] }} />
              ) : (
                <Mark $done={state === 'done'}>
                  {state === 'done' && <Ionicons name="checkmark" size={12} color={COLORS.white} />}
                </Mark>
              )}
              <StepText $state={state}>{step.desc}</StepText>
            </StepRow>
          );
        })}
      </StepList>
    </Body>
  );
}
