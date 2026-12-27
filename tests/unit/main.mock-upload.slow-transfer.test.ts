// @vitest-environment jsdom
// Boots src/main.ts with "?test&mock_upload=2&slow_transfer": the simulated uploads take longer than
// usual and carry the slow-transfer hint for as long as they run. Separate file because the override
// is read once per boot (main.mock-upload.slow-drive.test.ts has the "drive" one); same clock scheme
// as main.mock-upload.test.ts.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { bootMain, el } from "./helpers/mainHarness";

// Both pinned 10 MB files take 600 + log2(10)*200 ≈ 1264ms to scan (see mockUpload.ts), and ten
// times that to upload.
const PHASE_MS = 600 + Math.log2(10) * 200;

beforeAll(async () => {
  vi.spyOn(Math, "random").mockReturnValue(0);
  await bootMain("?test&mock_upload=2&slow_transfer");
  await vi.waitFor(() => {
    expect(document.querySelectorAll("#file-list .file-item")).toHaveLength(2);
  });
  vi.useFakeTimers({
    toFake: ["setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame", "performance"],
  });
});

afterAll(() => {
  vi.useRealTimers();
});

it("shows the network hint during the mock upload only, and the note about the hours left", async () => {
  el("upload-all-btn").click();
  await vi.advanceTimersByTimeAsync(PHASE_MS - 200);
  expect(el("progress-summary").hidden).toBe(false);
  expect(el("slow-transfer-hint").hidden).toBe(true);
  expect(el("long-upload-note").textContent).toMatch(/^At least 14 hours left\./);

  await vi.advanceTimersByTimeAsync(PHASE_MS * 9);
  expect(el("long-upload-note").hidden).toBe(false);
  expect(el("long-upload-note").textContent).toMatch(/^About 14 hours left\./);
  expect(el("slow-transfer-hint").hidden).toBe(false);
  expect(el("slow-transfer-text").textContent).toBe(
    "Your upload is running at about 4.0 MB/s, much slower than your drive can read. A wired or faster internet connection may help.",
  );

  await vi.advanceTimersByTimeAsync(PHASE_MS * 2);
  expect(el("progress-footer-left").textContent).toBe("2 done");
  expect(el("slow-transfer-hint").hidden).toBe(true);
  expect(el("long-upload-note").hidden).toBe(true);
});
