import { screen, waitFor } from "@testing-library/react";
import { expect, vi } from "vitest";

const realNow = performance.now.bind(performance);
let skipped = 0;

/** 묻는 창이 뜨기를 기다려, 막 열려 누르기를 무시하는 동안이 지난 것으로 한다. */
export async function passDoubleTap() {
  const dialog = await screen.findByRole("dialog");
  await waitFor(() => expect(dialog).toHaveFocus());
  skipped += 1000;
  vi.spyOn(performance, "now").mockImplementation(() => realNow() + skipped);
}

/** 쿠키와 저장소를 모두 막은 브라우저로 만든다. */
export function blockStorage() {
  for (const method of ["getItem", "setItem", "removeItem"] as const) {
    vi.spyOn(Storage.prototype, method).mockImplementation(() => {
      throw new DOMException("막힘", "SecurityError");
    });
  }
}
