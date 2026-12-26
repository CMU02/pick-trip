import { COMPANIONS } from '../../../constants/companions';
import type { CompanionType } from '../../../types/companion';
import { DamiButton } from '../DamiButton';
import { ActionRow } from '../damiButtons';
import { useDamiFloating } from '../damiFloating';
import { PartCard, PartTitle } from './partStyles';

interface CompanionPickerPartProps {
  value: CompanionType | null;
  options: CompanionType[];
  disabled: boolean;
  // 지난 답이라 바깥이 이미 흐리면 칩 자체 흐림을 끈다(damiButtons)
  dimmedByParent?: boolean;
  onTap: (companion: CompanionType) => void;
}

// 동행 칩. 선택지는 서버가 고른 순서대로, 라벨은 앱 동행 화면(COMPANIONS)과 같다.
// 고른 칩을 다시 눌러도 해제하지 않는다(그 판단은 companionTapAction이 한다).
export function CompanionPickerPart({
  value,
  options,
  disabled,
  dimmedByParent = false,
  onTap,
}: CompanionPickerPartProps) {
  const floating = useDamiFloating();
  const choices = (
    <ActionRow accessibilityLabel="누구와 가세요?">
      {options.map((option) => {
        const label = COMPANIONS.find((companion) => companion.id === option)?.label;
        if (!label) return null;
        const selected = value === option;
        return (
          <DamiButton
            key={option}
            label={label}
            primary={selected}
            selected={selected}
            disabled={disabled}
            dimmedByParent={dimmedByParent}
            onPress={() => onTap(option)}
          />
        );
      })}
    </ActionRow>
  );
  // 지도 위에서는 담이 말풍선이 이미 물었으므로 고를 말만 띄운다.
  if (floating) return choices;
  return (
    <PartCard>
      <PartTitle>누구와 가세요?</PartTitle>
      {choices}
    </PartCard>
  );
}
