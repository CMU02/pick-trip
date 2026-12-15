import { describe, expect, it, vi } from 'vitest';
import { askDami, setDamiAskHandler } from './damiAskBridge';

describe('damiAskBridge', () => {
  it('등록한 핸들러로 질문을 넘긴다', () => {
    const handler = vi.fn(() => true);
    const release = setDamiAskHandler(handler);
    expect(askDami('하동 맛집 알려 줘')).toBe('sent');
    expect(handler).toHaveBeenCalledWith('하동 맛집 알려 줘');
    release();
  });

  it('핸들러가 없으면 unavailable을 돌려준다', () => {
    const release = setDamiAskHandler(vi.fn(() => true));
    release();
    expect(askDami('질문')).toBe('unavailable');
  });

  it('담이가 답하는 중이라 받지 않으면 busy를 돌려준다', () => {
    const release = setDamiAskHandler(() => false);
    expect(askDami('질문')).toBe('busy');
    release();
  });

  it('이전 등록을 풀어도 나중에 등록한 핸들러는 남는다', () => {
    const releaseFirst = setDamiAskHandler(vi.fn(() => true));
    const second = vi.fn(() => true);
    const releaseSecond = setDamiAskHandler(second);
    releaseFirst();
    expect(askDami('질문')).toBe('sent');
    expect(second).toHaveBeenCalledOnce();
    releaseSecond();
  });
});
