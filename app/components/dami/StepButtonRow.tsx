import { DamiButton } from './DamiButton';
import { ActionRow } from './damiButtons';
import { Appear } from './Entrance';
import type { StepButton } from './stepButtons';

interface StepButtonRowProps {
  buttons: StepButton[];
  disabled: boolean;
  onPress: (action: StepButton['action']) => void;
}

// 대시보드 대화의 단계 버튼 줄. 지도와 대화 탭은 MapAnswerButtons가 그린다.
export function StepButtonRow({ buttons, disabled, onPress }: StepButtonRowProps) {
  if (!buttons.length) return null;
  return (
    <Appear name="place-actions">
      <ActionRow>
        {buttons.map((button) => (
          <DamiButton
            key={button.label}
            label={button.label}
            primary={button.primary}
            disabled={disabled || button.disabled}
            onPress={() => onPress(button.action)}
          />
        ))}
      </ActionRow>
    </Appear>
  );
}
