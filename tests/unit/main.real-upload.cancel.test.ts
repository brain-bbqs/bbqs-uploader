// @vitest-environment jsdom
// Boots src/main.ts signed in and cancels batches whose files go through the real uploadFile, over
// an upload pipeline that keeps each file on its way until the test, or a Cancel, stops it. Scans
// finish at once and two files upload at a time, so any further file of a batch waits its turn.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { InterruptedError } from "@brain-bbqs/utils";
import { bootMain, el, fakeFolderFile, pickFolder, selectOnly, useFakeClock } from "./helpers/mainHarness";
import {
  fetchArchiveUser,
  fetchDraftMetadata,
  listIncomingDandisets,
  type OAuthTokenSet,
} from "@brain-bbqs/ember-client";
import { createHashPool } from "../../src/lib/etag-worker";
import { ensureFreshToken, handleRedirectCallback } from "../../src/lib/oauth";
import { listRemoteFiles } from "../../src/lib/remote-listing";
import { STORAGE_KEY } from "../../src/lib/settings";
import { uploadTransferReport } from "../../src/lib/transfer-report";
import { createOrReplaceAsset, findExistingAsset, uploadBlob } from "../../src/lib/upload-pipeline";

vi.mock("../../src/lib/oauth");
vi.mock("../../src/lib/etag-worker");
vi.mock("../../src/lib/upload-pipeline");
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
vi.mock("../../src/lib/transfer-report", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/transfer-report")>()),
  uploadTransferReport: vi.fn(),
}));

const TOKENS: OAuthTokenSet = {
  accessToken: "access",
  refreshToken: "refresh",
  expiresAt: Number.MAX_SAFE_INTEGER,
};

/** How to move along each file that was ever sent, by name. */
const sent = new Map<string, { progress: (fraction: number) => void; finish: () => void; stop: () => void }>();
const reports = () => vi.mocked(uploadTransferReport).mock.calls.map(([, report]) => report);

/** Lets everything settle that needs no more time, and the summary catch up. */
const settle = () => vi.advanceTimersByTimeAsync(500);

async function stage(...names: string[]): Promise<void> {
  pickFolder(names.map((name) => fakeFolderFile(name, `base/${name}`, 100)));
  await settle();
}

/** Uploads just these files of the staged folder. */
async function upload(...names: string[]): Promise<void> {
  selectOnly(...names);
  el("upload-all-btn").click();
  await settle();
}

async function cancel(): Promise<void> {
  el("cancel-all-btn").click();
  await settle();
}

/** What each of these files' rows says, null when it has no badge. */
function badges(...names: string[]): (string | null)[] {
  return names.map((name) => {
    const badge = document.querySelector<HTMLSpanElement>(`[title$="/${name}"] [data-role="badge"]`)!;
    return badge.hidden ? null : badge.textContent;
  });
}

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
    hash: async (_file, _parts, onProgress, _signal, _cacheKey, onStart) => {
      onStart!();
      await Promise.resolve();
      onProgress(1, true);
      return "etag";
    },
  });
  vi.mocked(findExistingAsset).mockResolvedValue(null);
  vi.mocked(createOrReplaceAsset).mockResolvedValue({ asset_id: "asset", path: "path" });
  vi.mocked(uploadBlob).mockImplementation(
    (_cfg, file, _etag, _parts, progress, signal) =>
      new Promise((resolve, reject) => {
        const stop = () => reject(new InterruptedError());
        sent.set(file.name, { progress, stop, finish: () => resolve({ blobId: "blob", reused: false }) });
        // A lingering one is in the middle of a request that has to be answered first.
        if (!file.name.startsWith("lingering")) signal!.addEventListener("abort", stop);
      }),
  );

  await bootMain();
  await vi.waitFor(() => {
    expect(el("dandiset-single").hidden).toBe(false);
  });
  useFakeClock();
});

afterAll(() => {
  vi.useRealTimers();
});

describe("Cancel during a real upload", () => {
  it("is on offer until the last of two overlapping uploads ends, but not while its report is sent", async () => {
    await stage("first.bin", "second.bin");
    await upload("first.bin");
    await upload("second.bin");
    sent.get("first.bin")!.finish();
    await settle();
    expect(reports()).toHaveLength(1);
    expect(badges("first.bin", "second.bin")).toEqual(["Done", "Uploading"]);
    expect(el("cancel-all-btn").hidden).toBe(false);

    vi.mocked(uploadTransferReport).mockReturnValueOnce(new Promise(() => {}));
    sent.get("second.bin")!.finish();
    await settle();
    expect(reports()).toHaveLength(2);
    expect(el("cancel-all-btn").hidden).toBe(true);
    el("reset-all-btn").click();
  });

  it("sends none of the files that wait their turn, and reports them as cancelled", async () => {
    await stage("a1.bin", "a2.bin", "a3.bin", "a4.bin");
    await upload("a1.bin", "a2.bin", "a3.bin", "a4.bin");
    sent.get("a1.bin")!.progress(0.5);
    await cancel();
    expect(badges("a1.bin", "a2.bin", "a3.bin", "a4.bin")).toEqual(Array(4).fill("Cancelled"));
    expect(el("progress-footer-left").textContent).toBe("4 cancelled");
    expect(sent.has("a3.bin")).toBe(false);
    expect(sent.has("a4.bin")).toBe(false);
    expect(el("cancel-all-btn").hidden).toBe(true);

    expect(reports()).toHaveLength(3);
    expect(reports()[2].files).toMatchObject([
      { status: "cancelled", upload: { MBps: 0 } },
      { status: "cancelled", upload: null },
      { status: "cancelled", checksum: { MBps: 0 }, upload: null },
      { status: "cancelled", checksum: { MBps: 0 }, upload: null },
    ]);
  });

  it("leaves an upload alone that starts after it, even while the cancelled one is still stopping", async () => {
    await stage("lingering1.bin", "lingering2.bin", "b3.bin", "c1.bin", "c2.bin", "c3.bin");
    await upload("lingering1.bin", "lingering2.bin", "b3.bin");
    await cancel();
    expect(badges("lingering1.bin", "lingering2.bin", "b3.bin")).toEqual(["Uploading", "Uploading", "Cancelled"]);

    await upload("c1.bin", "c2.bin", "c3.bin");
    sent.get("lingering1.bin")!.stop();
    sent.get("lingering2.bin")!.stop();
    await settle();
    expect(reports()).toHaveLength(4);
    expect(badges("c1.bin", "c2.bin", "c3.bin")).toEqual(["Uploading", "Uploading", "Scanned"]);
    expect(el("cancel-all-btn").hidden).toBe(false);

    for (const name of ["c1.bin", "c2.bin", "c3.bin"]) {
      sent.get(name)!.finish();
      await settle();
    }
    expect(badges("c1.bin", "c2.bin", "c3.bin")).toEqual(["Done", "Done", "Done"]);
    expect(el("progress-footer-left").textContent).toBe("3 done, 3 cancelled");
    expect(sent.has("b3.bin")).toBe(false);
    expect(reports()).toHaveLength(5);
    expect(el("cancel-all-btn").hidden).toBe(true);
  });

  it("stops every upload that is running", async () => {
    await stage("d1.bin", "d2.bin", "d3.bin", "e1.bin", "e2.bin", "e3.bin");
    await upload("d1.bin", "d2.bin", "d3.bin");
    await upload("e1.bin", "e2.bin", "e3.bin");
    await cancel();
    expect(badges("d1.bin", "d2.bin", "d3.bin", "e1.bin", "e2.bin", "e3.bin")).toEqual(Array(6).fill("Cancelled"));
    expect(sent.has("d3.bin")).toBe(false);
    expect(sent.has("e3.bin")).toBe(false);
    expect(reports()).toHaveLength(7);
    expect(el("cancel-all-btn").hidden).toBe(true);
  });

  it("does not count a file that a Reset already dropped while it waited its turn", async () => {
    await stage("f1.bin", "f2.bin", "f3.bin");
    await upload("f1.bin", "f2.bin", "f3.bin");
    el("reset-all-btn").click();
    await stage("g1.bin", "g2.bin", "g3.bin");
    await upload("g1.bin", "g2.bin", "g3.bin");
    await cancel();
    expect(el("progress-footer-left").textContent).toBe("3 cancelled");
    expect(sent.has("f3.bin")).toBe(false);
    expect(sent.has("g3.bin")).toBe(false);
    expect(reports()).toHaveLength(9);
  });
});
