import { useNavigation } from '@react-navigation/native';
import type { StackNavigationProp } from '@react-navigation/stack';
import { useAppState } from '../contexts/AppStateContext';
import { requestItineraryConsent } from '../services/aiConsent';
import { startNewItinerary } from '../services/startNewItinerary';
import type { RootStackParamList } from '../types/navigation';

// 새 일정을 만들러 일정 화면으로 간다. 만들기 버튼은 모두 이 길을 거친다.
// 동의는 여기서 먼저 묻는다. 거절하면 아무것도 바꾸지 않아 누른 화면과 대화가 그대로 남는다.
export function useStartItinerary() {
  const {
    isGuest,
    setInitialStops,
    setInitialItineraryId,
    setInitialItineraryTitle,
    setSkipCompanion,
    getDecided,
    resetDamiChat,
  } = useAppState();
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  return async (from: 'dami' | 'basket') => {
    if (!(await requestItineraryConsent(isGuest))) return;
    startNewItinerary({
      setInitialStops,
      setInitialItineraryId,
      setInitialItineraryTitle,
      setSkipCompanion,
      skipCompanion: from === 'dami' && !getDecided().companion,
      resetDamiChat,
      navigate: () => navigation.navigate('Itinerary'),
    });
  };
}
