import type { ItineraryStop, UnplacedPlace } from '../types/itinerary';
import { pickStillUnplaced } from './unplacedPlaces';

const unplaced: UnplacedPlace[] = [
  { contentId: 'a', title: '의신마을', reasonCode: 'CLOSED', message: '모두 휴무예요.' },
  { contentId: 'b', title: '쌍계사', reasonCode: 'NO_TIME', message: '시간이 모자라요.' },
];

function stop(contentId: string): ItineraryStop {
  return {
    contentId,
    day: 1,
    startTime: '10:00',
    endTime: '12:00',
    reason: '',
    addedByAi: false,
    addedForRest: false,
  };
}

describe('pickStillUnplaced', () => {
  it('일정에 없는 장소는 그대로 남긴다', () => {
    expect(pickStillUnplaced(unplaced, [stop('c')])).toEqual(unplaced);
  });

  it('사용자가 직접 일정에 더한 장소는 뺀다', () => {
    expect(pickStillUnplaced(unplaced, [stop('a')])).toEqual([unplaced[1]]);
  });
});
