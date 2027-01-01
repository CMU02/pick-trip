import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createAiConsent } from './aiConsent';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function makeStorage(initial?: string) {
  const data = new Map<string, string>(initial === undefined ? [] : [['ai.consent', initial]]);
  return {
    data,
    getItem: vi.fn(async (key: string) => data.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => {
      data.set(key, value);
    }),
    removeItem: vi.fn(async (key: string) => {
      data.delete(key);
    }),
  };
}

describe('AI 이용 동의', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  it('처음이면 창을 띄우고, 동의하면 이어서 하게 하고 버전과 함께 저장한다', async () => {
    const storage = makeStorage();
    const consent = createAiConsent(storage);
    const asked = consent.request('chat');
    await settle();
    expect(consent.getState()).toEqual({ granted: false, asking: 'chat' });
    consent.answer(true);
    expect(await asked).toBe(true);
    expect(consent.getState()).toEqual({ granted: true, asking: null });
    await settle();
    expect(storage.data.get('ai.consent')).toBe('1');
    expect(await consent.request('itinerary')).toBe(true);
    expect(consent.getState().asking).toBeNull();
  });

  it('거절하면 저장하지 않고 다음에 다시 묻는다', async () => {
    const storage = makeStorage();
    const consent = createAiConsent(storage);
    const asked = consent.request('itinerary');
    await settle();
    consent.answer(false);
    expect(await asked).toBe(false);
    expect(storage.setItem).not.toHaveBeenCalled();
    consent.request('chat');
    await settle();
    expect(consent.getState().asking).toBe('chat');
  });

  it('전에 동의했으면 묻지 않고, 버전이 다르면 다시 묻는다', async () => {
    expect(await createAiConsent(makeStorage('1')).request('chat')).toBe(true);
    const old = createAiConsent(makeStorage('0'));
    old.request('chat');
    await settle();
    expect(old.getState()).toEqual({ granted: false, asking: 'chat' });
  });

  it('창이 떠 있거나 기록을 읽는 동안 온 다른 요청은 무시한다', async () => {
    const consent = createAiConsent(makeStorage());
    const first = consent.request('chat');
    expect(await consent.request('itinerary')).toBe(false);
    await settle();
    expect(await consent.request('chat')).toBe(false);
    expect(consent.getState().asking).toBe('chat');
    consent.answer(true);
    // 버튼을 연달아 눌러도 답은 한 번만 받는다.
    consent.answer(false);
    expect(await first).toBe(true);
    expect(consent.getState().granted).toBe(true);
  });

  it('저장에 실패해도 이번 실행 동안은 다시 묻지 않는다', async () => {
    const storage = makeStorage();
    storage.setItem.mockRejectedValue(new Error('disk'));
    const consent = createAiConsent(storage);
    const asked = consent.request('chat');
    await settle();
    consent.answer(true);
    expect(await asked).toBe(true);
    await settle();
    expect(await consent.request('chat')).toBe(true);
  });

  it('기록을 읽지 못하면 동의하지 않은 것으로 보고 묻는다', async () => {
    const storage = makeStorage('1');
    storage.getItem.mockRejectedValueOnce(new Error('disk'));
    const consent = createAiConsent(storage);
    consent.request('chat');
    await settle();
    expect(consent.getState()).toEqual({ granted: false, asking: 'chat' });
  });

  it('거두면 지우고 다시 묻는다. 저장이 늦게 끝나도 지운 것이 남는다', async () => {
    const storage = makeStorage();
    let saved = () => {};
    storage.setItem.mockImplementationOnce(async (key, value) => {
      await new Promise<void>((resolve) => {
        saved = resolve;
      });
      storage.data.set(key, value);
    });
    const consent = createAiConsent(storage);
    const asked = consent.request('chat');
    await settle();
    consent.answer(true);
    await asked;
    const revoked = consent.revoke();
    expect(consent.getState().granted).toBe(false);
    await settle();
    saved();
    expect(await revoked).toBe(true);
    expect(storage.data.has('ai.consent')).toBe(false);
    consent.request('chat');
    await settle();
    expect(consent.getState().asking).toBe('chat');
  });

  it('거두기가 실패하면 동의한 채로 두어 다시 거둘 수 있게 한다', async () => {
    const storage = makeStorage('1');
    storage.removeItem.mockRejectedValueOnce(new Error('disk'));
    const consent = createAiConsent(storage);
    await consent.load();
    expect(await consent.revoke()).toBe(false);
    expect(consent.getState().granted).toBe(true);
  });

  it('탈퇴로 지울 때는 실패해도 이번 실행에서 다시 묻는다', async () => {
    const storage = makeStorage('1');
    storage.removeItem.mockRejectedValueOnce(new Error('disk'));
    const consent = createAiConsent(storage);
    await consent.load();
    await consent.clear();
    expect(consent.getState().granted).toBe(false);
  });

  it('읽는 사이에 지웠으면 옛 기록을 되살리지 않는다', async () => {
    const consent = createAiConsent(makeStorage('1'));
    const loading = consent.load();
    const clearing = consent.clear();
    await Promise.all([loading, clearing]);
    expect(consent.getState().granted).toBe(false);
  });

  it('마지막 관문은 동의가 없으면 던지고 창을 띄우지 않는다', async () => {
    const consent = createAiConsent(makeStorage());
    await expect(consent.require()).rejects.toThrow();
    expect(consent.getState().asking).toBeNull();
    await expect(createAiConsent(makeStorage('1')).require()).resolves.toBeUndefined();
  });

  it('상태가 바뀌면 구독자에게 알린다', async () => {
    const consent = createAiConsent(makeStorage('1'));
    const listener = vi.fn();
    const stop = consent.subscribe(listener);
    await consent.load();
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    await consent.clear();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});
