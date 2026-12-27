// @vitest-environment jsdom
// Boots src/main.ts and runs real (non-mock) batches at a slow, steady speed, to see the slow-
// transfer hint come and go: for the scan, for the upload, on "Cancel" and on "Reset". The hash
// pool and the per-file upload are fakes that move only when the test says so, on fake timers. When
// exactly a transfer counts as slow is covered by slow-transfer.test.ts.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { InterruptedError, isInterruption } from "@brain-bbqs/utils";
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

const FILE_SIZE = 1_000_000_000_000;

// How to move the scans and the uploads of the running batch along, each in the order they started.
let scans: {
  onProgress: (fraction: number, wasRead: boolean) => void;
  resolve: (etag: string) => void;
  reject: (error: Error) => void;
}[] = [];
let uploads: { onProgress: (bytesDone: number) => void; finish: (outcome: "done" | "error") => void }[] = [];

const hint = () => el("slow-transfer-hint");
const badgeOf = (name: string) =>
  document.querySelector(`#file-list .file-item[title$="/${name}"] [data-role="badge"]`)!.textContent;

const scanned = (bytesDone: number) => scans[0].onProgress(bytesDone / FILE_SIZE, true);
const uploaded = (bytesDone: number) => uploads.at(-1)!.onProgress(bytesDone);

/** Moves the file along at a steady speed, a step a second, from one second of its phase to another. */
async function runAt(
  bytesPerSec: number,
  [from, to]: [number, number],
  report: (bytesDone: number) => void,
): Promise<void> {
  for (let second = from + 1; second <= to; second++) {
    await vi.advanceTimersByTimeAsync(1000);
    report(bytesPerSec * second);
  }
}

/** Stages a folder with these files, of FILE_SIZE unless `sizes` has another one. */
async function stage(names: string[], sizes: Record<string, number> = {}): Promise<void> {
  pickFolder(names.map((name) => fakeFolderFile(name, `base/${name}`, sizes[name] ?? FILE_SIZE)));
  await flushMicrotasks();
}

/** Uploads just these files of the staged folder. */
async function uploadOnly(...names: string[]): Promise<void> {
  scans = [];
  uploads = [];
  selectOnly(...names);
  el("upload-all-btn").click();
  await flushMicrotasks();
}

async function startBatch(...names: string[]): Promise<void> {
  await stage(names);
  await uploadOnly(...names);
}

async function finishScans(): Promise<void> {
  for (const scan of scans) scan.resolve("etag");
  await flushMicrotasks();
  await vi.advanceTimersByTimeAsync(500);
}

beforeAll(async () => {
  // Two uploads at a time, so that a third file of a batch waits its turn.
  Object.defineProperty(navigator, "hardwareConcurrency", { value: 2, configurable: true });

  vi.mocked(createHashPool).mockReturnValue({
    hash: (_file, _parts, onProgress, signal) =>
      new Promise<string>((resolve, reject) => {
        scans.push({ onProgress, resolve, reject });
        signal?.addEventListener("abort", () => reject(new InterruptedError()), { once: true });
      }),
  });
  vi.mocked(uploadFile).mockImplementation(async (_row, file, _path, _cfg, activeUploads, job, onProgress) => {
    // What the real one makes of a scan that was cancelled or failed.
    const scanError: unknown = await job.promise.then(
      () => null,
      (e: unknown) => e,
    );
    if (isInterruption(scanError)) return "cancelled";
    if (scanError) {
      onProgress!(file.size);
      return "error";
    }
    const controller = new AbortController();
    activeUploads.add(controller);
    return new Promise<UploadOutcome>((resolve) => {
      uploads.push({
        onProgress: onProgress!,
        // Credits the whole file however much of it was sent, as the real one does.
        finish: (outcome) => {
          onProgress!(file.size);
          resolve(outcome);
        },
      });
      controller.signal.addEventListener("abort", () => {
        activeUploads.delete(controller);
        // Some take long to stop, as they wait for the archive to answer, and count until then.
        if (file.name.startsWith("lingering")) setTimeout(() => resolve("cancelled"), 90_000);
        else resolve("cancelled");
      });
    });
  });

  await bootMain();
  useFakeClock();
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
      "Your files are being read at about 30 MB/s. A faster drive, or a faster connection to it (USB 3.0 or faster, Thunderbolt or wired network), may help.",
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

  it("opens the tips for faster uploads", () => {
    const tips = el<HTMLDialogElement>("speed-tips-modal");
    expect(tips.open).toBe(false);
    el("slow-transfer-btn").click();
    expect(tips.open).toBe(true);
    tips.close();
  });

  it("goes away when the scan finishes, and comes back for a slow upload", async () => {
    await finishScans();
    expect(hint().hidden).toBe(true);
    await runAt(4 * 1024 * 1024, [0, 65], uploaded);
    expect(hint().hidden).toBe(false);
    // The scan read at 30 MB/s.
    expect(el("slow-transfer-text").textContent).toBe(
      "Your upload is running at about 4.0 MB/s, much slower than your drive can read. A wired or faster internet connection may help.",
    );
  });

  it("goes away on Cancel", async () => {
    el("cancel-all-btn").click();
    await flushMicrotasks();
    expect(el("progress-footer-left").textContent).toBe("1 cancelled");
    expect(hint().hidden).toBe(true);
    el("reset-all-btn").click();
  });

  it("is gone after a Reset, and so are the speeds, for the next batch to start with its own", async () => {
    const speeds = () => [el("progress-hash-rate").textContent, el("progress-upload-rate").textContent];
    await startBatch("a.bin");
    await runAt(30 * 1024 * 1024, [0, 40], scanned);
    await finishScans();
    await runAt(4 * 1024 * 1024, [0, 65], uploaded);
    expect(speeds()).not.toContain("—");
    expect(hint().hidden).toBe(false);

    el("reset-all-btn").click();
    await flushMicrotasks();
    await startBatch("b.bin");
    expect(speeds()).toEqual(["—", "—"]);
    expect(hint().hidden).toBe(true);
    el("reset-all-btn").click();
  });

  it("goes away on Cancel even when an upload is slow to stop, and no waiting file takes its turn", async () => {
    await startBatch("first.bin", "lingering.bin", "waiting.bin");
    await finishScans();
    await runAt(4 * 1024 * 1024, [0, 65], uploaded);
    expect(hint().hidden).toBe(false);

    vi.mocked(uploadFile).mockClear();
    el("cancel-all-btn").click();
    await flushMicrotasks();
    expect(uploadFile).not.toHaveBeenCalled();
    expect(el("progress-footer-left").textContent).toBe("2 cancelled");
    expect(hint().hidden).toBe(true);
    el("reset-all-btn").click();
  });

  it("stays while the upload waits for the next file's scan", async () => {
    await startBatch("scanned.bin", "still-scanning.bin");
    scans[0].resolve("etag");
    await flushMicrotasks();
    await runAt(4 * 1024 * 1024, [0, 65], uploaded);
    expect(hint().hidden).toBe(false);

    uploads[0].finish("done");
    await vi.advanceTimersByTimeAsync(1000);
    const speed = el("progress-upload-rate").textContent;
    await vi.advanceTimersByTimeAsync(9000);
    expect(el("progress-footer-left").textContent).toBe("1 done");
    expect(hint().hidden).toBe(false);
    expect(el("progress-upload-rate").textContent).toBe(speed); // the wait does not count as a slow upload
    el("reset-all-btn").click();
    await flushMicrotasks();
  });

  it("stays between two files while nothing is being sent, and goes away with the last one", async () => {
    await startBatch("one.bin", "two.bin", "three.bin");
    await finishScans();
    await runAt(4 * 1024 * 1024, [0, 65], uploaded);
    expect(hint().hidden).toBe(false);

    // Both running uploads end before the third one starts.
    for (const upload of uploads) upload.finish("done");
    await flushMicrotasks();
    expect(uploads).toHaveLength(3);
    expect(hint().hidden).toBe(false);

    uploads[2].finish("done");
    await flushMicrotasks();
    expect(el("progress-footer-left").textContent).toBe("3 done");
    expect(hint().hidden).toBe(true);
    el("reset-all-btn").click();
  });

  it("stays between two files of an upload when another one has ended before", async () => {
    await stage(["ends-first.bin", "one.bin", "two.bin", "three.bin"]);
    await uploadOnly("ends-first.bin");
    await finishScans();
    const [endsFirst] = uploads;
    await uploadOnly("one.bin", "two.bin", "three.bin");
    await finishScans();
    endsFirst.finish("done");
    await runAt(4 * 1024 * 1024, [0, 65], uploaded);
    expect(hint().hidden).toBe(false);

    for (const upload of uploads) upload.finish("done");
    await flushMicrotasks();
    expect(uploads).toHaveLength(3);
    expect(el("progress-footer-left").textContent).toBe("3 done");
    expect(hint().hidden).toBe(false);
    el("reset-all-btn").click();
    await flushMicrotasks();
  });

  it("does not take the credit for a file that failed for speed", async () => {
    await startBatch("fails.bin", "goes-on.bin");
    await finishScans();
    await runAt(4 * 1024 * 1024, [0, 65], uploaded);
    const message = el("slow-transfer-text").textContent;
    expect(hint().hidden).toBe(false);

    uploads[0].finish("error");
    await runAt(4 * 1024 * 1024, [65, 70], uploaded);
    expect(el("progress-footer-left").textContent).toBe("1 error");
    expect(hint().hidden).toBe(false);
    // Another part of the failed file was still on its way.
    uploads[0].onProgress(FILE_SIZE - 100_000_000);
    await runAt(4 * 1024 * 1024, [70, 75], uploaded);
    expect(hint().hidden).toBe(false);
    expect(el("slow-transfer-text").textContent).toBe(message);
    el("reset-all-btn").click();
    await flushMicrotasks();
  });

  it("counts only the work that is still to be done, not what a Cancel or a failed scan left behind", async () => {
    await stage(["cancelled-upload.bin", "cancelled-scan.bin", "short.bin", "unreadable.bin", "long.bin"], {
      "short.bin": 10_000_000_000,
    });
    await uploadOnly("cancelled-upload.bin", "cancelled-scan.bin");
    scans[0].resolve("etag");
    await flushMicrotasks();
    await runAt(4 * 1024 * 1024, [0, 5], uploaded);
    el("cancel-all-btn").click();
    await flushMicrotasks();
    expect(el("progress-footer-left").textContent).toBe("2 cancelled");

    // Less than an hour of work in each phase, with a file whose scan fails in between.
    await uploadOnly("short.bin", "unreadable.bin");
    scans[1].reject(new Error("The file could not be read."));
    await runAt(4 * 1024 * 1024, [0, 65], (bytesDone) => scans[0].onProgress(bytesDone / 10_000_000_000, true));
    expect(el("progress-footer-left").textContent).toBe("1 error, 2 cancelled");
    expect(hint().hidden).toBe(true);
    scans[0].resolve("etag");
    await flushMicrotasks();
    const { onProgress } = uploads[0];
    await runAt(4 * 1024 * 1024, [0, 65], onProgress);
    expect(hint().hidden).toBe(true);

    // The same speed, with another file to send after this one.
    await uploadOnly("long.bin");
    await runAt(4 * 1024 * 1024, [65, 70], onProgress);
    expect(hint().hidden).toBe(false);
    el("reset-all-btn").click();
    await flushMicrotasks();
  });

  it("leaves out a failed scan, and what a Cancel ended, before the upload queue gets to it", async () => {
    const files = ["lingering-1.bin", "lingering-2.bin", "waiting.bin", "unreadable.bin", "still-scanning.bin"];
    await stage([...files, "short.bin", "long.bin"], {
      "lingering-1.bin": 1_000_000_000,
      "lingering-2.bin": 1_000_000_000,
      "short.bin": 5_000_000_000,
    });
    await uploadOnly(...files);
    for (const scan of scans.slice(0, 3)) scan.resolve("etag");
    scans[3].reject(new Error("The file could not be read."));
    await flushMicrotasks();
    el("cancel-all-btn").click();
    await flushMicrotasks();
    expect(files.slice(2).map(badgeOf)).toEqual(["Cancelled", "Error", "Cancelled"]);

    // Less than an hour of work, while the two uploads that are slow to stop take both turns.
    await uploadOnly("short.bin");
    await finishScans();
    expect(el("progress-footer-left").textContent).toBe("1 cancelled");
    await runAt(4 * 1024 * 1024, [0, 65], uploaded);
    expect(hint().hidden).toBe(true);

    // Once the queue has been through all of them, nothing is left, so a long file counts in full.
    uploads[0].finish("done");
    await vi.advanceTimersByTimeAsync(30_000);
    expect(el("progress-footer-left").textContent).toBe("1 done, 1 error, 4 cancelled");
    await uploadOnly("long.bin");
    await finishScans();
    await runAt(4 * 1024 * 1024, [0, 65], uploaded);
    expect(hint().hidden).toBe(false);
    el("reset-all-btn").click();
    await flushMicrotasks();
  });

  it("forgets on Reset what was left behind, by a Cancel before it or by the Reset itself", async () => {
    await stage(["cancelled.bin", "still-scanning.bin"]);
    await uploadOnly("cancelled.bin");
    el("cancel-all-btn").click();
    await flushMicrotasks();
    await uploadOnly("still-scanning.bin");
    el("reset-all-btn").click();
    await flushMicrotasks();

    await startBatch("fresh.bin");
    await runAt(30 * 1024 * 1024, [0, 65], scanned);
    expect(hint().hidden).toBe(false);
    await finishScans();
    expect(hint().hidden).toBe(true);
    await runAt(4 * 1024 * 1024, [0, 65], uploaded);
    expect(hint().hidden).toBe(false);
    el("reset-all-btn").click();
    await flushMicrotasks();
  });

  it("does not judge the drive by a file whose checksum was saved earlier", async () => {
    await startBatch("scanned-before.bin");
    // All of it is credited at once, and only one part is read again to check it.
    scans[0].onProgress(0.999, false);
    await vi.advanceTimersByTimeAsync(1000);
    scans[0].onProgress(0.99906, true);
    await finishScans();
    await runAt(4 * 1024 * 1024, [0, 65], uploaded);
    expect(hint().hidden).toBe(false);
    expect(el("slow-transfer-text").textContent).toBe(
      "Your upload is running at about 4.0 MB/s. The drive or the connection could be the cause.",
    );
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
