// @vitest-environment jsdom
// Boots src/main.ts with "?test&mock_upload=2&slow_transfer=drive": the simulated scans take longer
// than usual and carry the slow-transfer hint for as long as they run. See
// main.mock-upload.slow-transfer.test.ts for the plain "slow_transfer".
import "fake-indexeddb/auto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { bootMain, el } from "./helpers/mainHarness";

// Both pinned 10 MB files take 600 + log2(10)*200 ≈ 1264ms to upload (see mockUpload.ts), and
// ten times that to scan.
const PHASE_MS = 600 + Math.log2(10) * 200;

beforeAll(async () => {
  vi.spyOn(Math, "random").mockReturnValue(0);
  await bootMain("?test&mock_upload=2&slow_transfer=drive");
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

it("shows the drive hint during the mock scan only", async () => {
  el("upload-all-btn").click();
  await vi.advanceTimersByTimeAsync(PHASE_MS * 9);
  expect(el("slow-transfer-hint").hidden).toBe(false);
  expect(el("slow-transfer-text").textContent).toContain("Your files are being read at about 30 MB/s.");

  await vi.advanceTimersByTimeAsync(PHASE_MS + 200);
  expect(el("slow-transfer-hint").hidden).toBe(true);

  await vi.advanceTimersByTimeAsync(PHASE_MS + 200);
  expect(el("progress-footer-left").textContent).toBe("2 done");
});
