import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "./apiClient";
import { sendAiReport } from "./reportService";

vi.mock("./apiClient", () => ({ apiClient: { post: vi.fn() } }));
vi.mock("@/lib/deviceId", () => ({ getDeviceId: () => "dev-1" }));

const post = vi.mocked(apiClient.post);
const report = {
  target: "DAMI_REPLY" as const,
  reason: "INACCURATE" as const,
  content: "답",
  question: "물음",
  detail: "자세히",
};
const sentBody = () => post.mock.calls[0][1];

describe("sendAiReport", () => {
  beforeEach(() => {
    post.mockReset();
    post.mockResolvedValue({ data: "" });
  });

  it("기기 id와 15초 대기로 보낸다", async () => {
    await sendAiReport(report);
    expect(post).toHaveBeenCalledExactlyOnceWith(
      "/api/v1/dami/reports",
      report,
      { timeout: 15000, headers: { "X-Device-Id": "dev-1" } },
    );
  });

  it("규격보다 긴 글은 글자를 쪼개지 않고 자른다", async () => {
    await sendAiReport({
      ...report,
      content: `${"가".repeat(3999)}😀`,
      question: `${"나".repeat(499)}😀`,
      detail: `${"다".repeat(299)}😀`,
    });
    expect(sentBody()).toMatchObject({
      content: "가".repeat(3999),
      question: "나".repeat(499),
      detail: "다".repeat(299),
    });
  });

  it("질문과 자세한 내용이 비면 null로 보낸다", async () => {
    await sendAiReport({ ...report, question: null, detail: "  \n" });
    expect(sentBody()).toMatchObject({ question: null, detail: null });
  });
});
