// @vitest-environment jsdom
// Boots src/main.ts with "?test&mock_upload=4&slow_transfer=drive": the simulated scans run at the
// speed that the slow-transfer hint states, for hours. See
// main.mock-upload.slow-transfer.test.ts for the plain "slow_transfer".
import "fake-indexeddb/auto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { bootMain, el } from "./helpers/mainHarness";

beforeAll(async () => {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
  await bootMain("?test&mock_upload=4&slow_transfer=drive");
  await vi.waitFor(() => {
    expect(document.querySelectorAll("#file-list .file-item")).toHaveLength(4);
  });
  vi.useFakeTimers({
    toFake: ["setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame", "performance"],
  });
});

afterAll(() => {
  vi.useRealTimers();
});

it("scans the mock files at the speed of the hint, with the hours that this leaves at least", async () => {
  el("upload-all-btn").click();
  await vi.advanceTimersByTimeAsync(20_000);
  expect(el("slow-transfer-hint").hidden).toBe(false);
  expect(el("slow-transfer-text").textContent).toContain("Your files are being read at about 30 MB/s.");
  // Four files of 50 GB, which are read at the same time and still have to be uploaded after that.
  expect(el("progress-hash-rate").textContent).toBe("30 MB/s");
  expect(el("long-upload-note").hidden).toBe(false);
  expect(el("long-upload-time").textContent).toBe("At least 1 hour left");
});
