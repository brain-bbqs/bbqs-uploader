// @vitest-environment jsdom
// Boots src/main.ts signed in and follows batches of very different files: the order in which they are
// scanned and uploaded, what their rows say meanwhile, and the speeds in the transfer report. The hash
// pool and the per-file upload are fakes that move only when the test says so, on a fake clock.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { InterruptedError } from "@brain-bbqs/utils";
import { bootMain, el, fakeFolderFile, pickFolder } from "./helpers/mainHarness";
import {
  fetchArchiveUser,
  fetchDraftMetadata,
  listIncomingDandisets,
  type OAuthTokenSet,
} from "@brain-bbqs/ember-client";
import { createHashPool, type HashProgress } from "../../src/lib/etag-worker";
import { ensureFreshToken, handleRedirectCallback } from "../../src/lib/oauth";
import { listRemoteFiles } from "../../src/lib/remote-listing";
import { STORAGE_KEY } from "../../src/lib/settings";
import { uploadTransferReport } from "../../src/lib/transfer-report";
import type { UploadOutcome } from "../../src/lib/upload-outcome";
import { uploadFile } from "../../src/ui/processFile";

vi.mock("../../src/lib/oauth");
vi.mock("../../src/lib/etag-worker");
vi.mock("@brain-bbqs/ember-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@brain-bbqs/ember-client")>()),
  fetchArchiveUser: vi.fn(),
  listIncomingDandisets: vi.fn(),
  fetchDraftMetadata: vi.fn(),
}));
vi.mock("../../src/lib/remote-listing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/remote-listing")>()),
  listRemoteFiles: vi.fn(),
}));
vi.mock("../../src/ui/processFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/ui/processFile")>()),
  uploadFile: vi.fn(),
}));
vi.mock("../../src/lib/transfer-report", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/transfer-report")>()),
  uploadTransferReport: vi.fn(),
}));

const TOKENS: OAuthTokenSet = {
  accessToken: "access",
  refreshToken: "refresh",
  expiresAt: Number.MAX_SAFE_INTEGER,
};
const MB = 1_000_000;

interface Scan {
  file: File;
  start: () => void;
  onProgress: HashProgress;
  finish: () => void;
  fail: () => void;
}
interface Upload {
  file: File;
  onProgress: (bytesDone: number) => void;
  finish: (outcome: UploadOutcome) => void;
}
// Both in the order in which the page asked for them.
let scans: Scan[] = [];
let uploads: Upload[] = [];

const named = <T extends { file: File }>(list: T[], name: string): T => list.find(({ file }) => file.name === name)!;
const names = (list: { file: File }[]): string[] => list.map(({ file }) => file.name);
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** Stages a folder with files of these sizes in MB, listed in this order, and uploads it. */
async function upload(sizes: Record<string, number>): Promise<void> {
  pickFolder(Object.entries(sizes).map(([name, mb]) => fakeFolderFile(name, `base/${name}`, mb * MB)));
  await advance(500);
  el("upload-all-btn").click();
  await advance(0);
}

/** What the rows say, as listed; null for one without a badge. */
const badges = (): (string | null)[] =>
  Array.from(document.querySelectorAll<HTMLSpanElement>('#file-list [data-role="badge"]'), (badge) =>
    badge.hidden ? null : badge.textContent,
  );

beforeAll(async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("network disabled in test"))),
  );
  Object.defineProperty(navigator, "hardwareConcurrency", { value: 2, configurable: true });
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ dandisetId: "000123", oauth: TOKENS }));

  vi.mocked(handleRedirectCallback).mockResolvedValue(null);
  vi.mocked(ensureFreshToken).mockImplementation((tokens) => Promise.resolve(tokens));
  vi.mocked(fetchArchiveUser).mockResolvedValue(null);
  vi.mocked(listIncomingDandisets).mockResolvedValue({
    datasets: [{ identifier: "000123", title: "Incoming: Real set", embargoed: true }],
    unverified: 0,
  });
  vi.mocked(fetchDraftMetadata).mockResolvedValue({});
  vi.mocked(listRemoteFiles).mockResolvedValue(new Map());
  vi.mocked(uploadTransferReport).mockResolvedValue(undefined);
  vi.mocked(createHashPool).mockReturnValue({
    hash: (file, _parts, onProgress, signal, _cacheKey, onStart) =>
      new Promise((resolve, reject) => {
        const fail = () => reject(new Error("The file could not be read."));
        scans.push({ file, start: onStart!, onProgress, finish: () => resolve("etag"), fail });
        signal!.addEventListener("abort", () => reject(new InterruptedError()));
      }),
  });
  vi.mocked(uploadFile).mockImplementation(async (_row, file, _path, _cfg, _active, job, onUploadProgress) => {
    try {
      await job.promise;
    } catch {
      return "cancelled";
    }
    return new Promise((resolve) => uploads.push({ file, onProgress: onUploadProgress!, finish: resolve }));
  });

  await bootMain();
  await vi.waitFor(() => {
    expect(el("dandiset-single").hidden).toBe(false);
  });
  vi.useFakeTimers();
});

beforeEach(async () => {
  el("reset-all-btn").click();
  await advance(0); // sends a last report on a batch that was still running
  scans = [];
  uploads = [];
  vi.mocked(uploadTransferReport).mockClear();
  vi.setSystemTime("2026-01-02T03:00:00.000Z");
});

afterAll(() => {
  vi.useRealTimers();
});

describe("a batch of very different files", () => {
  it("is scanned from small to large, and uploaded with a large file next to the small ones", async () => {
    await upload({
      "0-raw.bin": 900_000,
      "1-video.mp4": 6000,
      "2-notes.txt": 3,
      "3-video.mp4": 5000,
      "5-table.csv": 2.5,
    });
    expect(names(scans)).toEqual(["2-notes.txt", "5-table.csv", "1-video.mp4", "3-video.mp4", "0-raw.bin"]);

    for (const scan of scans) scan.finish();
    await advance(0);
    // Two at a time.
    expect(names(uploads)).toEqual(["2-notes.txt", "1-video.mp4"]);
    named(uploads, "2-notes.txt").finish("done");
    await advance(0);
    expect(names(uploads).slice(2)).toEqual(["5-table.csv"]);
    named(uploads, "5-table.csv").finish("done");
    named(uploads, "1-video.mp4").finish("done");
    await advance(0);
    expect(names(uploads).slice(3)).toEqual(["3-video.mp4", "0-raw.bin"]);
  });

  it("says what each file waits for, and shows a scan only for those whose turn has come", async () => {
    vi.mocked(listRemoteFiles).mockResolvedValueOnce(new Map([["sourcedata/raw/other.bin", 1]]));
    pickFolder(["first.mp4", "second.mp4", "third.mp4"].map((name) => fakeFolderFile(name, `base/${name}`, 2000 * MB)));
    await advance(500);
    expect(badges()).toEqual(["New", "New", "New"]);
    el("upload-all-btn").click();
    await advance(0);
    expect(badges()).toEqual(["Waiting", "Waiting", "Waiting"]);

    scans[0].start();
    expect(badges()).toEqual(["Scanning", "Waiting", "Waiting"]);
    scans[1].start();
    scans[0].finish();
    await advance(0);
    expect(badges()).toEqual(["Scanned", "Scanning", "Waiting"]);
    scans[2].start();
    scans[1].finish();
    scans[2].fail(); // although its upload has to wait for its turn
    await advance(0);
    expect(badges()).toEqual(["Scanned", "Scanned", "Error"]);
    expect(el("file-list").textContent).toContain("The file could not be read.");
  });

  it("is reported with the speed at which each file was read and sent, without the wait before it", async () => {
    await upload({ "video.mp4": 5000, "table.csv": 1, "known.mp4": 6000, "half.mp4": 5000, "never.mp4": 5000 });
    const [table, video, known, half, never] = scans;
    // Half of this one was scanned in an earlier session, which counts as done from the start.
    known.onProgress(0.5, false);
    table.start();
    await advance(1000);
    table.onProgress(1, true);
    table.finish();
    video.start();
    await advance(10_000);
    video.onProgress(0.5, true);
    await advance(10_000);
    video.onProgress(1, true);
    video.finish();
    known.start();
    await advance(15_000);
    known.onProgress(1, true);
    known.finish();
    half.start();
    await advance(7000);
    half.onProgress(0.5, true);
    never.start();
    await advance(3000);

    named(uploads, "table.csv").onProgress(1 * MB); // the archive already has it
    named(uploads, "table.csv").finish("done");
    named(uploads, "video.mp4").onProgress(4995 * MB);
    named(uploads, "video.mp4").onProgress(5000 * MB);
    named(uploads, "video.mp4").finish("done");
    await advance(0);
    named(uploads, "known.mp4").onProgress(6000 * MB); // the same, but the rest of it is cancelled
    named(uploads, "known.mp4").finish("cancelled");
    el("cancel-all-btn").click();
    await advance(0);

    expect(uploadTransferReport).toHaveBeenCalledTimes(1);
    const [, { files }] = vi.mocked(uploadTransferReport).mock.calls[0];
    // As listed, not as scanned.
    expect(files).toMatchObject([
      {
        path: "sourcedata/raw/base/video.mp4",
        checksum: { startedAt: "2026-01-02T03:00:01.500Z", completedAt: "2026-01-02T03:00:21.500Z", MBps: 250 },
        upload: { startedAt: "2026-01-02T03:00:21.500Z", completedAt: "2026-01-02T03:00:46.500Z", MBps: 200 },
      },
      { path: "sourcedata/raw/base/table.csv", checksum: { MBps: 1 }, upload: null, status: "done" },
      { path: "sourcedata/raw/base/known.mp4", checksum: { MBps: 200 }, upload: null, status: "cancelled" },
      { path: "sourcedata/raw/base/half.mp4", checksum: { MBps: 250 }, upload: null, status: "cancelled" },
      { path: "sourcedata/raw/base/never.mp4", checksum: null, upload: null, status: "cancelled" },
    ]);
  });
});
