import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import {
  type ParamListBase,
  useFocusEffect,
  useIsFocused,
  useNavigation,
} from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  ScrollView,
  type ScrollViewInstance,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import styled from 'styled-components';
import { GlassBottomFade } from '../components/atoms/GlassBottomFade';
import { HeadPillButton } from '../components/dami/TalkHeadButtons';
import { ConfirmModal } from '../components/molecules/ConfirmModal';
import { FloatingAppBar } from '../components/molecules/FloatingAppBar';
import { ScreenHeader } from '../components/molecules/ScreenHeader';
import { TalkConversation } from '../components/talk/TalkConversation';
import { TalkHead } from '../components/talk/TalkHead';
import { TalkList } from '../components/talk/TalkList';
import { TalkUndoPill } from '../components/talk/TalkUndoPill';
import {
  isViewingTalk,
  removeAllMessage,
  talkBackStep,
  talkHeadActions,
} from '../components/talk/talkRules';
import { COLORS } from '../constants/colors';
import {
  APP_BAR_HEIGHT,
  SCREEN_SIDE_PADDING,
  SCROLL_END_GAP,
  TAB_BAR_CLEARANCE,
  TAB_BAR_GAP,
  TAB_BAR_TOTAL,
} from '../constants/layout';
import { useDamiTalk } from '../contexts/DamiChatContext';
import { useToast } from '../hooks/useToast';
import { useTopFade } from '../hooks/useTopFade';
import { LIQUID_GLASS } from '../services/liquidGlass';
import { glassBottomClearance, glassTopContentInset } from '../utils/glassLayout';

interface TalkScreenProps {
  // 홈으로 간다. 대화는 이 화면이 먼저 비운다.
  onStartNew: () => void;
  // 홈 지도에서 이 대화를 펼친다.
  onShowMap: () => void;
  onPlan: () => void;
  onBrowse: () => void;
  onOpenBasket: () => void;
  onLogin: () => void;
  onPressDetail: (contentId: string) => void;
}

const Screen = styled(KeyboardAvoidingView)`
  flex: 1;
  background-color: ${COLORS.white};
`;

const FILL = { flex: 1 } as const;
const HIDDEN = { display: 'none' } as const;

// 하단 탭 '대화'. 지난 대화 목록을 보여 주고, 하나를 열면 같은 화면에서 이어 간다.
export function TalkScreen({
  onStartNew,
  onShowMap,
  onPlan,
  onBrowse,
  onOpenBasket,
  onLogin,
  onPressDetail,
}: TalkScreenProps) {
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const navigation = useNavigation<BottomTabNavigationProp<ParamListBase>>();
  const { chat, talks } = useDamiTalk();
  const { showToast, toast } = useToast(insets.top + APP_BAR_HEIGHT + 8);
  // 유리 화면에서 본문 위에 떠 있는 앱 바의 실제 높이. 첫 측정 전에는 기본값을 쓴다.
  const [barHeight, setBarHeight] = useState(APP_BAR_HEIGHT);
  const listRef = useRef<ScrollViewInstance>(null);

  // 연 대화의 세대(talks.open)
  const [viewing, setViewing] = useState<number | null>(null);
  const showTalk = isViewingTalk(viewing, chat);
  // 목록은 감춰도 자리를 지키고, 대화는 열 때마다 새로 그린다.
  const listFade = useTopFade();
  const talkFade = useTopFade(showTalk ? chat.epoch : null);
  const { pending } = chat;
  const hasTalks = talks.status === 'ready' && talks.talks.length > 0;
  const [editing, setEditing] = useState(false);
  // 비었거나 답을 기다리면 편집을 끝낸다. 되돌리거나 답이 온 뒤에 저절로 다시 켜지지 않는다.
  if (editing && (!hasTalks || pending)) setEditing(false);
  const actions = talkHeadActions({ hasTalks, waiting: pending, editing });
  const [confirmingAll, setConfirmingAll] = useState(false);

  const { dismissRemoved } = talks;
  const openTalk = async (id: string) => {
    const epoch = await talks.open(id);
    if (epoch === null) return;
    dismissRemoved();
    setEditing(false);
    setViewing(epoch);
  };
  const startNew = () => {
    if (!talks.startNew()) return;
    Keyboard.dismiss();
    onStartNew();
  };

  const back = talkBackStep({ viewing: showTalk, editing });
  const goBack = useCallback(() => {
    if (back === 'showList') setViewing(null);
    if (back === 'endEditing') setEditing(false);
  }, [back]);
  useFocusEffect(
    useCallback(() => {
      if (!back) return;
      const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
        goBack();
        return true;
      });
      return () => subscription.remove();
    }, [back, goBack]),
  );

  // 대화 탭을 한 번 더 누르면 목록으로, 목록에서는 맨 위로 간다. 다른 탭에서 올 때는 보던 대로 둔다.
  useEffect(
    () =>
      navigation.addListener('tabPress', () => {
        if (!navigation.isFocused()) return;
        if (showTalk) setViewing(null);
        else listRef.current?.scrollTo({ y: 0, animated: true });
      }),
    [navigation, showTalk],
  );

  // 화면을 떠나면 되돌리기를 닫는다.
  useFocusEffect(useCallback(() => dismissRemoved, [dismissRemoved]));

  const currentTalk = talks.talks.find((talk) => talk.id === talks.currentId);
  const barBottom = LIQUID_GLASS ? insets.bottom : TAB_BAR_TOTAL;

  return (
    // 유리 화면은 입력창을 키보드 높이로 직접 띄우므로 회피를 끈다(홈 대시보드와 같다).
    <Screen
      behavior="padding"
      keyboardVerticalOffset={-TAB_BAR_TOTAL}
      enabled={!LIQUID_GLASS && focused}
      style={{ paddingTop: LIQUID_GLASS ? 0 : insets.top }}
      onAccessibilityEscape={back ? goBack : undefined}
    >
      <FloatingAppBar
        scrolled={showTalk ? talkFade.scrolled : listFade.scrolled}
        onBarHeight={setBarHeight}
      >
        {showTalk ? (
          <TalkHead
            waiting={pending}
            onBack={goBack}
            onStartNew={startNew}
            onShowMap={() => {
              Keyboard.dismiss();
              onShowMap();
            }}
          />
        ) : (
          <ScreenHeader
            title="대화"
            actions={
              <>
                {actions.edit && <HeadPillButton label="편집" onPress={() => setEditing(true)} />}
                {actions.startNew && (
                  <HeadPillButton
                    label="새 대화"
                    icon="create-outline"
                    dimmed={pending}
                    hint={pending ? '담이가 답한 뒤에 시작할 수 있어요' : undefined}
                    onPress={startNew}
                  />
                )}
                {actions.removeAll && (
                  <>
                    <HeadPillButton
                      label="모두 지우기"
                      danger
                      onPress={() => setConfirmingAll(true)}
                    />
                    <HeadPillButton label="완료" onPress={() => setEditing(false)} />
                  </>
                )}
              </>
            }
          />
        )}
      </FloatingAppBar>
      {toast}

      {/* 대화를 보고 돌아와도 읽던 자리가 남도록 지우지 않고 감춘다. */}
      <View style={showTalk ? HIDDEN : FILL}>
        <ScrollView
          {...listFade.scrollProps}
          ref={listRef}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: SCREEN_SIDE_PADDING,
            paddingTop: LIQUID_GLASS ? glassTopContentInset(insets.top, barHeight, 0) : 0,
            paddingBottom: LIQUID_GLASS
              ? glassBottomClearance(40 + SCROLL_END_GAP, insets.bottom)
              : 40 + TAB_BAR_CLEARANCE,
          }}
        >
          <TalkList
            talks={talks}
            waiting={pending}
            editing={editing}
            onOpen={openTalk}
            onStartNew={startNew}
          />
        </ScrollView>
        {LIQUID_GLASS && <GlassBottomFade height={insets.bottom + 24} />}
        {talks.removed && (
          <TalkUndoPill
            key={talks.removed.talk.id}
            bottom={barBottom + TAB_BAR_GAP}
            onUndo={talks.undoRemove}
            onDismiss={dismissRemoved}
          />
        )}
      </View>
      {showTalk && (
        <TalkConversation
          key={chat.epoch}
          chat={chat}
          createdAt={currentTalk?.createdAt ?? null}
          topInset={LIQUID_GLASS ? glassTopContentInset(insets.top, barHeight, 0) : 0}
          insetBottom={insets.bottom}
          scrollProps={talkFade.scrollProps}
          notify={showToast}
          onPlan={onPlan}
          onBrowse={onBrowse}
          onOpenBasket={onOpenBasket}
          onLogin={onLogin}
          onPressDetail={onPressDetail}
        />
      )}

      <ConfirmModal
        visible={confirmingAll}
        title="대화를 모두 지울까요?"
        message={removeAllMessage(talks.talks.length, currentTalk !== undefined)}
        confirmLabel="모두 지우기"
        cancelLabel="그대로 두기"
        destructive
        onConfirm={() => {
          setConfirmingAll(false);
          talks.removeAll();
        }}
        onCancel={() => setConfirmingAll(false)}
      />
    </Screen>
  );
}
