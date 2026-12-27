import { DamiButton } from '../dami/DamiButton';
import { ActionRow } from '../dami/damiButtons';
import { DamiFloatingContext } from '../dami/damiFloating';
import { Appear } from '../dami/Entrance';
import type { AnswerButton } from './conversationRules';

interface MapAnswerButtonsProps {
  buttons: AnswerButton[];
  disabled: boolean;
  floating: boolean;
  onAddAll: () => void;
  onPlan: () => void;
  onUndo: () => void;
  onSend: (text: string) => void;
}

// 장소 카드 아래 버튼 줄.
export function MapAnswerButtons({
  buttons,
  disabled,
  floating,
  onAddAll,
  onPlan,
  onUndo,
  onSend,
}: MapAnswerButtonsProps) {
  if (!buttons.length) return null;
  const run = (action: AnswerButton['action']) => {
    switch (action.kind) {
      case 'addAll':
        return onAddAll();
      case 'plan':
        return onPlan();
      case 'undo':
        return onUndo();
      case 'say':
        return onSend(action.text);
    }
  };
  return (
    <DamiFloatingContext.Provider value={floating}>
      <Appear name="buttons">
        <ActionRow>
          {buttons.map(({ label, primary, action }) => (
            <DamiButton
              key={label}
              label={label}
              primary={primary}
              disabled={disabled}
              onPress={() => run(action)}
            />
          ))}
        </ActionRow>
      </Appear>
    </DamiFloatingContext.Provider>
  );
}
