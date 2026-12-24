import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse } from "@brain-bbqs/test-utils/vitest";
import { isHiddenBrowseDir, listRemoteFiles, REMOTE_PREFIX } from "../../src/lib/remote-listing";
import type { ArchiveConfig } from "@brain-bbqs/ember-client";

const cfg = {
  api: "https://api.example.test/api",
  dandisetId: "000123",
  accessToken: "token",
} as ArchiveConfig;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("listRemoteFiles", () => {
  it("requests a prefix-filtered listing and maps paths to sizes", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        results: [
          { path: "sourcedata/raw/a/one.mp4", size: 10 },
          { path: "sourcedata/raw/two.txt", size: 5 },
        ],
        next: null,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const listing = await listRemoteFiles(cfg);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain(`/dandisets/000123/versions/draft/assets/?path=${encodeURIComponent(REMOTE_PREFIX)}`);
    expect(url).toContain("metadata=false");
    expect(listing.get("sourcedata/raw/a/one.mp4")).toBe(10);
    expect(listing.get("sourcedata/raw/two.txt")).toBe(5);
    expect(listing.size).toBe(2);
  });

  it("follows same-host pagination and merges every page", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          results: [{ path: "sourcedata/raw/one.mp4", size: 1 }],
          next: `${cfg.api}/dandisets/000123/versions/draft/assets/?page=2`,
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ results: [{ path: "sourcedata/raw/two.mp4", size: 2 }], next: null }));
    vi.stubGlobal("fetch", fetchMock);

    const listing = await listRemoteFiles(cfg);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(listing.size).toBe(2);
  });

  it("stops when the next page points at a foreign host", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        results: [{ path: "sourcedata/raw/one.mp4", size: 1 }],
        next: "https://evil.example.com/assets/?page=2",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const listing = await listRemoteFiles(cfg);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(listing.size).toBe(1);
  });

  it("skips malformed entries and tolerates an empty page", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        results: [{ path: "sourcedata/raw/ok.mp4", size: 3 }, { path: 12 }, { size: 4 }, {}],
        next: null,
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const listing = await listRemoteFiles(cfg);

    expect(Array.from(listing.keys())).toEqual(["sourcedata/raw/ok.mp4"]);
  });

  it("leaves out this app's own transfer reports, but no other file that resembles one", async () => {
    const kept = [
      "sourcedata/raw/transfer/transfer-2026.json",
      "sourcedata/raw/base/.transfer/notes.json",
      "sourcedata/raw/clip-extractor/one.mp4",
    ];
    const paths = ["sourcedata/raw/.transfer/transfer-2026.json", ...kept];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ results: paths.map((path) => ({ path, size: 1 })), next: null })),
    );

    const listing = await listRemoteFiles(cfg);

    expect(Array.from(listing.keys())).toEqual(kept);
  });

  it("propagates API failures instead of returning an empty listing", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("boom", { status: 500 })));
    await expect(listRemoteFiles(cfg)).rejects.toThrow(/500/);
  });

  it("throws an AbortError without fetching when the signal is already aborted", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();
    controller.abort();

    const err = await listRemoteFiles(cfg, controller.signal).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(DOMException);
    expect((err as DOMException).name).toBe("AbortError");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("tolerates a page with no results array at all", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ next: null })));
    const listing = await listRemoteFiles(cfg);
    expect(listing.size).toBe(0);
  });
});

describe("isHiddenBrowseDir", () => {
  it("hides the transfer-report and clip-extractor folders at any depth", () => {
    expect(isHiddenBrowseDir(".transfer")).toBe(true);
    expect(isHiddenBrowseDir(".transfer/2026")).toBe(true);
    expect(isHiddenBrowseDir("clip-extractor")).toBe(true);
    expect(isHiddenBrowseDir("clip-extractor/sub-01")).toBe(true);
    expect(isHiddenBrowseDir("sub-01/clip-extractor/out")).toBe(true);
  });

  it("keeps ordinary dataset folders, including lookalike names", () => {
    expect(isHiddenBrowseDir("")).toBe(false);
    expect(isHiddenBrowseDir("sub-01/videos")).toBe(false);
    expect(isHiddenBrowseDir("transfer")).toBe(false);
    expect(isHiddenBrowseDir("clip-extractor-notes")).toBe(false);
    expect(isHiddenBrowseDir("my-clip-extractor")).toBe(false);
  });
});
