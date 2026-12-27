// @vitest-environment jsdom
// Boots src/main.ts and runs real (non-mock) batches that take hours, to see the note about the time
// left and the stall message come and go. The hash pool and the per-file upload are fakes that move
// only when the test says so, on fake timers. The limits are covered by long-upload.test.ts.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { InterruptedError } from "@brain-bbqs/utils";
import {
  bootMain,
  el,
  fakeFolderFile,
  flushMicrotasks,
  pickFolder,
  selectOnly,
  useFakeClock,
} from "./helpers/mainHarness";
import { createHashPool } from "../../src/lib/etag-worker";
import type { UploadOutcome } from "../../src/lib/upload-outcome";
import { uploadFile } from "../../src/ui/processFile";

vi.mock("../../src/lib/etag-worker");
vi.mock("../../src/ui/processFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/ui/processFile")>()),
  uploadFile: vi.fn(),
}));

const MB = 1_000_000;
const FILE_SIZE = 1_000_000 * MB;
const SMALL = 2000;
const KEEP_AWAKE = "Keep this tab open and your computer awake.";
const STALLED = "Nothing has been sent for more than 2 minutes.";

// How to move the scans and the uploads of the running batch along, each in the order they started.
let scans: {
  onProgress: (fraction: number, wasRead: boolean) => void;
  resolve: (etag: string) => void;
  reject: (error: Error) => void;
}[] = [];
let uploads: { onProgress: (bytesDone: number) => void; finish: (outcome: UploadOutcome) => void }[] = [];
// The real upload can be waiting to try a part again, and notices a Cancel only after that.
let abortTakesMs = 0;

/** The visible text of a message, or null when it is hidden. */
function textOf(message: HTMLElement, separator: string): string | null {
  if (message.hidden) return null;
  const lines = Array.from(message.querySelectorAll<HTMLElement>("strong, span"));
  return lines.flatMap((line) => (line.hidden ? [] : [line.textContent.trim().replace(/\s+/g, " ")])).join(separator);
}
const note = () => textOf(el("long-upload-note"), ". ");
const hint = () => textOf(el("slow-transfer-hint"), " ");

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

/** Stages a folder with files of these sizes, and uploads just the first `count` of them. */
async function startUploadingFirst(count: number, ...sizes: number[]): Promise<void> {
  const files = sizes.map((size, i) => fakeFolderFile(`video-${i}.bin`, `base/video-${i}.bin`, size));
  pickFolder(files);
  await vi.advanceTimersByTimeAsync(500); // for the pauses in which many files are listed
  if (count < files.length) selectOnly(...files.slice(0, count).map((file) => file.name));
  await uploadSelected();
}

/** Uploads all that is left of the staged folder. */
async function uploadRest(): Promise<void> {
  el("select-all-btn").click();
  await uploadSelected();
}

async function uploadSelected(): Promise<void> {
  scans = [];
  uploads = [];
  el("upload-all-btn").click();
  await flushMicrotasks();
}

const startUploading = (...sizes: number[]): Promise<void> => startUploadingFirst(sizes.length, ...sizes);

/** Lets all scans end that have not been told otherwise. */
async function finishScans(): Promise<void> {
  for (const scan of scans) scan.resolve("etag");
  await flushMicrotasks();
}

/** Sends small files for a bit longer than a minute, in all uploads but that of a large file, which gets
 *  on at 100 MB/s next to them. Each small one takes ten seconds for its requests. */
async function sendSmallFiles(large?: (typeof uploads)[number]): Promise<void> {
  const finished = new Set(large ? [large] : []);
  await runAt(100 * MB, 70, 0, (bytesDone) => {
    large?.onProgress(bytesDone);
    if (bytesDone % (1000 * MB) > 0) return;
    for (const upload of uploads) {
      if (!finished.has(upload)) upload.finish("done");
      finished.add(upload);
    }
  });
}

async function finishScan(index = 0): Promise<void> {
  scans[index].resolve("etag");
  await flushMicrotasks();
}

async function reset(): Promise<void> {
  el("reset-all-btn").click();
  await flushMicrotasks();
}

const uploaded = (bytesDone: number) => uploads[0].onProgress(bytesDone);

beforeAll(async () => {
  Object.defineProperty(navigator, "hardwareConcurrency", { value: 2, configurable: true });
  vi.mocked(createHashPool).mockReturnValue({
    hash: (_file, _parts, onProgress, signal) =>
      new Promise<string>((resolve, reject) => {
        scans.push({ onProgress, resolve, reject });
        signal?.addEventListener("abort", () => reject(new InterruptedError()), { once: true });
      }),
  });
  vi.mocked(uploadFile).mockImplementation(async (_row, _file, _path, _cfg, activeUploads, job, onProgress) => {
    try {
      await job.promise;
    } catch {
      return "cancelled";
    }
    const controller = new AbortController();
    activeUploads.add(controller);
    return new Promise<UploadOutcome>((resolve) => {
      uploads.push({ onProgress: onProgress!, finish: resolve });
      controller.signal.addEventListener("abort", () => setTimeout(() => resolve("cancelled"), abortTakesMs));
    });
  });
  await bootMain();
  useFakeClock();
});

afterAll(() => {
  vi.useRealTimers();
});

// Has to stay first: every Reset makes a new estimate, and this one tests the one that the page starts with.
it("goes by the number of small files, which take their time for the requests", async () => {
  await startUploading(...Array<number>(900).fill(SMALL));
  await finishScans();
  await sendSmallFiles();
  // 443 rounds of ten seconds.
  expect(note()).toBe(`About 1 hour left. ${KEEP_AWAKE}`);
  await reset();
});

it("gives the least time left during the scan, and an estimate during the upload", async () => {
  await startUploading(FILE_SIZE);
  const scanned = (bytesDone: number) => scans[0].onProgress(bytesDone / FILE_SIZE, true);
  let bytesDone = await runAt(100 * MB, 55, 0, scanned);
  expect(note()).toBeNull();
  bytesDone = await runAt(100 * MB, 10, bytesDone, scanned);
  expect(note()).toBe(`At least 2 hours left. ${KEEP_AWAKE}`);
  expect(hint()).toBeNull();

  // Hours of upload follow the last minutes of the scan, and the first of them has no estimate yet.
  await runAt(12_000 * MB, 60, bytesDone, scanned);
  expect(note()).toBe(KEEP_AWAKE);
  await finishScan();
  await runAt(20 * MB, 30, 0, uploaded);
  expect(note()).toBe(KEEP_AWAKE);

  await runAt(20 * MB, 35, 20 * MB * 30, uploaded);
  expect(note()).toBe(`About 14 hours left. ${KEEP_AWAKE}`);
  expect(hint()).toBeNull();
});

it("says so when nothing is sent, instead of the note, until something is", async () => {
  await vi.advanceTimersByTimeAsync(118_000);
  expect(hint()).toBeNull();
  await vi.advanceTimersByTimeAsync(3000);
  expect(hint()).toContain(STALLED);
  expect(note()).toBeNull();
  expect(hint()).toContain("If the issue persists, please contact our helpdesk.");
  expect(el<HTMLAnchorElement>("helpdesk-link").href).toBe(el<HTMLAnchorElement>("consultation-link").href);
  expect(el("slow-transfer-btn").hidden).toBe(true);

  // A part that starts over takes back what it sent, which sends nothing.
  uploaded(1000 * MB);
  await vi.advanceTimersByTimeAsync(1000);
  expect(hint()).toContain(STALLED);

  await runAt(20 * MB, 2, 1000 * MB, uploaded);
  expect(hint()).toBeNull();
  expect(note()).toContain(KEEP_AWAKE);
});

it("keeps both to itself while the archive checks a file, and after a file failed", async () => {
  uploaded(FILE_SIZE * 0.999);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(hint()).toBeNull();
  expect(note()).toBeNull();

  uploaded(FILE_SIZE);
  uploads[0].finish("error");
  await flushMicrotasks();
  // Another part of the file that was still on its way.
  uploaded(FILE_SIZE / 2);
  await vi.advanceTimersByTimeAsync(600_000);
  expect(hint()).toBeNull();
  expect(note()).toBeNull();
  expect(el("progress-upload-pct").textContent).toBe("100%");
  await reset();
});

it("goes by the scan as long as only small files are sent next to it", async () => {
  await startUploading(SMALL, FILE_SIZE);
  await finishScan(0);
  await runAt(100 * MB, 65, 0, (bytesDone) => {
    scans[1].onProgress(bytesDone / FILE_SIZE, true);
    uploaded((bytesDone / FILE_SIZE) * SMALL);
  });
  // The upload's own speed would give more than 100 days.
  expect(note()).toBe(`At least 2 hours left. ${KEEP_AWAKE}`);
  await reset();
});

it("goes by the upload once a large file is sent next to the scan, or by the scan if that takes longer", async () => {
  await startUploading(440_000 * MB, FILE_SIZE);
  await finishScan(0);
  const scanAndSend = (uploadBytesPerSec: number, from: number) =>
    runAt(100 * MB, 65, from, (bytesDone) => {
      scans[1].onProgress(bytesDone / FILE_SIZE, true);
      uploaded((bytesDone * uploadBytesPerSec) / (100 * MB));
    });
  await scanAndSend(20 * MB, 0);
  expect(note()).toBe(`About 20 hours left. ${KEEP_AWAKE}`);
  await reset();

  await startUploading(440_000 * MB, FILE_SIZE);
  await finishScan(0);
  await scanAndSend(1000 * MB, 0);
  expect(note()).toBe(`About 3 hours left. ${KEEP_AWAKE}`);
  await reset();
});

it("sees that tiny files get through, although there is always one that waits for its first bytes", async () => {
  await startUploading(...Array<number>(200).fill(400));
  await finishScans();
  uploads[0].onProgress(0);
  for (let i = 1; i < 150; i++) {
    uploads[i].onProgress(0);
    await vi.advanceTimersByTimeAsync(1000);
    uploads[i - 1].onProgress(400 * 0.999);
    uploads[i - 1].finish("done");
    await flushMicrotasks();
  }
  expect(hint()).toBeNull();
  await reset();
});

it("gives no time left while small files are scanned and mostly large ones wait for their turn", async () => {
  await startUploading(...Array<number>(100).fill(SMALL), FILE_SIZE);
  await runAt(SMALL / 100, 65, 0, (bytesDone) => scans[0].onProgress(bytesDone / SMALL, true));
  // The small file's speed would give more than 100 days.
  expect(note()).toBeNull();

  for (const scan of scans.slice(0, 100)) scan.resolve("etag");
  await flushMicrotasks();
  await runAt(100 * MB, 65, 0, (bytesDone) => scans[100].onProgress(bytesDone / FILE_SIZE, true));
  expect(note()).toBe(`At least 2 hours left. ${KEEP_AWAKE}`);
  await reset();
});

it("counts only what a failed scan left undone as given up", async () => {
  await startUploading(FILE_SIZE, FILE_SIZE);
  scans[0].onProgress(0.5, false);
  scans[0].reject(new Error("The file could not be read."));
  await flushMicrotasks();
  await runAt(100 * MB, 65, 0, (bytesDone) => scans[1].onProgress(bytesDone / FILE_SIZE, true));
  expect(note()).toBe(`At least 2 hours left. ${KEEP_AWAKE}`);
  await reset();
});

it("goes by the speed of the large files while mostly those are left", async () => {
  await startUploading(SMALL, FILE_SIZE);
  await finishScans();
  await runAt(SMALL / 100, 65, 0, uploaded);
  // The small file's speed would give more than 100 days.
  expect(note()).toBeNull();
  await runAt(20 * MB, 65, 0, (bytesDone) => uploads[1].onProgress(bytesDone));
  expect(note()).toBe(`About 14 hours left. ${KEEP_AWAKE}`);
  await reset();
});

it("goes by the small files next to a large one that is done sooner", async () => {
  await startUploading(...Array<number>(1800).fill(SMALL), 200_000 * MB);
  await finishScans();
  await sendSmallFiles(uploads[1]);
  // The large one alone would take half an hour.
  expect(note()).toBe(`About 2 hours left. ${KEEP_AWAKE}`);
  await reset();
});

it("goes by the size of the files up to 100 MB, without those that could not be read", async () => {
  await startUploading(...Array<number>(360).fill(90 * MB));
  for (const scan of scans.slice(0, 120)) scan.reject(new Error("The file could not be read."));
  await finishScans();
  await runAt(MB, 65, 0, (bytesDone) => {
    for (const { onProgress } of uploads) onProgress(bytesDone);
  });
  expect(note()).toBe(`About 3 hours left. ${KEEP_AWAKE}`);
  await reset();
});

it("does not take files for slow that wait for the connection next to another upload", async () => {
  await startUploadingFirst(2, FILE_SIZE, FILE_SIZE, ...Array<number>(240).fill(90 * MB));
  await finishScans();
  const large = uploads;
  await uploadRest();
  await finishScans();
  await runAt(50 * MB, 65, 0, (bytesDone) => {
    for (const { onProgress } of large) onProgress(bytesDone);
    for (const { onProgress } of uploads) onProgress(bytesDone / 1000);
  });
  // By their own speed, the 90 MB files would take 60 hours.
  expect(note()).toBe(`About 6 hours left. ${KEEP_AWAKE}`);
  await reset();
});

it("goes by the small files once mostly those are left", async () => {
  await startUploadingFirst(1, FILE_SIZE, ...Array<number>(900).fill(SMALL));
  await finishScan();
  const [large] = uploads;
  await uploadRest();
  await finishScans();
  // The archive already has the large file, so it never gives a speed.
  large.onProgress(FILE_SIZE);
  large.finish("done");
  await flushMicrotasks();
  await sendSmallFiles();
  expect(note()).toBe(`About 1 hour left. ${KEEP_AWAKE}`);
  await reset();
});

it("does not wait for the speed of a large file that could not be read", async () => {
  await startUploading(...Array<number>(900).fill(SMALL), FILE_SIZE);
  scans.pop()!.reject(new Error("The file could not be read."));
  await finishScans();
  await sendSmallFiles();
  expect(note()).toBe(`About 1 hour left. ${KEEP_AWAKE}`);
  await reset();
});

it("does not count what a failed file never sent as work that is left", async () => {
  await startUploading(240_000 * MB, FILE_SIZE);
  await finishScans();
  await runAt(20 * MB, 65, 0, uploaded);
  expect(note()).toBe(`About 17 hours left. ${KEEP_AWAKE}`);

  uploads[1].onProgress(100 * MB);
  uploads[1].onProgress(FILE_SIZE);
  uploads[1].finish("error");
  await flushMicrotasks();
  uploads[1].onProgress(200 * MB);
  await runAt(20 * MB, 5, 20 * MB * 65, uploaded);
  expect(note()).toBe(`About 3 hours left. ${KEEP_AWAKE}`);
  await reset();
});

it("does not count files that a Cancel ended before their turn as work that is left", async () => {
  // Two are uploaded at a time, so the largest one is still waiting.
  await startUploadingFirst(3, SMALL, 200 * MB, FILE_SIZE, ...Array<number>(900).fill(SMALL));
  await finishScans();
  el("cancel-all-btn").click();
  await vi.advanceTimersByTimeAsync(5000);
  expect(el("progress-footer-left").textContent).toBe("3 cancelled");

  await uploadRest();
  await finishScans();
  await sendSmallFiles();
  // With the large file counted in, this would wait for the speed of a large file.
  expect(note()).toBe(`About 1 hour left. ${KEEP_AWAKE}`);
  await reset();
});

it("replaces the slow hint while a slow upload is stalled, and brings it back after", async () => {
  await startUploading(FILE_SIZE);
  await finishScan();
  const sent = await runAt(4 * MB, 65, 0, uploaded);
  expect(hint()).toContain("Your upload is running at about");
  expect(el("slow-transfer-btn").hidden).toBe(false);

  await vi.advanceTimersByTimeAsync(121_000);
  expect(hint()).toContain(STALLED);
  expect(el("slow-transfer-btn").hidden).toBe(true);
  expect(note()).toBeNull();

  await runAt(4 * MB, 2, sent, uploaded);
  expect(hint()).toContain("Your upload is running at about");
  expect(el("slow-transfer-btn").hidden).toBe(false);
  expect(note()).toContain(KEEP_AWAKE);
  await reset();
});

it("clears the stall message on Cancel, also when the upload takes a moment to stop", async () => {
  abortTakesMs = 3000;
  await startUploading(FILE_SIZE);
  await finishScan();
  // Waiting for the archive's answer before the first part is no stall.
  await vi.advanceTimersByTimeAsync(300_000);
  expect(hint()).toBeNull();

  uploaded(0);
  await vi.advanceTimersByTimeAsync(121_000);
  expect(hint()).toContain(STALLED);
  el("cancel-all-btn").click();
  for (let step = 0; step < 8; step++) {
    await vi.advanceTimersByTimeAsync(500);
    expect(hint()).toBeNull();
  }
  expect(el("progress-footer-left").textContent).toBe("1 cancelled");
  await reset();
});

it("clears the note on Cancel, also when the upload takes a moment to stop", async () => {
  await startUploading(FILE_SIZE);
  await finishScan();
  await runAt(20 * MB, 65, 0, uploaded);
  expect(note()).toContain(KEEP_AWAKE);
  el("cancel-all-btn").click();
  for (let step = 0; step < 8; step++) {
    await vi.advanceTimersByTimeAsync(500);
    expect(note()).toBeNull();
  }
  expect(el("progress-footer-left").textContent).toBe("1 cancelled");
});
