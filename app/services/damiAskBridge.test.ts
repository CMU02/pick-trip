import { describe, expect, it, vi } from 'vitest';
import { askDami, setDamiAskHandler } from './damiAskBridge';

describe('damiAskBridge', () => {
  it('등록한 핸들러로 질문을 넘긴다', () => {
    const handler = vi.fn();
    const release = setDamiAskHandler(handler);
    expect(askDami('하동 맛집 알려 줘')).toBe(true);
    expect(handler).toHaveBeenCalledWith('하동 맛집 알려 줘');
    release();
  });

  it('핸들러가 없으면 false를 돌려준다', () => {
    const release = setDamiAskHandler(vi.fn());
    release();
    expect(askDami('질문')).toBe(false);
  });

  it('이전 등록을 풀어도 나중에 등록한 핸들러는 남는다', () => {
    const releaseFirst = setDamiAskHandler(vi.fn());
    const second = vi.fn();
    const releaseSecond = setDamiAskHandler(second);
    releaseFirst();
    expect(askDami('질문')).toBe(true);
    expect(second).toHaveBeenCalledOnce();
    releaseSecond();
  });
});
