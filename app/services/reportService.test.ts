import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendReport } from './reportService';

const { post, getDeviceId } = vi.hoisted(() => ({ post: vi.fn(), getDeviceId: vi.fn() }));
vi.mock('./apiClient', () => ({ apiClient: { post } }));
vi.mock('./deviceId', () => ({ getDeviceId }));

const report = {
  target: 'DAMI_REPLY',
  reason: 'INACCURATE',
  content: '쌍계사는 영주에 있어요',
  question: '절 추천해 줘',
  detail: '',
} as const;

describe('sendReport', () => {
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    post.mockReset().mockResolvedValue({ status: 204 });
    getDeviceId.mockReset().mockResolvedValue('dev-1');
  });
  afterEach(() => vi.useRealTimers());

  it('규격대로 보낸다', async () => {
    expect(await sendReport(report)).toBe('sent');
    expect(post).toHaveBeenCalledTimes(1);
    const [url, body, config] = post.mock.calls[0];
    expect(url).toBe('/dami/reports');
    expect(body).toEqual({ ...report, detail: null });
    expect(config).toMatchObject({ headers: { 'X-Device-Id': 'dev-1' } });
  });

  it('앞 질문이 없으면 question은 null이다', async () => {
    await sendReport({ ...report, question: null, detail: ' 자세히 ' });
    expect(post.mock.calls[0][1]).toMatchObject({ question: null, detail: '자세히' });
  });

  it('길이를 넘는 글은 글자를 쪼개지 않고 자른다', async () => {
    await sendReport({
      ...report,
      content: `${'가'.repeat(3999)}😀`,
      question: `${'가'.repeat(499)}😀`,
      detail: `${'가'.repeat(299)}😀`,
    });
    const body = post.mock.calls[0][1];
    expect(body.content).toBe('가'.repeat(3999));
    expect(body.question).toBe('가'.repeat(499));
    expect(body.detail).toBe('가'.repeat(299));
  });

  it('하루 한도면 limited, 그 밖의 실패는 failed다', async () => {
    post.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'AI_REPORT_RATE_LIMITED' }));
    expect(await sendReport(report)).toBe('limited');
    post.mockRejectedValueOnce(Object.assign(new Error('x'), { code: 'NETWORK_ERROR' }));
    expect(await sendReport(report)).toBe('failed');
  });

  it('기기 번호를 읽지 못해도 헤더 없이 보낸다', async () => {
    getDeviceId.mockRejectedValue(new Error('disk'));
    expect(await sendReport(report)).toBe('sent');
    expect(post.mock.calls[0][2].headers).toEqual({});
  });

  it.each(['기기 번호', '서버'])('%s가 15초 안에 답하지 않으면 실패로 본다', async (stuck) => {
    vi.useFakeTimers();
    (stuck === '서버' ? post : getDeviceId).mockReturnValue(new Promise(() => {}));
    const done = vi.fn();
    sendReport(report).then(done);
    await vi.advanceTimersByTimeAsync(14_900);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(done).toHaveBeenCalledWith('failed');
    if (stuck === '서버') expect(post.mock.calls[0][2].signal.aborted).toBe(true);
    else expect(post).not.toHaveBeenCalled();
  });
});
