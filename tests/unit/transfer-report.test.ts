import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  phaseStats,
  startPhase,
  uploadTransferReport,
  TRANSFER_REPORT_SCHEMA_VERSION,
} from "../../src/lib/transfer-report";
import type { TransferReport } from "../../src/lib/transfer-report";
import { uploadBlob, findExistingAsset, createOrReplaceAsset } from "../../src/lib/upload-pipeline";
import type { ArchiveConfig } from "@brain-bbqs/ember-client";

vi.mock("../../src/lib/upload-pipeline");

const uploadBlobMock = vi.mocked(uploadBlob);
const findExistingAssetMock = vi.mocked(findExistingAsset);
const createOrReplaceAssetMock = vi.mocked(createOrReplaceAsset);

const cfg: ArchiveConfig = {
  api: "https://api.example.org/api",
  web: "https://example.org",
  accessToken: "t",
  dandisetId: "000123",
};

const BATCH_STARTED_AT = "2026-01-02T03:00:59.001Z";
const BATCH_PATH = "sourcedata/raw/.transfer/transfer-2026-01-02T03-00-59-001Z.json";

function makeReport(updatedAt = "2026-01-02T03:04:05.678Z"): TransferReport {
  return {
    schemaVersion: TRANSFER_REPORT_SCHEMA_VERSION,
    dandisetId: "000123",
    sessionStartedAt: "2026-01-02T03:00:00.000Z",
    updatedAt,
    summary: { totalBytes: 10, hashMBps: 1, uploadMBps: 2, filesTotal: 1, filesDone: 1, filesErrored: 0 },
    files: [
      {
        path: "sourcedata/raw/clip.mp4",
        sizeBytes: 10,
        checksum: { startedAt: "2026-01-02T03:01:00.000Z", completedAt: "2026-01-02T03:02:00.000Z", MBps: 1 },
        upload: { startedAt: "2026-01-02T03:02:00.000Z", completedAt: "2026-01-02T03:03:00.000Z", MBps: 2 },
        status: "done",
      },
    ],
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  // Invokes the (deliberately ignored) progress callback the way the real pipeline does.
  uploadBlobMock.mockImplementation((_cfg, _file, _etag, _parts, onProgress) => {
    onProgress(1);
    return Promise.resolve({ blobId: "blob-1", reused: false });
  });
  findExistingAssetMock.mockResolvedValue(null);
  createOrReplaceAssetMock.mockResolvedValue({ asset_id: "a1", path: "p" });
});

describe("uploadTransferReport", () => {
  it("uploads the report JSON to a hidden path keyed on when the batch started", async () => {
    await uploadTransferReport(cfg, makeReport(), BATCH_STARTED_AT);

    expect(findExistingAssetMock).toHaveBeenCalledWith(cfg, BATCH_PATH);
    expect(createOrReplaceAssetMock).toHaveBeenCalledWith(cfg, BATCH_PATH, "blob-1", null, "application/json");

    // The uploaded file is the pretty-printed report itself, named after the path's last segment.
    const [, file, etag, parts] = uploadBlobMock.mock.calls[0];
    expect(file.name).toBe("transfer-2026-01-02T03-00-59-001Z.json");
    expect(file.type).toBe("application/json");
    expect(JSON.parse(await file.text())).toEqual(makeReport());
    expect(parts).toHaveLength(1);
    expect(etag).toMatch(/^[0-9a-f]{32}-1$/);
  });

  it("replaces the batch's earlier report instead of adding another", async () => {
    findExistingAssetMock.mockResolvedValue({ asset_id: "existing-asset", path: BATCH_PATH });

    await uploadTransferReport(cfg, makeReport("2026-01-02T03:09:05.678Z"), BATCH_STARTED_AT);

    expect(createOrReplaceAssetMock).toHaveBeenCalledWith(
      cfg,
      BATCH_PATH,
      "blob-1",
      "existing-asset",
      "application/json",
    );
  });

  it("threads the abort signal through to the blob upload", async () => {
    const controller = new AbortController();
    await uploadTransferReport(cfg, makeReport(), BATCH_STARTED_AT, controller.signal);
    expect(uploadBlobMock.mock.calls[0][5]).toBe(controller.signal);
  });
});

describe("phaseStats", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-01-02T03:04:05.000Z") });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("gives the average rate from the start until now, in decimal megabytes", () => {
    const start = startPhase();
    vi.advanceTimersByTime(4000);
    expect(phaseStats(start, 10_000_000)).toEqual({
      startedAt: "2026-01-02T03:04:05.000Z",
      completedAt: "2026-01-02T03:04:09.000Z",
      MBps: 2.5,
    });
  });

  it("settles for a rate of 0 when no time has passed", () => {
    expect(phaseStats(startPhase(), 10_000_000).MBps).toBe(0);
  });
});
