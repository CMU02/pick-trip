import { useEffect, useState } from 'react';

const ROTATE_MS = 3500;

// 입력창 placeholder를 예시 문구로 돌린다(시안 3.5초). 입력 중이거나 포커스가 있으면 멈춘다.
export function useRotatingPlaceholder(hints: readonly string[], paused: boolean): string {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (paused || hints.length < 2) return;
    const timer = setInterval(() => setIndex((i) => (i + 1) % hints.length), ROTATE_MS);
    return () => clearInterval(timer);
  }, [paused, hints.length]);

  return hints[index % hints.length] ?? '';
}
