// @vitest-environment jsdom
// Boots src/main.ts with the recommendations card minimized and runs real (non-mock) batches at a
// slow, steady speed, to see the slow-transfer hint come and go: for the scan, for the upload, on
// "Cancel" and on "Reset". The hash pool and the per-file upload are fakes that move only when the
// test says so, on fake timers. When exactly a transfer counts as slow is covered by
// slow-transfer.test.ts.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { bootMain, el, fakeFolderFile, pickFolder } from "./helpers/mainHarness";
import { SPEED_TIPS_COLLAPSED_KEY } from "../../src/lib/settings";
import { createHashPool } from "../../src/lib/etag-worker";
import { uploadFile, type UploadOutcome } from "../../src/ui/processFile";

vi.mock("../../src/lib/etag-worker");
vi.mock("../../src/ui/processFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/ui/processFile")>()),
  uploadFile: vi.fn(),
}));

const FILE_SIZE = 1_000_000_000_000;

// How to move the scans of the running batch along, and the upload that started last.
let scans: { onProgress: (fraction: number) => void; resolve: (etag: string) => void }[] = [];
let onUploadProgress: (bytesDone: number) => void;
let finishUpload: () => void;
const scrollIntoView = vi.fn();

const hint = () => el("slow-transfer-hint");

// Lets the promise chains between timers settle (fake timers never block microtasks).
async function flushMicrotasks(turns = 25): Promise<void> {
  for (let i = 0; i < turns; i++) await Promise.resolve();
}

const scanned = (bytesDone: number) => scans[0].onProgress(bytesDone / FILE_SIZE);
const uploaded = (bytesDone: number) => onUploadProgress(bytesDone);

/** Moves the file along at a steady speed, a step a second, from one second of its phase to another. */
async function runAt(
  bytesPerSec: number,
  [from, to]: [number, number],
  report: (bytesDone: number) => void,
): Promise<void> {
  for (let second = from + 1; second <= to; second++) {
    report(bytesPerSec * second);
    await vi.advanceTimersByTimeAsync(1000);
  }
}

async function startBatch(...names: string[]): Promise<void> {
  scans = [];
  pickFolder(names.map((name) => fakeFolderFile(name, `base/${name}`, FILE_SIZE)));
  await flushMicrotasks();
  el("upload-all-btn").click();
  await flushMicrotasks();
}

async function finishScans(): Promise<void> {
  for (const scan of scans) scan.resolve("etag");
  await flushMicrotasks();
  await vi.advanceTimersByTimeAsync(500);
}

beforeAll(async () => {
  // jsdom has no layout, so no scrollIntoView either.
  Element.prototype.scrollIntoView = scrollIntoView;
  localStorage.setItem(SPEED_TIPS_COLLAPSED_KEY, "1");
  // Two uploads at a time, so that a third file of a batch waits its turn.
  Object.defineProperty(navigator, "hardwareConcurrency", { value: 2, configurable: true });

  vi.mocked(createHashPool).mockReturnValue({
    hash: (_file, _parts, onProgress, signal) =>
      new Promise<string>((resolve, reject) => {
        scans.push({ onProgress, resolve });
        signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
      }),
  });
  vi.mocked(uploadFile).mockImplementation(async (_row, file, _path, _cfg, activeUploads, _job, onProgress) => {
    onUploadProgress = onProgress!;
    const controller = new AbortController();
    activeUploads.add(controller);
    return new Promise<UploadOutcome>((resolve) => {
      finishUpload = () => resolve("done");
      controller.signal.addEventListener("abort", () => {
        activeUploads.delete(controller);
        // One of them takes a moment to stop, so that another upload starts while it still counts.
        if (file.name === "second.bin") setTimeout(() => resolve("cancelled"), 100);
        else resolve("cancelled");
      });
    });
  });

  await bootMain();
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "performance",
    ],
  });
});

afterAll(() => {
  vi.useRealTimers();
});

describe("the slow-transfer hint", () => {
  it("appears once a scan has been slow for a minute, and names the drive", async () => {
    await startBatch("a.bin");
    await runAt(30 * 1024 * 1024, [0, 55], scanned);
    expect(hint().hidden).toBe(true);
    await runAt(30 * 1024 * 1024, [55, 65], scanned);
    expect(hint().hidden).toBe(false);
    expect(el("slow-transfer-text").textContent).toBe(
      "Your files are being read at about 30 MB/s. A faster drive, or a USB 3.0, USB-C or Thunderbolt connection, usually helps most.",
    );
  });

  it("is a status message that is left alone while there is nothing new to say", async () => {
    expect(hint().closest('[role="status"]')).not.toBeNull();
    const changes: MutationRecord[] = [];
    const observer = new MutationObserver((records) => changes.push(...records));
    observer.observe(hint().parentElement!, { attributes: true, characterData: true, childList: true, subtree: true });
    await vi.advanceTimersByTimeAsync(5000);
    observer.disconnect();
    expect(changes).toEqual([]);
  });

  it("opens the minimized recommendations card, scrolls there, and leaves the preference alone", () => {
    expect(el("speed-tips-body").hidden).toBe(true);
    el("slow-transfer-btn").click();
    expect(el("speed-tips-body").hidden).toBe(false);
    expect(el("speed-tips-toggle").getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(el("speed-tips-toggle"));
    expect(scrollIntoView.mock.contexts).toEqual([el("speed-tips-toggle")]);
    expect(localStorage.getItem(SPEED_TIPS_COLLAPSED_KEY)).toBe("1");
  });

  it("goes away when the scan finishes, and comes back for a slow upload", async () => {
    await finishScans();
    expect(hint().hidden).toBe(true);
    await runAt(4 * 1024 * 1024, [0, 65], uploaded);
    expect(hint().hidden).toBe(false);
    expect(el("slow-transfer-text").textContent).toBe(
      "Your upload is running at about 4.0 MB/s. A wired connection usually helps most.",
    );
  });

  it("goes away on Cancel", async () => {
    el("cancel-all-btn").click();
    await flushMicrotasks();
    expect(el("progress-footer-left").textContent).toBe("1 cancelled");
    expect(hint().hidden).toBe(true);
  });

  it("goes away on Cancel even when a file that was waiting its turn goes on to upload", async () => {
    await startBatch("first.bin", "second.bin", "third.bin");
    await finishScans();
    await runAt(4 * 1024 * 1024, [0, 65], uploaded);
    expect(hint().hidden).toBe(false);

    vi.mocked(uploadFile).mockClear();
    el("cancel-all-btn").click();
    await flushMicrotasks();
    expect(uploadFile).toHaveBeenCalledTimes(1);
    expect(hint().hidden).toBe(true);
    await runAt(4 * 1024 * 1024, [0, 30], uploaded);
    expect(hint().hidden).toBe(true);
    el("reset-all-btn").click();
  });

  it("stays while the upload waits for the next file's scan", async () => {
    await startBatch("scanned.bin", "still-scanning.bin");
    scans[0].resolve("etag");
    await flushMicrotasks();
    await runAt(4 * 1024 * 1024, [0, 65], uploaded);
    expect(hint().hidden).toBe(false);

    finishUpload();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(el("progress-footer-left").textContent).toBe("1 done");
    expect(hint().hidden).toBe(false);
    el("reset-all-btn").click();
    await flushMicrotasks();
  });

  it("goes away on Reset, and the next batch is measured from its own start", async () => {
    await startBatch("b.bin");
    await finishScans();
    await runAt(4 * 1024 * 1024, [0, 65], uploaded);
    expect(hint().hidden).toBe(false);

    el("reset-all-btn").click();
    expect(hint().hidden).toBe(true);

    await startBatch("c.bin");
    await finishScans();
    await runAt(4 * 1024 * 1024, [0, 55], uploaded);
    expect(hint().hidden).toBe(true);
    await runAt(4 * 1024 * 1024, [55, 65], uploaded);
    expect(hint().hidden).toBe(false);
  });
});
