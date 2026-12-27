import {
  isViewingTalk,
  otherRegionNotice,
  removeAllMessage,
  talkBackStep,
  talkHeadActions,
  undoVisibleMs,
} from './talkRules';

describe('isViewingTalk', () => {
  it('연 대화가 지금 대화이고 말이 있을 때만 보여 준다', () => {
    expect(isViewingTalk(3, { epoch: 3, messages: ['말'] })).toBe(true);
    expect(isViewingTalk(3, { epoch: 4, messages: ['말'] })).toBe(false);
    expect(isViewingTalk(3, { epoch: 3, messages: [] })).toBe(false);
    expect(isViewingTalk(null, { epoch: 0, messages: ['말'] })).toBe(false);
  });
});

describe('talkBackStep', () => {
  it('대화 보기를 먼저 닫고, 편집을 끝내고, 그 밖에는 가로채지 않는다', () => {
    expect(talkBackStep({ viewing: true, editing: true })).toBe('showList');
    expect(talkBackStep({ viewing: false, editing: true })).toBe('endEditing');
    expect(talkBackStep({ viewing: false, editing: false })).toBeNull();
  });
});

describe('talkHeadActions', () => {
  const none = { edit: false, startNew: false, removeAll: false };

  it('보통은 편집과 새 대화를, 편집 중에는 모두 지우기를 둔다', () => {
    const state = { hasTalks: true, waiting: false };
    expect(talkHeadActions({ ...state, editing: false })).toEqual({
      ...none,
      edit: true,
      startNew: true,
    });
    expect(talkHeadActions({ ...state, editing: true })).toEqual({ ...none, removeAll: true });
  });

  it('기다리는 중에는 편집하던 중이라도 새 대화만 남긴다', () => {
    for (const editing of [true, false]) {
      expect(talkHeadActions({ hasTalks: true, waiting: true, editing })).toEqual({
        ...none,
        startNew: true,
      });
    }
  });

  it('보여 줄 대화가 없으면 모두 감춘다', () => {
    expect(talkHeadActions({ hasTalks: false, waiting: false, editing: true })).toEqual(none);
    expect(talkHeadActions({ hasTalks: false, waiting: true, editing: false })).toEqual(none);
  });
});

describe('removeAllMessage', () => {
  it('지금 대화가 목록에 있을 때만 지금 대화를 말한다', () => {
    const rest = '되돌릴 수 없어요. 바구니와 저장한 일정은 그대로예요.';
    expect(removeAllMessage(5, true)).toBe(`지금 대화까지 5개를 지워요. ${rest}`);
    expect(removeAllMessage(5, false)).toBe(`대화 5개를 지워요. ${rest}`);
  });
});

describe('otherRegionNotice', () => {
  const textOf = (...args: Parameters<typeof otherRegionNotice>) => {
    const { before, strong, after } = otherRegionNotice(...args);
    return before + strong + after;
  };

  it('이야기한 지역과 준비 중인 여행을 조사에 맞춰 말한다', () => {
    expect(textOf('영주', { regionName: '하동', nights: 1 })).toBe(
      '영주를 이야기한 대화예요. 이어서 물으면 지금 준비 중인 하동 1박 2일로 답해요.',
    );
    expect(textOf('예천', { regionName: '영주', nights: 0 })).toBe(
      '예천을 이야기한 대화예요. 이어서 물으면 지금 준비 중인 영주 당일치기로 답해요.',
    );
  });

  it('날짜가 없으면 여행이라고만 한다', () => {
    expect(otherRegionNotice('영주', { regionName: '하동', nights: null })).toEqual({
      before: '영주를 이야기한 대화예요. 이어서 물으면 ',
      strong: '지금 준비 중인 하동 여행',
      after: '으로 답해요.',
    });
  });
});

it('화면 읽기를 쓰면 되돌리기를 더 오래 보여 준다', () => {
  expect(undoVisibleMs(false)).toBe(5000);
  expect(undoVisibleMs(true)).toBe(10000);
});
