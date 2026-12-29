import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InterruptedError } from "@brain-bbqs/utils";
import { uploadBlob, findExistingAsset, createOrReplaceAsset } from "../../src/lib/upload-pipeline";
import { uploadPartWithRetry } from "../../src/lib/s3-upload";
import { apiFetch, ApiError, type ArchiveConfig, type Asset, type FilePart } from "@brain-bbqs/ember-client";

vi.mock("@brain-bbqs/ember-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@brain-bbqs/ember-client")>()),
  apiFetch: vi.fn(),
}));
vi.mock("../../src/lib/s3-upload");

const apiFetchMock = vi.mocked(apiFetch);
const uploadPartMock = vi.mocked(uploadPartWithRetry);

const cfg: ArchiveConfig = {
  api: "https://api.example.org/api",
  web: "https://example.org",
  accessToken: "t",
  dandisetId: "000123",
};

const file = new File([new Uint8Array(10)], "clip.mp4");
const parts: FilePart[] = [{ number: 1, offset: 0, size: 10 }];
const etag = `${"0".repeat(32)}-1`;

/** What the archive was asked so far: the path and the options of each request. */
const archiveRequests = () => apiFetchMock.mock.calls.map(([, path, options]) => [path, options]);

beforeEach(() => {
  vi.resetAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("uploadBlob", () => {
  it("initializes, uploads every part, completes on S3, and validates", async () => {
    apiFetchMock.mockImplementation((_cfg, path) => {
      if (path === "/uploads/initialize/") {
        return Promise.resolve({
          upload_id: "u1",
          parts: [{ part_number: 1, size: 10, upload_url: "https://s3.example/p1" }],
        });
      }
      if (path === "/uploads/u1/complete/") {
        return Promise.resolve({ complete_url: "https://s3.example/complete", body: "<xml/>" });
      }
      if (path === "/uploads/u1/validate/") return Promise.resolve({ blob_id: "b1" });
      throw new Error(`unexpected apiFetch path: ${path}`);
    });
    uploadPartMock.mockImplementation((_url, blob, onProgress) => {
      onProgress(blob.size);
      return Promise.resolve("server-etag-1");
    });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, text: () => Promise.resolve("") });
    vi.stubGlobal("fetch", fetchMock);
    const progress: number[] = [];

    const result = await uploadBlob(cfg, file, etag, parts, (f) => progress.push(f));

    expect(result).toBe("b1");
    // The first one tells that the requests before the bytes are done.
    expect(progress).toEqual([0, 0.999, 0.999, 1]);
    const digest = { algorithm: "dandi:dandi-etag", value: etag };
    expect(archiveRequests()).toEqual([
      ["/uploads/initialize/", { method: "POST", json: { contentSize: 10, digest, dandiset: "000123" } }],
      // The completed parts echo S3's etags back to the completion endpoint.
      [
        "/uploads/u1/complete/",
        { method: "POST", json: { parts: [{ part_number: 1, size: 10, etag: "server-etag-1" }] } },
      ],
      ["/uploads/u1/validate/", { method: "POST" }],
    ]);
    expect(fetchMock).toHaveBeenCalledWith("https://s3.example/complete", {
      method: "POST",
      body: "<xml/>",
    });
  });

  it("reuses the existing server-side blob when initialize answers 409", async () => {
    apiFetchMock.mockImplementation((_cfg, path) => {
      if (path === "/uploads/initialize/") return Promise.reject(new ApiError("conflict", 409));
      if (path === "/blobs/digest/") return Promise.resolve({ blob_id: "existing-blob" });
      throw new Error(`unexpected apiFetch path: ${path}`);
    });
    const progress: number[] = [];

    const result = await uploadBlob(cfg, file, etag, parts, (f) => progress.push(f));

    expect(result).toBe("existing-blob");
    expect(archiveRequests().at(-1)).toEqual([
      "/blobs/digest/",
      { method: "POST", json: { algorithm: "dandi:dandi-etag", value: etag } },
    ]);
    expect(progress).toEqual([1]);
    expect(uploadPartMock).not.toHaveBeenCalled();
  });

  /** Uploads the file to an archive that refuses with this status what it has received. */
  function uploadRefused(status: number): Promise<string> {
    const part = { part_number: 1, size: 10, upload_url: "https://s3.example/p1" };
    apiFetchMock.mockImplementation((_cfg, path) => {
      if (path === "/uploads/initialize/") return Promise.resolve({ upload_id: "u1", parts: [part] });
      if (path === "/uploads/u1/complete/") return Promise.resolve({ complete_url: "https://s3.example/complete" });
      if (path === "/uploads/u1/validate/") return Promise.reject(new ApiError("refused", status));
      if (path === "/blobs/digest/") return Promise.resolve({ blob_id: "existing-blob" });
      throw new Error(`unexpected apiFetch path: ${path}`);
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, text: () => Promise.resolve("") }));
    return uploadBlob(cfg, file, etag, parts, () => {});
  }

  it("uses the blob of an identical file that was uploaded at the same time and was faster", async () => {
    expect(await uploadRefused(409)).toBe("existing-blob");
    expect(archiveRequests().at(-1)).toEqual([
      "/blobs/digest/",
      { method: "POST", json: { algorithm: "dandi:dandi-etag", value: etag } },
    ]);
  });

  it("propagates any other refusal of what the archive has received", async () => {
    await expect(uploadRefused(400)).rejects.toThrow("refused");
  });

  it("counts nothing as sent when it is cancelled before the existing blob is found", async () => {
    const abort = new AbortController();
    apiFetchMock.mockImplementation((_cfg, path) => {
      if (path === "/uploads/initialize/") return Promise.reject(new ApiError("conflict", 409));
      abort.abort();
      return Promise.resolve({ blob_id: "existing-blob" });
    });
    const progress: number[] = [];

    const result = uploadBlob(cfg, file, etag, parts, (f) => progress.push(f), abort.signal);

    await expect(result).rejects.toThrow(InterruptedError);
    expect(progress).toEqual([]);
  });

  it("propagates a non-409 initialize failure untouched", async () => {
    apiFetchMock.mockRejectedValue(new ApiError("nope", 403));
    await expect(uploadBlob(cfg, file, etag, parts, () => {})).rejects.toThrow("nope");
    expect(uploadPartMock).not.toHaveBeenCalled();
  });

  it("aborts when the server plans a different number of parts than the client", async () => {
    apiFetchMock.mockResolvedValue({
      upload_id: "u1",
      parts: [
        { part_number: 1, size: 5, upload_url: "https://s3.example/p1" },
        { part_number: 2, size: 5, upload_url: "https://s3.example/p2" },
      ],
    });
    await expect(uploadBlob(cfg, file, etag, parts, () => {})).rejects.toThrow(
      /Server planned 2 parts but this client computed 1/,
    );
  });

  it("aborts when a server part's size disagrees with the client's plan", async () => {
    apiFetchMock.mockResolvedValue({
      upload_id: "u1",
      parts: [{ part_number: 1, size: 7, upload_url: "https://s3.example/p1" }],
    });
    await expect(uploadBlob(cfg, file, etag, parts, () => {})).rejects.toThrow(/Part 1 size mismatch/);
  });

  it("surfaces an S3 CompleteMultipartUpload rejection even under HTTP 200", async () => {
    apiFetchMock.mockImplementation((_cfg, path) => {
      if (path === "/uploads/initialize/") {
        return Promise.resolve({
          upload_id: "u1",
          parts: [{ part_number: 1, size: 10, upload_url: "https://s3.example/p1" }],
        });
      }
      if (path === "/uploads/u1/complete/") {
        return Promise.resolve({ complete_url: "https://s3.example/complete", body: "<xml/>" });
      }
      throw new Error(`unexpected apiFetch path: ${path}`);
    });
    uploadPartMock.mockResolvedValue("server-etag-1");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        text: () => Promise.resolve("<Error><Code>InvalidPart</Code></Error>"),
      }),
    );

    await expect(uploadBlob(cfg, file, etag, parts, () => {})).rejects.toThrow(
      /S3 rejected the CompleteMultipartUpload request/,
    );
  });
});

describe("findExistingAsset", () => {
  const asset = (path: string): Asset => ({ asset_id: `id-${path}`, path });

  it("returns the asset whose path matches exactly", async () => {
    apiFetchMock.mockResolvedValue({
      results: [asset("sourcedata/raw/other.mp4"), asset("sourcedata/raw/clip.mp4")],
      next: null,
    });

    const hit = await findExistingAsset(cfg, "sourcedata/raw/clip.mp4");
    expect(hit).toEqual(asset("sourcedata/raw/clip.mp4"));
    expect(archiveRequests().map(([url]) => url)).toEqual([
      "/dandisets/000123/versions/draft/assets/?path=sourcedata%2Fraw%2Fclip.mp4&metadata=false&page_size=100",
    ]);
  });

  it("follows same-host pagination until the path is found", async () => {
    apiFetchMock
      .mockResolvedValueOnce({
        results: [asset("a")],
        next: `${cfg.api}/dandisets/000123/versions/draft/assets/?page=2`,
      })
      .mockResolvedValueOnce({ results: [asset("b")], next: null });

    const hit = await findExistingAsset(cfg, "b");
    expect(hit).toEqual(asset("b"));
    expect(apiFetchMock).toHaveBeenCalledTimes(2);
    expect(apiFetchMock.mock.calls[1][1]).toBe("/dandisets/000123/versions/draft/assets/?page=2");
  });

  it("stops (returns null) when pagination points at a foreign host", async () => {
    apiFetchMock.mockResolvedValue({
      results: [asset("a")],
      next: "https://evil.example.org/assets/?page=2",
    });

    expect(await findExistingAsset(cfg, "b")).toBeNull();
    expect(apiFetchMock).toHaveBeenCalledTimes(1);
  });

  it("gives up after 20 pages, although the next one has the path", async () => {
    const next = `${cfg.api}/dandisets/000123/versions/draft/assets/?page=2`;
    for (let i = 0; i < 20; i++) apiFetchMock.mockResolvedValueOnce({ results: [asset("a")], next });
    apiFetchMock.mockResolvedValueOnce({ results: [asset("b")], next: null });

    expect(await findExistingAsset(cfg, "b")).toBeNull();
    expect(apiFetchMock).toHaveBeenCalledTimes(20);
  });

  it("returns null when no page contains the path", async () => {
    apiFetchMock.mockResolvedValue({ results: [], next: null });
    expect(await findExistingAsset(cfg, "missing")).toBeNull();
  });

  it("treats a page with no results array as an empty page", async () => {
    apiFetchMock.mockResolvedValue({ next: null });
    expect(await findExistingAsset(cfg, "missing")).toBeNull();
  });
});

describe("createOrReplaceAsset", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse("2026-12-29T10:00:00Z") });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("PUTs to the existing asset when replacing", async () => {
    apiFetchMock.mockResolvedValue({ asset_id: "a1", path: "p" });

    await createOrReplaceAsset(cfg, "p", "blob-1", "a1", "video/mp4");

    expect(apiFetchMock).toHaveBeenCalledWith(cfg, "/dandisets/000123/versions/draft/assets/a1/", {
      method: "PUT",
      json: {
        blob_id: "blob-1",
        metadata: { path: "p", dateModified: "2026-12-29T10:00:00.000Z", encodingFormat: "video/mp4" },
      },
    });
  });

  it("POSTs a new asset (without encodingFormat when unknown) when none exists", async () => {
    apiFetchMock.mockResolvedValue({ asset_id: "a2", path: "p" });

    await createOrReplaceAsset(cfg, "p", "blob-1", null);

    expect(apiFetchMock).toHaveBeenCalledWith(cfg, "/dandisets/000123/versions/draft/assets/", {
      method: "POST",
      json: { blob_id: "blob-1", metadata: { path: "p", dateModified: "2026-12-29T10:00:00.000Z" } },
    });
  });
});
