import { describe, expect, it } from 'vitest';
import { latestMessageScrollY } from './damiChatScroll';

describe('latestMessageScrollY', () => {
  it('패널보다 긴 답은 끝이 아니라 첫 줄부터 보여 준다', () => {
    expect(latestMessageScrollY({ messageY: 200, contentHeight: 900, viewHeight: 300 })).toBe(186);
  });

  it('짧은 답은 내용 끝까지만 내린다', () => {
    expect(latestMessageScrollY({ messageY: 500, contentHeight: 600, viewHeight: 300 })).toBe(300);
  });

  it('내용이 패널보다 짧으면 움직이지 않는다', () => {
    expect(latestMessageScrollY({ messageY: 80, contentHeight: 150, viewHeight: 300 })).toBe(0);
  });

  it('첫 말풍선이면 맨 위에 둔다', () => {
    expect(latestMessageScrollY({ messageY: 5, contentHeight: 900, viewHeight: 300 })).toBe(0);
  });

  it('답을 기다리는 동안에는 질문이 길어도 끝까지 내린다', () => {
    expect(
      latestMessageScrollY({ messageY: 200, contentHeight: 900, viewHeight: 300, toEnd: true }),
    ).toBe(600);
  });
});
