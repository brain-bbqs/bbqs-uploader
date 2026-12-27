// @vitest-environment jsdom
// Boots src/main.ts and runs real (non-mock) batches that take hours, to see the note about the time
// left and the stall message come and go. The hash pool and the per-file upload are fakes that move
// only when the test says so, on fake timers. The limits are covered by long-upload.test.ts.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { bootMain, el, fakeFolderFile, flushMicrotasks, pickFolder, useFakeClock } from "./helpers/mainHarness";
import { createHashPool } from "../../src/lib/etag-worker";
import { uploadFile, type UploadOutcome } from "../../src/ui/processFile";

vi.mock("../../src/lib/etag-worker");
vi.mock("../../src/ui/processFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/ui/processFile")>()),
  uploadFile: vi.fn(),
}));

const MB = 1_000_000;
const FILE_SIZE = 1_000_000 * MB;
const KEEP_AWAKE = "Keep this tab open and your computer awake.";
const STALLED = "Nothing has been sent for more than 2 minutes.";

let scan: { onProgress: (fraction: number, wasRead: boolean) => void; resolve: (etag: string) => void };
let upload: { onProgress: (bytesDone: number) => void; finish: (outcome: UploadOutcome) => void };

const note = () => (el("long-upload-note").hidden ? null : el("long-upload-note").textContent);
const hint = () => (el("slow-transfer-hint").hidden ? null : el("slow-transfer-text").textContent);

/** Moves the file along at a steady speed, a step a second, and returns how far it got. */
async function runAt(bytesPerSec: number, seconds: number, from: number, report: (bytesDone: number) => void) {
  let bytesDone = from;
  for (let second = 0; second < seconds; second++) {
    await vi.advanceTimersByTimeAsync(1000);
    report((bytesDone += bytesPerSec));
  }
  await vi.advanceTimersByTimeAsync(500);
  return bytesDone;
}

async function startUploading(): Promise<void> {
  pickFolder([fakeFolderFile("video.bin", "base/video.bin", FILE_SIZE)]);
  await flushMicrotasks();
  el("upload-all-btn").click();
  await flushMicrotasks();
}

async function finishScan(): Promise<void> {
  scan.resolve("etag");
  await flushMicrotasks();
}

beforeAll(async () => {
  vi.mocked(createHashPool).mockReturnValue({
    hash: (_file, _parts, onProgress) => new Promise<string>((resolve) => (scan = { onProgress, resolve })),
  });
  vi.mocked(uploadFile).mockImplementation(async (_row, _file, _path, _cfg, activeUploads, job, onProgress) => {
    await job.promise;
    const controller = new AbortController();
    activeUploads.add(controller);
    return new Promise<UploadOutcome>((resolve) => {
      upload = { onProgress: onProgress!, finish: resolve };
      controller.signal.addEventListener("abort", () => resolve("cancelled"));
    });
  });
  await bootMain();
  useFakeClock();
});

afterAll(() => {
  vi.useRealTimers();
});

it("gives the least time left during the scan, and an estimate during the upload", async () => {
  await startUploading();
  const scanned = (bytesDone: number) => scan.onProgress(bytesDone / FILE_SIZE, true);
  const bytesDone = await runAt(100 * MB, 55, 0, scanned);
  expect(note()).toBeNull();
  await runAt(100 * MB, 10, bytesDone, scanned);
  expect(note()).toBe(`At least 3 hours left. ${KEEP_AWAKE}`);
  expect(hint()).toBeNull();

  await finishScan();
  await runAt(20 * MB, 65, 0, (done) => upload.onProgress(done));
  expect(note()).toBe(`About 14 hours left. ${KEEP_AWAKE}`);
  expect(hint()).toBeNull();
});

it("says so when nothing is sent, instead of the note, until something is", async () => {
  await vi.advanceTimersByTimeAsync(118_000);
  expect(hint()).toBeNull();
  await vi.advanceTimersByTimeAsync(3000);
  expect(hint()).toContain(STALLED);
  expect(note()).toBeNull();
  expect(el("slow-transfer-btn").hidden).toBe(true);

  // A part that starts over takes back what it sent, which sends nothing.
  upload.onProgress(1000 * MB);
  await vi.advanceTimersByTimeAsync(1000);
  expect(hint()).toContain(STALLED);

  await runAt(20 * MB, 2, 1000 * MB, (done) => upload.onProgress(done));
  expect(hint()).toBeNull();
  expect(note()).toContain(KEEP_AWAKE);
});

it("keeps both to itself while the archive checks a file, and after a file failed", async () => {
  upload.onProgress(FILE_SIZE * 0.999);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(hint()).toBeNull();
  expect(note()).toBeNull();

  upload.onProgress(FILE_SIZE);
  upload.finish("error");
  await flushMicrotasks();
  // Another part of the file that was still on its way.
  upload.onProgress(FILE_SIZE / 2);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(hint()).toBeNull();
  expect(note()).toBeNull();
});

it("clears the stall message on Cancel", async () => {
  el("reset-all-btn").click();
  await startUploading();
  await finishScan();
  // Waiting for the archive's answer before the first part is no stall.
  await vi.advanceTimersByTimeAsync(300_000);
  expect(hint()).toBeNull();

  upload.onProgress(5 * MB);
  await vi.advanceTimersByTimeAsync(121_000);
  expect(hint()).toContain(STALLED);
  el("cancel-all-btn").click();
  await flushMicrotasks();
  await vi.advanceTimersByTimeAsync(1000);
  expect(hint()).toBeNull();
});
