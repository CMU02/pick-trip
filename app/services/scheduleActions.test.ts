import type { ItineraryStop } from '../types/itinerary';
import type { DayRoute } from '../types/route';
import { generateItinerary } from './generateItinerary';
import { addStop, moveStop, removeStop, swapStops, withTravelTimes } from './scheduleActions';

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

describe('편집 뒤 이동 시간', () => {
  const at = (contentId: string, day: number, startTime: string, endTime: string) => ({
    contentId,
    day,
    startTime,
    endTime,
    reason: '',
    addedByAi: false,
    addedForRest: false,
  });
  // 서버가 이동 시간과 개장 대기까지 넣어 만든 시각.
  const aiStops = (): ItineraryStop[] => [
    at('a', 1, '09:00', '10:30'),
    at('b', 1, '11:27', '12:27'),
    at('c', 1, '13:03', '14:03'),
    at('d', 2, '10:00', '11:00'),
    at('e', 2, '11:40', '12:10'),
  ];
  const routeOf = (...legs: [string, string, number | null][]): DayRoute => ({
    distanceBasis: 'ROAD',
    legs: legs.map(([fromContentId, toContentId, durationMinutes]) => ({
      fromContentId,
      toContentId,
      distanceKm: 1,
      durationMinutes,
    })),
    totalDistanceKm: 1,
    totalDurationMinutes: null,
    road: null,
  });
  const timesOf = (stops: ItineraryStop[], day = 1) =>
    stops.filter((s) => s.day === day).map((s) => [s.contentId, s.startTime, s.endTime]);

  it('고치지 않은 일정은 이동 시간을 알아도 시각이 그대로다', () => {
    const stops = aiStops();
    expect(withTravelTimes(stops, { 1: routeOf(['a', 'b', 20], ['b', 'c', 15]) })).toEqual(stops);
  });

  it('순서를 바꾸면 새 순서의 이동 시간을 넣는다', () => {
    const moved = moveStop(aiStops(), 'c', 'up');
    expect(timesOf(withTravelTimes(moved, { 1: routeOf(['a', 'c', 20], ['c', 'b', 15]) }))).toEqual(
      [
        ['a', '09:00', '10:30'],
        ['c', '10:50', '11:50'],
        ['b', '12:05', '13:05'],
      ],
    );
  });

  it('첫 장소를 옮겨도 하루 시작 시각은 그대로다', () => {
    const moved = moveStop(aiStops(), 'b', 'up');
    expect(timesOf(withTravelTimes(moved, { 1: routeOf(['b', 'a', 20], ['a', 'c', 10]) }))).toEqual(
      [
        ['b', '09:00', '10:00'],
        ['a', '10:20', '11:50'],
        ['c', '12:00', '13:00'],
      ],
    );
  });

  it('장소를 더하면 앞 장소의 시각은 두고 더한 곳에만 이동 시간을 넣는다', () => {
    const added = addStop(aiStops(), 'z', 1);
    const route = routeOf(['a', 'b', 20], ['b', 'c', 15], ['c', 'z', 12]);
    expect(timesOf(withTravelTimes(added, { 1: route }))).toEqual([
      ['a', '09:00', '10:30'],
      ['b', '11:27', '12:27'],
      ['c', '13:03', '14:03'],
      ['z', '14:15', '15:15'],
    ]);
  });

  it('장소를 빼면 이어진 구간의 이동 시간을 넣는다', () => {
    const removed = removeStop(aiStops(), 'b');
    expect(timesOf(withTravelTimes(removed, { 1: routeOf(['a', 'c', 25]) }))).toEqual([
      ['a', '09:00', '10:30'],
      ['c', '10:55', '11:55'],
    ]);
  });

  it('고치지 않은 날의 시각은 그대로다', () => {
    const removed = removeStop(aiStops(), 'b');
    const routes = { 1: routeOf(['a', 'c', 25]), 2: routeOf(['d', 'e', 33]) };
    expect(timesOf(withTravelTimes(removed, routes), 2)).toEqual([
      ['d', '10:00', '11:00'],
      ['e', '11:40', '12:10'],
    ]);
  });

  it('이동 시간을 아직 모르거나 구할 수 없는 구간은 0으로 둔다', () => {
    const moved = moveStop(aiStops(), 'c', 'up');
    const withoutTravel = [
      ['a', '09:00', '10:30'],
      ['c', '10:30', '11:30'],
      ['b', '11:30', '12:30'],
    ];
    expect(timesOf(withTravelTimes(moved, { 1: null }))).toEqual(withoutTravel);
    expect(
      timesOf(withTravelTimes(moved, { 1: routeOf(['a', 'c', null], ['c', 'b', null]) })),
    ).toEqual(withoutTravel);
  });

  it('여러 번 고쳐도 이동 시간이 겹쳐 쌓이지 않는다', () => {
    const twice = moveStop(moveStop(aiStops(), 'c', 'up'), 'c', 'down');
    expect(timesOf(withTravelTimes(twice, { 1: routeOf(['a', 'b', 20], ['b', 'c', 15]) }))).toEqual(
      [
        ['a', '09:00', '10:30'],
        ['b', '10:50', '11:50'],
        ['c', '12:05', '13:05'],
      ],
    );
  });

  it('이동 시간을 넣어 자정을 넘기면 시각을 비운다', () => {
    const late = [
      at('a', 1, '20:00', '21:00'),
      at('b', 1, '21:30', '22:30'),
      at('c', 1, '22:40', '23:40'),
    ];
    const moved = moveStop(late, 'c', 'up');
    expect(timesOf(withTravelTimes(moved, { 1: routeOf(['a', 'c', 50], ['c', 'b', 80]) }))).toEqual(
      [
        ['a', '20:00', '21:00'],
        ['c', '21:50', '22:50'],
        ['b', '', ''],
      ],
    );
  });
});

describe('다시 매겨도 시각이 그대로인 장소의 메모', () => {
  const closed = '방문 예정일이 휴무일입니다.';
  const waiting = '개장 전 도착이라 12:00까지 대기가 필요합니다.';
  const notesOf = (stops: ItineraryStop[], contentId: string) =>
    stops.find((s) => s.contentId === contentId)?.notes;
  const routeTo = (from: string, to: string, durationMinutes: number): DayRoute => ({
    distanceBasis: 'ROAD',
    legs: [{ fromContentId: from, toContentId: to, distanceKm: 1, durationMinutes }],
    totalDistanceKm: 1,
    totalDurationMinutes: durationMinutes,
    road: null,
  });
  // x를 빼도 y는 앞 장소가 끝나는 12:00에 그대로 시작한다.
  const removeBefore = () => {
    const [a, b] = makeStops();
    const x = { ...b, contentId: 'x', startTime: '12:00', endTime: '12:00', stayMinutes: 0 };
    return removeStop([a, x, { ...b, notes: [closed, waiting] }], 'x');
  };

  it('시각이 그대로면 남긴다', () => {
    const stops = withTravelTimes(removeBefore(), { 1: null });
    expect(stops[1]).toMatchObject({ contentId: 'b', startTime: '12:00', endTime: '14:00' });
    expect(notesOf(stops, 'b')).toEqual([closed, waiting]);
  });

  it('이동 시간이 더해져 시각이 바뀌면 시각을 말하는 메모만 지운다', () => {
    const stops = withTravelTimes(removeBefore(), { 1: routeTo('a', 'b', 20) });
    expect(stops[1].startTime).toBe('12:20');
    expect(notesOf(stops, 'b')).toEqual([closed]);
  });

  it('비어 있던 시각이 그대로 비어 있으면 남긴다', () => {
    const blank = makeStops().map((s) => ({
      ...s,
      startTime: '',
      endTime: '',
      notes: [closed, waiting],
    }));
    const stops = withTravelTimes(moveStop(blank, 'b', 'up'), { 1: routeTo('b', 'a', 20) });
    expect(notesOf(stops, 'a')).toEqual([closed, waiting]);
    expect(notesOf(stops, 'b')).toEqual([closed, waiting]);
  });
});

describe('시각이 없는 일정 편집', () => {
  const blankStops = () => makeStops().map((s) => ({ ...s, startTime: '', endTime: '' }));

  it.each([
    ['순서 옮기기', () => moveStop(blankStops(), 'b', 'up')],
    ['장소 빼기', () => removeStop(blankStops(), 'a')],
    ['장소 더하기', () => addStop(blankStops(), 'd', 1)],
    ['빈 날에 장소 더하기', () => addStop(blankStops(), 'd', 3)],
  ])('%s를 해도 시각과 머무는 시간을 지어내지 않는다', (_, edit) => {
    for (const s of edit()) {
      expect([s.startTime, s.endTime, s.stayMinutes]).toEqual(['', '', undefined]);
    }
  });

  it('시각이 있는 일정은 빈 날에 더해도 기본 시작 시각을 쓴다', () => {
    const added = addStop(makeStops(), 'd', 3).find((s) => s.contentId === 'd');
    expect(added).toMatchObject({ startTime: '09:00', endTime: '10:00' });
  });
});
