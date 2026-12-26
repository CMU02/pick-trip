import { describe, expect, it } from 'vitest';
import {
  changeSearchMotion,
  type HeaderSearchMotion,
  headerSearchControls,
  initialSearchMotion,
  SEARCH_EXPAND_MS,
  SIDE_BUTTONS_RETURN_MS,
  searchSettleDelay,
} from './headerSearchMotion';

const settle = (motion: HeaderSearchMotion): HeaderSearchMotion => ({ ...motion, settled: true });

describe('헤더 검색의 펼침·접힘 상태', () => {
  it('돋보기를 연타해도 펼치는 동안에는 닫기가 눌리지 않는다', () => {
    const opening = changeSearchMotion(initialSearchMotion(false), true);
    expect(headerSearchControls(opening).closeTouchable).toBe(false);
    expect(searchSettleDelay(opening)).toBe(SEARCH_EXPAND_MS);
    expect(headerSearchControls(settle(opening)).closeTouchable).toBe(true);
  });

  it('검색어를 들고 처음부터 펼친 채 들어오면 닫기를 바로 누를 수 있다', () => {
    const motion = initialSearchMotion(true);
    expect(headerSearchControls(motion).closeTouchable).toBe(true);
    expect(searchSettleDelay(motion)).toBeNull();
  });

  it('닫기를 연타해도 접는 동안에는 오른쪽 버튼이 눌리지 않는다', () => {
    const closing = changeSearchMotion(initialSearchMotion(true), false);
    expect(headerSearchControls(closing).sideButtonsTouchable).toBe(false);
    expect(searchSettleDelay(closing)).toBe(SIDE_BUTTONS_RETURN_MS);
    expect(headerSearchControls(settle(closing)).sideButtonsTouchable).toBe(true);
  });

  it('다 펼치면 오른쪽 버튼을 빼서 외부 키보드 포커스가 가지 않게 한다', () => {
    const opening = changeSearchMotion(initialSearchMotion(false), true);
    // 사라지는 애니메이션이 끊기지 않도록 펼치는 동안에는 남겨 둔다.
    expect(headerSearchControls(opening).sideButtonsRemoved).toBe(false);
    const opened = settle(opening);
    expect(headerSearchControls(opened).sideButtonsRemoved).toBe(true);
    // 접기 시작하면 다시 나타나는 애니메이션을 위해 바로 돌려놓는다.
    expect(headerSearchControls(changeSearchMotion(opened, false)).sideButtonsRemoved).toBe(false);
  });

  it('움직이는 도중에 뒤집어도 새 방향으로 다시 기다린다', () => {
    const closing = changeSearchMotion(initialSearchMotion(true), false);
    const reopening = changeSearchMotion(closing, true);
    expect(headerSearchControls(reopening).closeTouchable).toBe(false);
    const reclosing = changeSearchMotion(reopening, false);
    expect(headerSearchControls(reclosing).sideButtonsTouchable).toBe(false);
  });

  it('접힌 채로 시작하면 오른쪽 버튼을 바로 누를 수 있다', () => {
    const motion = initialSearchMotion(false);
    expect(headerSearchControls(motion)).toEqual({
      closeTouchable: false,
      sideButtonsTouchable: true,
      sideButtonsRemoved: false,
    });
    expect(searchSettleDelay(motion)).toBeNull();
  });

  it('같은 값이면 상태 객체를 그대로 돌려준다', () => {
    const motion = initialSearchMotion(true);
    expect(changeSearchMotion(motion, true)).toBe(motion);
  });
});
