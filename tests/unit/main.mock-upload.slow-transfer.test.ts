// @vitest-environment jsdom
// Boots src/main.ts with "?test&mock_upload=2&slow_transfer": the simulated uploads run at the speed
// that the slow-transfer hint states, which takes hours, and the note says how many. Separate file
// because the override is read once per boot (main.mock-upload.slow-drive.test.ts has the "drive"
// one); same clock scheme as main.mock-upload.test.ts.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { bootMain, el } from "./helpers/mainHarness";

// No mock phase that is not slowed down takes longer (see mock-upload.ts).
const PHASE_MS = 3000;

beforeAll(async () => {
  vi.spyOn(Math, "random").mockReturnValue(0.5);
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

it("sends the mock files at the speed of the hint, with the hours that this leaves", async () => {
  el("upload-all-btn").click();
  await vi.advanceTimersByTimeAsync(500);
  expect(el("progress-summary").hidden).toBe(false);
  expect(el("slow-transfer-hint").hidden).toBe(true);
  expect(el("long-upload-note").hidden).toBe(true);

  await vi.advanceTimersByTimeAsync(PHASE_MS + 20_000);
  expect(el("slow-transfer-hint").hidden).toBe(false);
  expect(el("slow-transfer-text").textContent).toBe(
    "Your upload is running at about 4.0 MB/s, much slower than your drive can read. A wired or faster internet connection may help.",
  );
  // Two files of 50 GB.
  expect(el("long-upload-note").hidden).toBe(false);
  expect(el("long-upload-time").textContent).toBe("About 7 hours left");
  expect(el("progress-upload-rate").textContent).toBe("4.0 MB/s");
  expect(el("progress-upload-pct").textContent).toBe("0%");

  el("reset-all-btn").click();
  expect(el("slow-transfer-hint").hidden).toBe(true);
  expect(el("long-upload-note").hidden).toBe(true);
});
