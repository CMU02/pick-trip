import { useEffect, useSyncExternalStore } from 'react';
import { Keyboard, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { APP_BAR_HEIGHT } from '../../constants/layout';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import { announceOnIos } from '../../hooks/useIosAnnouncement';
import { useToast } from '../../hooks/useToast';
import { MAX_REPORT_DETAIL } from '../../services/reportService';
import { reportSheet } from '../../services/reportSheet';
import type { ReportReason } from '../../types/report';
import { reportCopy } from '../../utils/reportContent';
import { BottomSheetModal, SheetButtons } from '../molecules/BottomSheetModal';

const REASONS: { id: ReportReason; label: string }[] = [
  { id: 'OFFENSIVE', label: '불쾌하거나 부적절해요' },
  { id: 'DANGEROUS', label: '위험한 행동을 권해요' },
  { id: 'INACCURATE', label: '사실과 달라요' },
  { id: 'OTHER', label: '다른 문제예요' },
];

const Guide = styled(Text).attrs(WORD_WRAP)`
  margin-bottom: 10px;
  font-family: ${FONT.regular};
  font-size: 14px;
  line-height: 21px;
  color: ${COLORS.ink700};
`;

const Reason = styled(TouchableOpacity)`
  min-height: 44px;
  padding: 6px 0;
  flex-direction: row;
  align-items: center;
  gap: 10px;
  border-bottom-width: 1px;
  border-bottom-color: ${COLORS.lineCard};
`;

const Radio = styled(View)<{ $on: boolean }>`
  width: 20px;
  height: 20px;
  border-radius: 10px;
  align-items: center;
  justify-content: center;
  border-width: 2px;
  border-color: ${({ $on }) => ($on ? COLORS.coral600 : COLORS.ink500)};
`;

const RadioDot = styled(View)`
  width: 10px;
  height: 10px;
  border-radius: 5px;
  background-color: ${COLORS.coral600};
`;

const ReasonLabel = styled(Text)`
  flex: 1;
  font-family: ${FONT.regular};
  font-size: 15px;
  line-height: 21px;
  color: ${COLORS.ink900};
`;

const Detail = styled(TextInput).attrs({ placeholderTextColor: '#767676' })`
  min-height: 58px;
  max-height: 120px;
  margin-top: 10px;
  padding: 10px;
  border-width: 1px;
  border-color: ${COLORS.lineStrong};
  border-radius: 12px;
  font-family: ${FONT.regular};
  font-size: 16px;
  color: ${COLORS.ink900};
`;

const ErrorText = styled(Text).attrs(WORD_WRAP)`
  margin-top: 10px;
  font-family: ${FONT.medium};
  font-size: 14px;
  line-height: 20px;
  color: ${COLORS.coral600};
`;

// 신고 창과 결과 안내. 어느 화면의 깃발이든 여기 하나를 연다(App.tsx).
export function ReportHost() {
  const insets = useSafeAreaInsets();
  const state = useSyncExternalStore(reportSheet.subscribe, reportSheet.getState);
  const { showToast, toast } = useToast(insets.top + APP_BAR_HEIGHT + 8, { dark: true });
  const { open, subject, reason, detail, status, notice } = state;
  const sending = status === 'sending';
  const error = reportSheet.errorText();

  useEffect(() => {
    if (!notice) return;
    showToast(notice.text);
    announceOnIos(notice.text);
  }, [notice, showToast]);
  useEffect(() => {
    if (open) Keyboard.dismiss();
  }, [open]);
  useEffect(() => {
    if (error) announceOnIos(error);
  }, [error]);

  const { title, guide } = reportCopy(subject);

  return (
    <>
      {toast}
      <BottomSheetModal
        visible={open}
        title={title}
        followKeyboard
        onClose={reportSheet.close}
        footer={
          <>
            {error && (
              <ErrorText accessibilityLiveRegion="assertive" accessibilityRole="alert">
                {error}
              </ErrorText>
            )}
            <SheetButtons
              cancelLabel="취소"
              confirmLabel={sending ? '보내는 중' : '신고하기'}
              cancelDisabled={sending}
              confirmDisabled={sending || reason === null}
              onCancel={reportSheet.close}
              onConfirm={reportSheet.submit}
            />
          </>
        }
      >
        <Guide>{guide}</Guide>
        <View accessibilityRole="radiogroup">
          {REASONS.map(({ id, label }) => (
            <Reason
              key={id}
              disabled={sending}
              onPress={() => reportSheet.pickReason(id)}
              activeOpacity={0.7}
              accessibilityRole="radio"
              accessibilityState={{ checked: reason === id, disabled: sending }}
            >
              <Radio $on={reason === id}>{reason === id && <RadioDot />}</Radio>
              <ReasonLabel>{label}</ReasonLabel>
            </Reason>
          ))}
        </View>
        <Detail
          value={detail}
          onChangeText={reportSheet.writeDetail}
          editable={!sending}
          multiline
          textAlignVertical="top"
          maxLength={MAX_REPORT_DETAIL}
          placeholder="자세한 내용(선택)"
          accessibilityLabel="자세한 내용, 선택"
        />
      </BottomSheetModal>
    </>
  );
}
