import { describe, expect, it, vi } from 'vitest';
import { startNewItinerary } from './startNewItinerary';

describe('startNewItinerary', () => {
  it('저장한 일정 값과 담이 대화를 모두 비운 뒤에 일정 화면으로 간다', () => {
    const calls: string[] = [];
    const setInitialStops = vi.fn(() => calls.push('stops'));
    const setInitialItineraryId = vi.fn(() => calls.push('id'));
    const setInitialItineraryTitle = vi.fn(() => calls.push('title'));
    const resetDamiChat = vi.fn(() => calls.push('dami'));
    const navigate = vi.fn(() => calls.push('navigate'));

    startNewItinerary({
      setSkipCompanion: () => calls.push('skip'),
      skipCompanion: false,
      setInitialStops,
      setInitialItineraryId,
      setInitialItineraryTitle,
      resetDamiChat,
      navigate,
    });

    expect(setInitialStops).toHaveBeenCalledWith(undefined);
    expect(setInitialItineraryId).toHaveBeenCalledWith(undefined);
    expect(setInitialItineraryTitle).toHaveBeenCalledWith(undefined);
    expect(resetDamiChat).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(calls.at(-1)).toBe('navigate');
    expect(calls).toHaveLength(6);
  });

  it.each([true, false])(
    'itineraryCompanion_fromDami: 동행을 뺄지(%s)를 대화를 비우기 전에 남긴다',
    (skipCompanion) => {
      const calls: string[] = [];
      startNewItinerary({
        setInitialStops: () => {},
        setInitialItineraryId: () => {},
        setInitialItineraryTitle: () => {},
        setSkipCompanion: (value) => calls.push(`skip:${value}`),
        skipCompanion,
        resetDamiChat: () => calls.push('dami'),
        navigate: () => {},
      });

      // 대화를 비우면 정한 값이 지워지므로 그 전에 남긴다.
      expect(calls).toEqual([`skip:${skipCompanion}`, 'dami']);
    },
  );
});
