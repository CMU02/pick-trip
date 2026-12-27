import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import { AccessibilityInfo, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { CATEGORIES } from '../../constants/categories';
import { COLORS } from '../../constants/colors';
import { FONT } from '../../constants/typography';
import { useIosAnnouncement } from '../../hooks/useIosAnnouncement';
import { type PlacePeekInfo, usePlacePeek } from '../../hooks/usePlacePeek';
import type { Content } from '../../types/content';
import type { DamiStepName } from '../../types/dami';
import { type PeekPlace, type PeekSteps, peekMeta } from '../../utils/placePeek';
import { SkeletonBox } from '../dami/a2ui/SkeletonBox';
import { type CardContext, cardActionState, cardAddMode, GONE_TEXT } from '../dami/damiCardRules';
import { SWAP_LABEL } from '../dami/stepButtons';
import { MapCard, MapCardActions, MapCardButton, MapCardClose } from './MapCard';

interface MapPlacePeekProps {
  // findPeekPlace의 결과
  place: PeekPlace;
  // 윗줄의 돌아가기 문구(peekBackLabel). null이면 돌아가기 대신 닫기(X)를 둔다.
  backLabel: string | null;
  ctx: CardContext;
  // 추천한 곳이면 그 답의 단계(cardStepOf), 아니면 null
  step: DamiStepName | null;
  // 담이가 답을 적용하는 동안에는 담거나 뺄 수 없다. 답을 기다리는 동안에는 할 수 있다.
  // 지난 휴무 답이 추천한 곳도 막는다.
  disabled: boolean;
  // 담기·빼기. 다른 지역이면 바깥(useDamiPlaceActions.toggleCard)이 바꿔도 되는지 한 번 묻는다.
  onToggle: (content: Content) => void;
  onSwap: (content: Content) => void;
  onPressDetail: (contentId: string) => void;
  // 추천한 곳을 앞뒤로 넘길 때
  onStep: (contentId: string) => void;
  // 돌아가기와 닫기. 어디로 돌아갈지는 바깥이 정한다.
  onClose: () => void;
}

const PHOTO_SIZE = 84;

const TopRow = styled(View)`
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin: -5px -6px 7px;
`;

const BackButton = styled(TouchableOpacity)`
  flex-shrink: 1;
  min-height: 32px;
  padding: 6px 8px 6px 0;
  flex-direction: row;
  align-items: center;
  gap: 2px;
`;

const TopLabel = styled(Text)`
  flex-shrink: 1;
  font-family: ${FONT.medium};
  font-size: 13px;
  line-height: 18px;
  color: ${COLORS.ink700};
`;

const RecommendedLabel = styled(TopLabel)`
  padding-left: 6px;
`;

const Steps = styled(View)`
  flex-direction: row;
  align-items: center;
`;

const StepButton = styled(TouchableOpacity)`
  width: 32px;
  height: 32px;
  align-items: center;
  justify-content: center;
  opacity: ${({ disabled }) => (disabled ? 0.3 : 1)};
`;

const Main = styled(View)`
  flex-direction: row;
  gap: 13px;
`;

const PhotoFrame = styled(View)`
  width: ${PHOTO_SIZE}px;
  height: ${PHOTO_SIZE}px;
  border-radius: 14px;
  overflow: hidden;
  background-color: ${COLORS.bgSoft};
  align-items: center;
  justify-content: center;
`;

// 다른 카드의 번호보다 크다. 지도에서 고른 핀과 짝을 이룬다.
const NumberBadge = styled(View)`
  position: absolute;
  left: -6px;
  top: -6px;
  min-width: 26px;
  height: 26px;
  padding: 0 4px;
  border-radius: 13px;
  border-width: 2px;
  border-color: ${COLORS.white};
  background-color: ${COLORS.coral500};
  align-items: center;
  justify-content: center;
`;

const NumberLabel = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 13px;
  line-height: 18px;
  color: ${COLORS.white};
`;

const Info = styled(View)`
  flex: 1;
`;

const Name = styled(Text)`
  font-family: ${FONT.bold};
  font-size: 17px;
  line-height: 23px;
  color: ${COLORS.ink900};
`;

const Meta = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 12.5px;
  line-height: 18px;
  color: ${COLORS.gray500};
`;

const Description = styled(Text)`
  margin-top: 3px;
  font-family: ${FONT.regular};
  font-size: 13.5px;
  line-height: 19px;
  color: ${COLORS.ink700};
`;

const FactArea = styled(View)`
  min-height: 20px;
  margin-top: 12px;
  flex-direction: row;
  flex-wrap: wrap;
  align-items: center;
  column-gap: 14px;
  row-gap: 4px;
`;

const Fact = styled(View)`
  max-width: 100%;
  flex-direction: row;
  align-items: center;
  gap: 5px;
`;

const FactLabel = styled(Text)`
  flex-shrink: 1;
  font-family: ${FONT.regular};
  font-size: 13px;
  line-height: 20px;
  color: ${COLORS.ink700};
`;

// 옆의 '다시 불러오기'와 한 줄에 안 들어가면 눌리지 않고 버튼이 다음 줄로 내려간다.
const FactNotice = styled(Text)`
  flex-grow: 1;
  font-family: ${FONT.regular};
  font-size: 13px;
  line-height: 20px;
  color: ${COLORS.gray500};
`;

const RetryLabel = styled(Text)`
  font-family: ${FONT.semibold};
  font-size: 13px;
  line-height: 20px;
  color: ${COLORS.ink900};
  text-decoration-line: underline;
`;

function StepControl({ steps, onStep }: { steps: PeekSteps; onStep: (id: string) => void }) {
  const { position, total, prevId, nextId } = steps;
  const button = (id: string | null, icon: 'chevron-back' | 'chevron-forward', label: string) => (
    <StepButton
      disabled={id === null}
      onPress={() => id !== null && onStep(id)}
      activeOpacity={0.6}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: id === null }}
    >
      <Ionicons name={icon} size={17} color={COLORS.ink700} />
    </StepButton>
  );
  return (
    <Steps>
      {button(prevId, 'chevron-back', '이전 장소')}
      <TopLabel accessibilityLabel={`${total}곳 중 ${position}번째`}>
        {position} / {total}
      </TopLabel>
      {button(nextId, 'chevron-forward', '다음 장소')}
    </Steps>
  );
}

const FACTS_FAILED = '운영 정보를 불러오지 못했어요';

function Facts({ info }: { info: PlacePeekInfo }) {
  switch (info.factsState) {
    case 'loading':
      return (
        <FactArea accessible accessibilityLabel="운영 정보를 불러오는 중">
          <SkeletonBox width={84} height={12} radius={6} />
          <SkeletonBox width={64} height={12} radius={6} />
          <SkeletonBox width={64} height={12} radius={6} />
        </FactArea>
      );
    case 'empty':
      return (
        <FactArea>
          <FactNotice>운영시간과 휴무일은 아직 확인되지 않았어요</FactNotice>
        </FactArea>
      );
    case 'error':
      return (
        <FactArea>
          <FactNotice accessibilityLiveRegion="polite">{FACTS_FAILED}</FactNotice>
          <TouchableOpacity
            onPress={info.retry}
            activeOpacity={0.6}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="운영 정보 다시 불러오기"
          >
            <RetryLabel>다시 불러오기</RetryLabel>
          </TouchableOpacity>
        </FactArea>
      );
    case 'ready':
      return (
        <FactArea>
          {info.facts.map(({ kind, icon, text, accessibilityLabel }) => (
            <Fact key={kind} accessible accessibilityLabel={accessibilityLabel}>
              <Ionicons name={icon} size={15} color={COLORS.gray500} />
              <FactLabel numberOfLines={1}>{text}</FactLabel>
            </Fact>
          ))}
        </FactArea>
      );
  }
}

// 지도에서 핀을 누르면 상세 화면보다 먼저 나오는 간단 정보.
export function MapPlacePeek({
  place,
  backLabel,
  ctx,
  step,
  disabled,
  onToggle,
  onSwap,
  onPressDetail,
  onStep,
  onClose,
}: MapPlacePeekProps) {
  const { content, number, reason, steps } = place;
  const info = usePlacePeek(content);
  const { showAdd, added, gone } = cardActionState(content, ctx);
  const addMode = cardAddMode(step, { showAdd, added });
  useIosAnnouncement(info.factsState === 'error' && !gone ? FACTS_FAILED : null);
  const category = CATEGORIES.find(({ id }) => id === content.category);
  const meta = peekMeta(content);
  const description = reason ?? info.summary;

  // 핀은 지도 안에 있어 화면 읽기의 초점이 여기로 오지 않는다. 무엇이 열렸는지 말해 준다.
  const { id, name } = content;
  // biome-ignore lint/correctness/useExhaustiveDependencies: 이름이 같은 다른 장소로 바뀌어도 알린다
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(`${name} 간단 정보`);
  }, [id, name]);

  return (
    <MapCard>
      {backLabel !== null || steps ? (
        <TopRow>
          {backLabel !== null ? (
            <BackButton
              onPress={onClose}
              activeOpacity={0.6}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel={
                backLabel.endsWith('돌아가기') ? backLabel : `${backLabel}으로 돌아가기`
              }
            >
              <Ionicons name="chevron-back" size={17} color={COLORS.ink700} />
              <TopLabel>{backLabel}</TopLabel>
            </BackButton>
          ) : (
            <RecommendedLabel>추천 {steps?.total}곳</RecommendedLabel>
          )}
          {steps ? <StepControl steps={steps} onStep={onStep} /> : null}
        </TopRow>
      ) : null}
      <Main>
        <View>
          <PhotoFrame accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {/* 사진이 없거나 못 받으면 분류 그림이 그대로 보인다. */}
            <Ionicons
              name={category?.icon ?? 'location-outline'}
              size={24}
              color={COLORS.gray500}
            />
            {info.imageUrl ? (
              <Image
                key={info.imageUrl}
                source={{ uri: info.imageUrl }}
                style={StyleSheet.absoluteFill}
                accessibilityIgnoresInvertColors
              />
            ) : null}
          </PhotoFrame>
          {number !== null ? (
            <NumberBadge>
              <NumberLabel allowFontScaling={false} accessibilityLabel={`지도 ${number}번`}>
                {number}
              </NumberLabel>
            </NumberBadge>
          ) : null}
        </View>
        <Info>
          <Name numberOfLines={2} accessibilityRole="header">
            {name}
          </Name>
          {meta ? <Meta numberOfLines={1}>{meta}</Meta> : null}
          {/* 추천한 이유는 여기서 끝까지 읽을 수 있게 한 줄 더 준다. */}
          {description ? (
            <Description numberOfLines={reason ? 3 : 2}>{description}</Description>
          ) : null}
        </Info>
        {backLabel === null ? (
          <MapCardClose accessibilityLabel="장소 정보 닫기" onPress={onClose} />
        ) : null}
      </Main>
      {gone ? (
        <FactArea>
          <FactNotice>{GONE_TEXT}</FactNotice>
        </FactArea>
      ) : (
        <>
          <Facts info={info} />
          <MapCardActions>
            {addMode === 'swap' ? (
              <MapCardButton
                label={SWAP_LABEL}
                primary
                disabled={disabled}
                accessibilityLabel={`${name} ${SWAP_LABEL}`}
                onPress={() => onSwap(content)}
              />
            ) : null}
            {addMode === 'add' ? (
              <MapCardButton
                label={added ? '담았어요' : '바구니에 담기'}
                icon={added ? 'checkmark' : undefined}
                primary={!added}
                disabled={disabled}
                selected={added}
                accessibilityLabel={`${name} ${added ? '바구니에서 빼기' : '바구니에 담기'}`}
                onPress={() => onToggle(content)}
              />
            ) : null}
            <MapCardButton
              label="자세히 보기"
              accessibilityLabel={`${name} 자세히 보기`}
              accessibilityHint="장소 상세를 열어요"
              onPress={() => onPressDetail(id)}
            />
          </MapCardActions>
        </>
      )}
    </MapCard>
  );
}
