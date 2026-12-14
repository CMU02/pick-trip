import { describe, expect, it, vi } from 'vitest';
import { serializeSaves } from './useBasket';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: {} }));

const deferred = () => {
  let resolve!: () => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('serializeSaves', () => {
  it('save_finishesInCallOrder', async () => {
    const first = deferred();
    const done: string[] = [];
    const save = serializeSaves(async (v: string) => {
      if (v === 'a') await first.promise;
      done.push(v);
    });

    const a = save('a');
    const b = save('b');
    await Promise.resolve();
    expect(done).toEqual([]); // b는 a가 끝나기 전에 시작하지 않는다
    first.resolve();
    await Promise.all([a, b]);

    expect(done).toEqual(['a', 'b']);
  });

  it('failedSave_rejectsToItsCaller_andNextSaveStillRuns', async () => {
    const done: string[] = [];
    const save = serializeSaves(async (v: string) => {
      if (v === 'a') throw new Error('disk');
      done.push(v);
    });

    const a = save('a');
    const b = save('b');

    await expect(a).rejects.toThrow('disk');
    await expect(b).resolves.toBeUndefined();
    expect(done).toEqual(['b']);
  });
});
