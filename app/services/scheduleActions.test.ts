import type { ItineraryStop } from '../types/itinerary';
import { generateItinerary } from './generateItinerary';
import { addStop, moveStop, removeStop, swapStops } from './scheduleActions';

function makeStops(): ItineraryStop[] {
  return [
    {
      contentId: 'a',
      day: 1,
      startTime: '10:00',
      endTime: '12:00',
      reason: 'r-a',
      addedByAi: false,
      addedForRest: false,
    },
    {
      contentId: 'b',
      day: 1,
      startTime: '12:00',
      endTime: '14:00',
      reason: 'r-b',
      addedByAi: false,
      addedForRest: false,
    },
    {
      contentId: 'c',
      day: 2,
      startTime: '10:00',
      endTime: '12:00',
      reason: 'r-c',
      addedByAi: false,
      addedForRest: false,
    },
  ];
}

describe('moveStop', () => {
  it('같은 날 안에서 순서를 앞으로 당기면 시간이 재계산된다', () => {
    const result = moveStop(makeStops(), 'b', 'up');
    const first = result.find((s) => s.day === 1 && s.startTime === '10:00');
    expect(first?.contentId).toBe('b');
  });

  it('날의 첫 번째 스탑을 위로 옮기면 원래 배열이 그대로 반환된다', () => {
    const stops = makeStops();
    const result = moveStop(stops, 'a', 'up');
    expect(result).toEqual(stops);
  });
});

describe('removeStop', () => {
  it('해당 스탑을 제거하고 남은 스탑의 시간을 다시 채운다', () => {
    const result = removeStop(makeStops(), 'a');
    expect(result.find((s) => s.contentId === 'a')).toBeUndefined();
    const remainingDay1 = result.find((s) => s.contentId === 'b');
    expect(remainingDay1?.startTime).toBe('10:00');
  });
});

describe('addStop', () => {
  it('지정한 날짜 끝에 스탑을 추가한다', () => {
    const result = addStop(makeStops(), 'd', 1);
    const added = result.find((s) => s.contentId === 'd');
    expect(added?.day).toBe(1);
    expect(added?.startTime).toBe('14:00');
  });
});

describe('swapStops', () => {
  it('같은 날 안에서 두 스탑의 순서를 맞바꾼다', () => {
    const result = swapStops(makeStops(), 1, 'a', 'b');
    const first = result.find((s) => s.day === 1 && s.startTime === '10:00');
    expect(first?.contentId).toBe('b');
    const second = result.find((s) => s.day === 1 && s.startTime === '12:00');
    expect(second?.contentId).toBe('a');
  });

  it('존재하지 않는 contentId면 원래 배열을 그대로 반환한다', () => {
    const stops = makeStops();
    const result = swapStops(stops, 1, 'a', 'z');
    expect(result).toEqual(stops);
  });

  // 리뷰에서 지적된 회귀: dayStartTimes(예: 07:00)·desiredStayMinutes(예: 30분)가 반영된
  // 실제 서버 시간이 재정렬 한 번에 10:00부터 2시간 슬롯으로 덮어써지던 문제.
  it('실제 서버 시간(다른 시작 시각·다른 체류시간)을 순서만 바꾸고 그대로 유지한다', () => {
    const stops: ItineraryStop[] = [
      {
        contentId: 'a',
        day: 1,
        startTime: '07:00',
        endTime: '07:30',
        reason: 'r-a',
        addedByAi: false,
        addedForRest: false,
      },
      {
        contentId: 'b',
        day: 1,
        startTime: '07:30',
        endTime: '09:30',
        reason: 'r-b',
        addedByAi: false,
        addedForRest: false,
      },
    ];

    const result = swapStops(stops, 1, 'a', 'b');

    const b = result.find((s) => s.contentId === 'b');
    const a = result.find((s) => s.contentId === 'a');
    // b가 앞으로 오면서 하루 시작 시각(07:00)을 그대로 물려받고, b 자신의 체류시간(2시간)은 유지된다.
    expect(b).toMatchObject({ startTime: '07:00', endTime: '09:00' });
    // a는 b 뒤로 밀리되, a 자신의 체류시간(30분)은 그대로다.
    expect(a).toMatchObject({ startTime: '09:00', endTime: '09:30' });
  });
});

describe('자정을 넘기는 날', () => {
  const lateStops = () =>
    generateItinerary({
      selectedIds: ['a', 'b', 'c'],
      priorities: {},
      totalDays: 1,
      stayMinutes: { a: 180, b: 180, c: 30 },
      dayStartTimes: { 1: '20:00' },
    }).stops;
  const timesOf = (stops: ItineraryStop[]) =>
    stops.map((stop) => [stop.contentId, stop.startTime, stop.endTime]);

  it('순서를 바꿔도 시각이 되감기지 않는다', () => {
    expect(timesOf(moveStop(lateStops(), 'c', 'up'))).toEqual([
      ['a', '20:00', '23:00'],
      ['c', '23:00', '23:30'],
      ['b', '23:30', ''],
    ]);
  });

  it('시각이 비었던 장소도 앞으로 오면 머무는 시간이 그대로다', () => {
    const once = moveStop(lateStops(), 'c', 'up');
    expect(timesOf(removeStop(once, 'a'))).toEqual([
      ['c', '20:00', '20:30'],
      ['b', '20:30', '23:30'],
    ]);
  });
});

describe('편집 뒤 장소별 메모', () => {
  const closed = '방문 예정일이 휴무일입니다.';
  const waiting = '개장 전 도착이라 12:00까지 대기가 필요합니다.';
  const overtime = '운영시간(~14:00)을 넘겨 관람이 어려울 수 있습니다.';

  function makeNotedStops(): ItineraryStop[] {
    const [a, b, c] = makeStops();
    return [
      { ...a, notes: [closed] },
      { ...b, notes: [closed, waiting, overtime] },
      { ...c, notes: [waiting] },
    ];
  }
  const notesOf = (stops: ItineraryStop[], contentId: string) =>
    stops.find((s) => s.contentId === contentId)?.notes;

  it.each([
    ['순서 옮기기', () => moveStop(makeNotedStops(), 'b', 'up')],
    ['순서 맞바꾸기', () => swapStops(makeNotedStops(), 1, 'a', 'b')],
    ['앞 장소 빼기', () => removeStop(makeNotedStops(), 'a')],
  ])('%s로 시각이 바뀌면 시각을 말하는 메모만 지운다', (_, edit) => {
    expect(notesOf(edit(), 'b')).toEqual([closed]);
  });

  it('시각이 그대로인 장소의 메모는 남긴다', () => {
    const result = addStop(makeNotedStops(), 'd', 1);

    expect(notesOf(result, 'b')).toEqual([closed, waiting, overtime]);
    expect(notesOf(result, 'c')).toEqual([waiting]);
  });
});
