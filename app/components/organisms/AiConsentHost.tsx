import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { AI_CONSENT_COPY, AI_CONSENT_WARNING } from '../../constants/aiConsentCopy';
import { COLORS } from '../../constants/colors';
import {
  PRIVACY_CHANGE_NOTICE,
  PRIVACY_LAST_UPDATED,
  PRIVACY_POLICY,
} from '../../constants/legalDocuments';
import { FONT } from '../../constants/typography';
import { useAiConsent } from '../../hooks/useAiConsent';
import { LegalDocumentScreen } from '../../screens/LegalDocumentScreen';
import { type AiConsentKind, aiConsent } from '../../services/aiConsent';
import { BottomSheetModal, SheetButtons } from '../molecules/BottomSheetModal';

const Paragraph = styled(Text)`
  margin-bottom: 10px;
  font-family: ${FONT.regular};
  font-size: 14px;
  line-height: 21px;
  color: ${COLORS.ink700};
`;

const Points = styled(View)`
  margin-bottom: 10px;
  gap: 4px;
`;

const Point = styled(View)`
  flex-direction: row;
  gap: 6px;
`;

const PointText = styled(Text)`
  flex-shrink: 1;
  font-family: ${FONT.regular};
  font-size: 14px;
  line-height: 21px;
  color: ${COLORS.ink700};
`;

const PolicyLink = styled(TouchableOpacity)`
  align-self: flex-start;
  min-height: 44px;
  justify-content: center;
`;

const PolicyLabel = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 14px;
  line-height: 21px;
  text-decoration-line: underline;
  color: ${COLORS.ink700};
`;

const PolicyHead = styled(View)`
  flex-direction: row;
  align-items: center;
  min-height: 56px;
  margin-bottom: 12px;
  border-bottom-width: 1px;
  border-bottom-color: ${COLORS.gray200};
`;

const PolicyBack = styled(TouchableOpacity)`
  width: 48px;
  height: 48px;
  align-items: center;
  justify-content: center;
`;

const PolicyTitle = styled(Text)`
  flex: 1;
  font-family: ${FONT.semibold};
  font-size: 17px;
  color: ${COLORS.gray900};
`;

// AI로 내용을 보내기 전의 동의 창. 어느 화면에서 묻든 여기 하나만 뜬다(App.tsx).
// 방침은 다른 화면으로 옮기지 않고 이 창 안에서 덮어 보여 준다. 그래야 돌아왔을 때 창과 하려던 일이 이어진다.
export function AiConsentHost() {
  const { asking } = useAiConsent();
  const [policyOpen, setPolicyOpen] = useState(false);
  // 창이 사라지는 동안에도 글이 바뀌지 않게 마지막 종류를 들고 있는다.
  const [kind, setKind] = useState<AiConsentKind>('chat');
  if (asking && asking !== kind) setKind(asking);
  if (!asking && policyOpen) setPolicyOpen(false);

  useEffect(() => {
    if (asking) Keyboard.dismiss();
  }, [asking]);

  const { title, intro, points } = AI_CONSENT_COPY[kind];
  const closePolicy = () => setPolicyOpen(false);

  return (
    <BottomSheetModal
      visible={asking !== null}
      title={title}
      onClose={policyOpen ? closePolicy : () => aiConsent.answer(false)}
      footer={
        <SheetButtons
          cancelLabel="나중에"
          confirmLabel="동의하고 시작"
          onCancel={() => aiConsent.answer(false)}
          onConfirm={() => aiConsent.answer(true)}
        />
      }
      cover={
        policyOpen ? (
          <>
            <PolicyHead>
              <PolicyBack
                onPress={closePolicy}
                activeOpacity={0.6}
                accessibilityRole="button"
                accessibilityLabel="동의 창으로 돌아가기"
              >
                <Ionicons
                  name={Platform.OS === 'android' ? 'arrow-back' : 'chevron-back'}
                  size={24}
                  color={COLORS.gray900}
                />
              </PolicyBack>
              <PolicyTitle accessibilityRole="header">개인정보처리방침</PolicyTitle>
            </PolicyHead>
            <LegalDocumentScreen
              sections={PRIVACY_POLICY}
              lastUpdated={PRIVACY_LAST_UPDATED}
              notice={PRIVACY_CHANGE_NOTICE}
            />
          </>
        ) : null
      }
    >
      <Paragraph>{intro}</Paragraph>
      <Points>
        {points.map((point) => (
          <Point key={point} accessible accessibilityLabel={point}>
            <PointText>·</PointText>
            <PointText>{point}</PointText>
          </Point>
        ))}
      </Points>
      <Paragraph>{AI_CONSENT_WARNING}</Paragraph>
      <PolicyLink
        onPress={() => setPolicyOpen(true)}
        activeOpacity={0.6}
        accessibilityRole="button"
        accessibilityHint="방침을 보고 이 창으로 돌아올 수 있어요"
      >
        <PolicyLabel>개인정보처리방침</PolicyLabel>
      </PolicyLink>
    </BottomSheetModal>
  );
}
