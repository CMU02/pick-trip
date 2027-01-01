import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import styled from 'styled-components';
import { COLORS } from '../../constants/colors';
import { STYLE_OPTIONS } from '../../constants/companions';
import { WORD_WRAP } from '../../constants/textWrap';
import { FONT } from '../../constants/typography';
import { useAppState } from '../../contexts/AppStateContext';
import { toSurfaceValues } from '../../hooks/useDamiChat';
import type { DamiCondition } from '../../types/dami';
import {
  CONDITION_TITLES,
  type ConditionChange,
  type ConditionEditState,
  conditionOptions,
  conditionRemoval,
  dateChange,
  styleChange,
} from '../../utils/mapConditionEdit';
import { toDateString } from '../../utils/tripDate';
import { visibleTrip } from '../../utils/tripDecided';
import { DatePickerPart } from '../dami/a2ui/DatePickerPart';
import { DamiAvatar } from '../dami/DamiAvatar';
import { DamiFloatingContext, FLOATING_BUTTON_SHADOW } from '../dami/damiFloating';
import { MapCard, MapCardActions, MapCardButton, MapCardClose, MapCardTitle } from './MapCard';

interface MapConditionEditorProps {
  condition: DamiCondition;
  // 고를 말에 없는 동행(chat.companionNote)
  companionNote: string | null;
  // 지도가 보이는 범위를 알려 주는지
  mapAvailable: boolean;
  // 바뀐 조건으로 다시 고를 추천이 있는지
  hasPlaces: boolean;
  // 다른 조건을 적용하는 동안(chat.pending)
  disabled: boolean;
  // 값이 달라졌을 때만 부른다. 바깥이 적용하고 닫은 뒤 prompt를 보낸다.
  onApply: (change: ConditionChange) => void;
  // 닫기와 '이미 고른 것'을 눌렀을 때
  onClose: () => void;
  // 달력에서 떠나는 날만 고른 동안의 날짜
  onDateDraft?: (startDate: string | null) => void;
}

const Header = styled(View)`
  flex-direction: row;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
`;

const Options = styled(View)`
  flex-direction: row;
  flex-wrap: wrap;
  gap: 8px;
`;

const Option = styled(TouchableOpacity)<{ $selected: boolean }>`
  min-height: 42px;
  padding: 8px ${({ $selected }) => ($selected ? 15 : 16)}px;
  border-radius: 21px;
  border-width: ${({ $selected }) => ($selected ? 2 : 1)}px;
  border-color: ${({ $selected }) => ($selected ? COLORS.coral500 : COLORS.lineStrong)};
  background-color: ${COLORS.white};
  flex-direction: row;
  align-items: center;
  gap: 5px;
  opacity: ${({ disabled }) => (disabled ? 0.4 : 1)};
`;

const OptionLabel = styled(Text)<{ $selected: boolean }>`
  flex-shrink: 1;
  font-family: ${FONT.semibold};
  font-size: 13.5px;
  line-height: 18px;
  color: ${({ $selected }) => ($selected ? COLORS.coral700 : COLORS.ink900)};
`;

const RemoveButton = styled(TouchableOpacity)`
  align-self: flex-start;
  min-height: 32px;
  margin-top: 10px;
  padding-vertical: 6px;
  justify-content: center;
  opacity: ${({ disabled }) => (disabled ? 0.4 : 1)};
`;

const RemoveLabel = styled(Text)`
  font-family: ${FONT.regular};
  font-size: 13px;
  line-height: 18px;
  color: ${COLORS.ink700};
  text-decoration-line: underline;
`;

const DateEditor = styled(View)`
  gap: 10px;
`;

const AskRow = styled(View)`
  flex-direction: row;
  align-items: flex-start;
  gap: 8px;
`;

const AskBubble = styled(View)`
  flex-shrink: 1;
  padding: 10px 15px;
  border-radius: 20px;
  border-top-left-radius: 6px;
  background-color: ${COLORS.white};
`;

const AskText = styled(Text).attrs(WORD_WRAP)`
  font-family: ${FONT.regular};
  font-size: 15px;
  line-height: 22px;
  color: ${COLORS.ink900};
`;

const RoundClose = styled(TouchableOpacity)`
  width: 36px;
  height: 36px;
  margin-left: auto;
  border-radius: 18px;
  align-items: center;
  justify-content: center;
  background-color: ${COLORS.white};
`;

interface OptionChipProps {
  label: string;
  selected: boolean;
  disabled: boolean;
  onPress: () => void;
}

function OptionChip({ label, selected, disabled, onPress }: OptionChipProps) {
  return (
    <Option
      $selected={selected}
      disabled={disabled}
      onPress={onPress}
      activeOpacity={0.8}
      hitSlop={2}
      accessibilityRole="button"
      accessibilityState={{ selected, disabled }}
    >
      {selected ? <Ionicons name="checkmark" size={15} color={COLORS.coral700} /> : null}
      <OptionLabel $selected={selected}>{label}</OptionLabel>
    </Option>
  );
}

// 조건 칩을 눌렀을 때 그 조건 하나를 고친다. 상태를 직접 바꾸지 않고 바꿀 내용만 넘긴다.
export function MapConditionEditor(props: MapConditionEditorProps) {
  // 다른 조건으로 옮기면 고르던 스타일을 버린다.
  return props.condition === 'TRIP_DATE' ? (
    <DateConditionEditor {...props} />
  ) : (
    <ChoiceConditionEditor key={props.condition} {...props} condition={props.condition} />
  );
}

function ChoiceConditionEditor({
  condition,
  companionNote,
  mapAvailable,
  disabled,
  onApply,
  onClose,
}: MapConditionEditorProps & { condition: Exclude<DamiCondition, 'TRIP_DATE'> }) {
  const app = useAppState();
  const trip = visibleTrip(app, app.decided);
  const state: ConditionEditState = {
    regionId: trip.selectedRegions[0] ?? null,
    companion: trip.companion,
    companionNote,
    travelModes: trip.travelModes,
    stylePrefs: trip.stylePrefs,
    hasBasketItems: trip.hasBasketItems,
    mapAvailable,
  };
  // 스타일은 여러 개를 고르므로 바로 바꾸지 않고 모아 둔다.
  const [styles, setStyles] = useState(trip.stylePrefs);
  const pick = (change: ConditionChange | null) => (change ? onApply(change) : onClose());
  const removal = conditionRemoval(condition, state);

  return (
    <MapCard>
      <Header>
        <MapCardTitle accessibilityRole="header">{CONDITION_TITLES[condition]}</MapCardTitle>
        <MapCardClose accessibilityLabel="조건 고치기 닫기" onPress={onClose} />
      </Header>
      <Options>
        {condition === 'STYLES'
          ? STYLE_OPTIONS.map(({ id, label }) => (
              <OptionChip
                key={id}
                label={label}
                selected={styles.includes(id)}
                disabled={disabled}
                onPress={() =>
                  setStyles((prev) =>
                    prev.includes(id) ? prev.filter((style) => style !== id) : [...prev, id],
                  )
                }
              />
            ))
          : conditionOptions(condition, state).map(({ key, label, selected, change }) => (
              <OptionChip
                key={key}
                label={label}
                selected={selected}
                disabled={disabled}
                onPress={() => pick(change)}
              />
            ))}
      </Options>
      {condition === 'STYLES' ? (
        <MapCardActions>
          <MapCardButton
            label="이대로 다시 고르기"
            primary
            disabled={disabled}
            onPress={() => pick(styleChange(styles, trip.stylePrefs))}
          />
        </MapCardActions>
      ) : null}
      {removal ? (
        <RemoveButton
          disabled={disabled}
          onPress={() => onApply(removal)}
          activeOpacity={0.6}
          hitSlop={{ top: 4, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityState={{ disabled }}
        >
          <RemoveLabel>이 조건 빼기</RemoveLabel>
        </RemoveButton>
      ) : null}
    </MapCard>
  );
}

// 날짜는 대화의 달력을 그대로 쓴다. 날짜 빼기는 입력창 위 '날짜는 나중에' 칩이 맡는다.
function DateConditionEditor({
  hasPlaces,
  disabled,
  onApply,
  onClose,
  onDateDraft,
}: MapConditionEditorProps) {
  const app = useAppState();
  const trip = visibleTrip(app, app.decided);
  return (
    <DamiFloatingContext.Provider value={true}>
      <DateEditor pointerEvents="box-none">
        <AskRow pointerEvents="box-none">
          <DamiAvatar mood="happy" />
          <AskBubble style={FLOATING_BUTTON_SHADOW}>
            <AskText accessibilityRole="header">
              {trip.tripDate ? CONDITION_TITLES.TRIP_DATE : '언제 떠나세요?'}
            </AskText>
          </AskBubble>
          <RoundClose
            style={FLOATING_BUTTON_SHADOW}
            onPress={onClose}
            activeOpacity={0.7}
            hitSlop={4}
            accessibilityRole="button"
            accessibilityLabel="조건 고치기 닫기"
          >
            <Ionicons name="close" size={20} color={COLORS.ink700} />
          </RoundClose>
        </AskRow>
        <DatePickerPart
          values={toSurfaceValues(trip)}
          today={toDateString(new Date())}
          disabled={disabled}
          onApply={(startDate, nights) => {
            const change = dateChange(startDate, nights, trip.tripDate, hasPlaces);
            if (change) onApply(change);
            else onClose();
          }}
          onDraftChange={onDateDraft}
        />
      </DateEditor>
    </DamiFloatingContext.Provider>
  );
}
