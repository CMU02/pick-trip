import { Alert } from 'react-native';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// biome-ignore lint/style/useNamingConvention: react-native의 export 이름 그대로다
vi.mock('react-native', () => ({ Alert: { alert: vi.fn() } }));
vi.mock('expo-secure-store', () => ({
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
}));
vi.mock('./notifications', () => ({ cancelTripReminder: vi.fn(async () => {}) }));

const { apiClient, toApiError } = await import('./apiClient');
const { cancelTripReminder } = await import('./notifications');
const { deleteSavedItinerary } = await import('./deleteSavedItinerary');

const onDeleted = vi.fn();

describe('deleteSavedItinerary', () => {
  beforeEach(() => {
    vi.mocked(cancelTripReminder).mockResolvedValue(undefined);
  });

  it('서버에서 지운 뒤에 목록에서 빼고 리마인더를 취소한다', async () => {
    let finish!: () => void;
    const request = vi
      .spyOn(apiClient, 'delete')
      .mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));

    const deleting = deleteSavedItinerary('trip-1', onDeleted);
    expect(request).toHaveBeenCalledWith('/itineraries/trip-1');
    expect(onDeleted).not.toHaveBeenCalled();

    finish();
    await deleting;
    expect(onDeleted).toHaveBeenCalledExactlyOnceWith('trip-1');
    expect(cancelTripReminder).toHaveBeenCalledWith('trip-1');
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('서버에 이미 없는 일정도 지운 것으로 본다', async () => {
    vi.spyOn(apiClient, 'delete').mockRejectedValue(
      toApiError({ code: 'ITINERARY_NOT_FOUND', message: '일정을 찾을 수 없습니다.' }),
    );

    await deleteSavedItinerary('trip-1', onDeleted);

    expect(onDeleted).toHaveBeenCalledExactlyOnceWith('trip-1');
    expect(Alert.alert).not.toHaveBeenCalled();
  });

  it('실패하면 목록과 리마인더를 그대로 두고 알리며, 다시 지울 수 있다', async () => {
    const request = vi
      .spyOn(apiClient, 'delete')
      .mockRejectedValueOnce(
        toApiError({ code: 'NETWORK_ERROR', message: '인터넷 연결을 확인해주세요.' }),
      )
      .mockResolvedValueOnce({});

    await deleteSavedItinerary('trip-1', onDeleted);
    expect(onDeleted).not.toHaveBeenCalled();
    expect(cancelTripReminder).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledExactlyOnceWith(
      '일정을 지우지 못했어요',
      '인터넷 연결을 확인해주세요.',
    );

    await deleteSavedItinerary('trip-1', onDeleted);
    expect(request).toHaveBeenCalledTimes(2);
    expect(onDeleted).toHaveBeenCalledExactlyOnceWith('trip-1');
  });

  it('지우는 중에 다시 눌러도 요청은 한 번만 보낸다', async () => {
    const request = vi.spyOn(apiClient, 'delete').mockResolvedValue({});

    await Promise.all([
      deleteSavedItinerary('trip-1', onDeleted),
      deleteSavedItinerary('trip-1', onDeleted),
      deleteSavedItinerary('trip-2', onDeleted),
    ]);

    expect(request.mock.calls).toEqual([['/itineraries/trip-1'], ['/itineraries/trip-2']]);
    expect(onDeleted).toHaveBeenCalledTimes(2);
  });
});
