import { afterEach, describe, expect, it, vi } from "vitest";

import { withSessionLock } from "./sessionLock";

const stubLocks = (request: unknown) =>
  vi.stubGlobal("navigator", { locks: request ? { request } : undefined });

describe("withSessionLock", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("잠금을 쓸 수 없는 브라우저에서는 바로 실행한다", async () => {
    stubLocks(null);

    await expect(withSessionLock(async () => "ok")).resolves.toBe("ok");
  });

  it("잠금을 얻은 뒤에 실행한다", async () => {
    const order: string[] = [];
    stubLocks(async (_: string, __: object, run: () => Promise<string>) => {
      order.push("잠금");
      return run();
    });

    await withSessionLock(async () => {
      order.push("실행");
      return "ok";
    });

    expect(order).toEqual(["잠금", "실행"]);
  });

  it("앞 탭이 멈춰 오래 기다리면 잠금 없이 실행한다", async () => {
    stubLocks(() => Promise.reject(new DOMException("", "TimeoutError")));
    const run = vi.fn().mockResolvedValue("ok");

    await expect(withSessionLock(run)).resolves.toBe("ok");
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("요청이 실패하면 다시 실행하지 않고 그대로 알린다", async () => {
    stubLocks((_: string, __: object, run: () => Promise<string>) => run());
    const run = vi.fn().mockRejectedValue(new Error("network"));

    await expect(withSessionLock(run)).rejects.toThrow("network");
    expect(run).toHaveBeenCalledTimes(1);
  });
});
