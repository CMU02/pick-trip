import { Alert } from 'react-native';
import { toErrorMessage } from './apiError';
import { deleteItineraryPlan } from './itineraryService';
import { cancelTripReminder } from './notifications';

const deletingIds = new Set<string>();

// 저장한 여행을 서버에서 지운다. 서버에서 지워진 것을 확인한 뒤에만 onDeleted로 목록에서 뺀다.
// 같은 일정을 이미 지우는 중이면 아무것도 하지 않는다.
export async function deleteSavedItinerary(
  itineraryId: string,
  onDeleted: (itineraryId: string) => void,
): Promise<void> {
  if (deletingIds.has(itineraryId)) return;
  deletingIds.add(itineraryId);
  try {
    await deleteItineraryPlan(itineraryId);
    onDeleted(itineraryId);
    // 목록이 바뀌면 남은 일정만 다시 예약하므로, 지운 일정의 알림은 여기서 취소한다.
    await cancelTripReminder(itineraryId);
  } catch (error) {
    // 원인을 남기지 않으면 서버 응답인지 네트워크 문제인지 구분할 수 없다.
    console.warn('[itinerary] 일정 삭제 실패', { itineraryId, error });
    Alert.alert('일정을 지우지 못했어요', toErrorMessage(error, '잠시 후 다시 시도해주세요.'));
  } finally {
    deletingIds.delete(itineraryId);
  }
}
