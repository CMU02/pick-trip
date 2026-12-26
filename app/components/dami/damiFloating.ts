import { createContext, useContext } from 'react';

// 지도 위에서는 카드와 버튼을 말풍선 안이 아니라 하나씩 띄운다. true면 테두리 대신 그림자를 쓴다.
export const DamiFloatingContext = createContext(false);
export const useDamiFloating = () => useContext(DamiFloatingContext);

export const FLOATING_CARD_SHADOW = {
  shadowColor: '#000000',
  shadowOpacity: 0.16,
  shadowRadius: 10,
  shadowOffset: { width: 0, height: 6 },
  elevation: 6,
} as const;

export const FLOATING_BUTTON_SHADOW = {
  shadowColor: '#000000',
  shadowOpacity: 0.14,
  shadowRadius: 6,
  shadowOffset: { width: 0, height: 3 },
  elevation: 4,
} as const;

// 지도가 비치면 글자가 안 읽혀서, 막힌 주 버튼은 투명도 대신 옅은 색으로 그린다.
export const FLOATING_PRIMARY_DISABLED = '#F1B5B0';
