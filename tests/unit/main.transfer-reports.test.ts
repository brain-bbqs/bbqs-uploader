// @vitest-environment jsdom
// Boots src/main.ts signed in with two datasets and follows the transfer reports of one long batch:
// one file fails, one is slow to upload and one never gets past its scan. The boot runs on real
// timers; from the batch on, timeouts and clocks are fake, so the minutes between reports pass at
// once. When a report is due at all is covered by batch-reporter.test.ts.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, describe, expect, it, vi, type MockInstance } from "vitest";
import { InterruptedError } from "@brain-bbqs/utils";
import { bootMain, el, fakeFolderFile, pickFolder } from "./helpers/mainHarness";
import {
  fetchArchiveUser,
  fetchDraftMetadata,
  listIncomingDandisets,
  type OAuthTokenSet,
} from "@brain-bbqs/ember-client";
import { ERROR_REPORT_DELAY_MS, FIRST_REPORT_MS, REPORT_INTERVAL_MS } from "../../src/lib/batch-reporter";
import { createHashPool } from "../../src/lib/etag-worker";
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

function tokens(accessToken: string): OAuthTokenSet {
  return { accessToken, refreshToken: "refresh", expiresAt: Number.MAX_SAFE_INTEGER };
}

const MB = 1_000_000;
let warnSpy: MockInstance;
let sendSlow: (bytesDone: number) => void;
let settleFailing: () => void;
let settleSlow: (outcome: UploadOutcome) => void;

const reports = () => vi.mocked(uploadTransferReport).mock.calls;
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeAll(async () => {
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("network disabled in test"))),
  );
  Object.defineProperty(navigator, "hardwareConcurrency", { value: 4, configurable: true });
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ dandisetId: "000123", oauth: tokens("first-access") }));

  vi.mocked(handleRedirectCallback).mockResolvedValue(null);
  vi.mocked(ensureFreshToken).mockImplementation((current) => Promise.resolve(current));
  vi.mocked(fetchArchiveUser).mockResolvedValue(null);
  vi.mocked(listIncomingDandisets).mockResolvedValue({
    datasets: [
      { identifier: "000123", title: "Incoming: First", embargoed: true },
      { identifier: "000456", title: "Incoming: Second", embargoed: true },
    ],
    unverified: 0,
  });
  vi.mocked(fetchDraftMetadata).mockResolvedValue({});
  vi.mocked(listRemoteFiles).mockResolvedValue(new Map());
  vi.mocked(uploadTransferReport).mockResolvedValue(undefined);
  vi.mocked(createHashPool).mockReturnValue({
    hash: (file, _parts, _onProgress, signal) =>
      file.name === "scanning.bin"
        ? new Promise((_, reject) => {
            signal!.addEventListener("abort", () => reject(new InterruptedError()));
          })
        : Promise.resolve("etag"),
  });
  vi.mocked(uploadFile).mockImplementation((_row, file, _path, _cfg, _active, _job, onUploadProgress) => {
    if (file.name === "failing.bin") {
      // Credited in full before it settles, as the real one does while it works out what went wrong.
      onUploadProgress!(file.size);
      return new Promise((resolve) => (settleFailing = () => resolve("error")));
    }
    if (file.name === "scanning.bin") return Promise.resolve("cancelled"); // reached once its scan is
    sendSlow = onUploadProgress!;
    return new Promise((resolve) => (settleSlow = resolve));
  });

  await bootMain();
  await vi.waitFor(() => {
    expect(el("dandiset-id").hidden).toBe(false);
  });
  pickFolder([
    fakeFolderFile("failing.bin", "base/failing.bin", 2 * MB),
    fakeFolderFile("scanning.bin", "base/scanning.bin", 3 * MB),
    fakeFolderFile("slow.bin", "base/slow.bin", 100 * MB),
  ]);
  await vi.waitFor(() => {
    expect(el("upload-all-btn").textContent).toContain("Upload 3 files (");
  });

  vi.useFakeTimers({
    toFake: ["setTimeout", "clearTimeout", "Date", "performance"],
    now: new Date("2026-01-02T03:00:00.000Z"),
  });
  el("upload-all-btn").click();
  await advance(0);
});

afterAll(() => {
  vi.useRealTimers();
});

describe("the transfer reports of a batch that takes long", () => {
  it("gives the rate so far of an upload under way, but none for a file that may have failed", async () => {
    await advance(10_000);
    sendSlow(20 * MB);
    await advance(FIRST_REPORT_MS - 10_000);

    expect(reports()).toHaveLength(1);
    const [cfg, report, batchStartedAt] = reports()[0];
    expect(cfg).toMatchObject({ dandisetId: "000123", accessToken: "first-access" });
    expect(batchStartedAt).toBe("2026-01-02T03:00:00.000Z");
    expect(report).toMatchObject({
      dandisetId: "000123",
      sessionStartedAt: "2026-01-02T03:00:00.000Z",
      updatedAt: "2026-01-02T03:01:00.000Z",
      summary: { totalBytes: 105 * MB, filesTotal: 3, filesDone: 0, filesErrored: 0 },
    });
    expect(report.files).toMatchObject([
      { path: "sourcedata/raw/base/failing.bin", status: "pending", upload: null },
      { path: "sourcedata/raw/base/scanning.bin", status: "pending", checksum: null, upload: null },
      {
        path: "sourcedata/raw/base/slow.bin",
        status: "pending",
        upload: {
          startedAt: "2026-01-02T03:00:00.000Z",
          completedAt: "2026-01-02T03:01:00.000Z",
          MBps: 0.33, // 20 MB in a minute
        },
      },
    ]);
  });

  it("follows a failed file with a report, in the same place", async () => {
    settleFailing();
    await advance(ERROR_REPORT_DELAY_MS);

    expect(reports()).toHaveLength(2);
    const [, report, batchStartedAt] = reports()[1];
    expect(batchStartedAt).toBe("2026-01-02T03:00:00.000Z");
    expect(report.summary).toMatchObject({ filesDone: 0, filesErrored: 1 });
    expect(report.files.map((f) => f.status)).toEqual(["error", "pending", "pending"]);
    expect(report.files[0].upload).toBeNull();
  });

  it("sends none while nothing moves", async () => {
    await advance(2 * REPORT_INTERVAL_MS);
    expect(reports()).toHaveLength(2);
  });

  it("stays with the dataset the batch started with, but takes a current access token", async () => {
    const select = el<HTMLSelectElement>("dandiset-id");
    select.value = "000456";
    select.dispatchEvent(new Event("change"));
    await advance(0);

    vi.mocked(ensureFreshToken).mockResolvedValueOnce(tokens("second-access"));
    sendSlow(40 * MB);
    await advance(REPORT_INTERVAL_MS);

    expect(reports()).toHaveLength(3);
    const [cfg, report] = reports()[2];
    expect(cfg).toMatchObject({ dandisetId: "000123", accessToken: "second-access" });
    expect(report.dandisetId).toBe("000123");
  });

  it("sends none once signed out, not even with a token refresh that was under way", async () => {
    let refreshed!: (fresh: OAuthTokenSet) => void;
    vi.mocked(ensureFreshToken).mockReturnValueOnce(new Promise((resolve) => (refreshed = resolve)));
    sendSlow(60 * MB);
    await advance(REPORT_INTERVAL_MS);

    el("oauth-signout-btn").click();
    refreshed(tokens("third-access"));
    await advance(0);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!)).toEqual({ dandisetId: "000456" });

    // Nor at the end of the batch.
    settleSlow("done");
    el("cancel-all-btn").click();
    await advance(REPORT_INTERVAL_MS);
    expect(el("cancel-all-btn").hidden).toBe(true);
    expect(reports()).toHaveLength(3);
    expect(warnSpy).not.toHaveBeenCalledWith("Failed to upload transfer report:", expect.anything());
  });
});
