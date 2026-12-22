import { vi } from "vitest";

// 폭 기준 미디어 쿼리에 답하는 matchMedia. 돌려준 함수로 폭을 바꾸면 change도 알린다.
export function mockViewport(initialWidth: number) {
  let width = initialWidth;
  const listeners = new Map<string, Set<() => void>>();

  const matches = (query: string) => {
    const [, bound, px] = query.match(/(min|max)-width: (\d+)px/) ?? [];
    if (!bound) return false;
    return bound === "min" ? width >= Number(px) : width <= Number(px);
  };

  vi.spyOn(window, "matchMedia").mockImplementation((query) => {
    const queryListeners = listeners.get(query) ?? new Set();
    listeners.set(query, queryListeners);
    return {
      get matches() {
        return matches(query);
      },
      media: query,
      addEventListener: (_: string, fn: () => void) => queryListeners.add(fn),
      removeEventListener: (_: string, fn: () => void) =>
        queryListeners.delete(fn),
    } as unknown as MediaQueryList;
  });

  return (nextWidth: number) => {
    const before = new Map(
      [...listeners.keys()].map((query) => [query, matches(query)]),
    );
    width = nextWidth;
    for (const [query, queryListeners] of listeners) {
      if (before.get(query) === matches(query)) continue;
      for (const notify of [...queryListeners]) notify();
    }
  };
}
