// @vitest-environment jsdom
// Boots src/main.ts signed in and uploads files that an earlier visit scanned and that were edited since,
// some of them, without a new size or date. The hash pool, what it saves and the upload pipeline are real.
// The hash workers and the archive are fakes: the digest of a part is its text, and the archive refuses an
// etag that is not that of what the file holds by now.
import "fake-indexeddb/auto";
import { beforeAll, beforeEach, expect, it, vi } from "vitest";
import { bootMain, el, fakeFolderFile, pickFolder } from "./helpers/mainHarness";
import {
  ApiError,
  apiFetch,
  combineDigests,
  fetchArchiveUser,
  fetchDraftMetadata,
  listIncomingDandisets,
  type OAuthTokenSet,
} from "@brain-bbqs/ember-client";
import { checksumCacheKey, DIGEST_BYTES, openChecksumCache } from "../../src/lib/checksum-cache";
import { planParts } from "../../src/lib/etag";
import type { HashWorkerRequest, HashWorkerResponse } from "../../src/lib/hash-pool";
import { ensureFreshToken, handleRedirectCallback } from "../../src/lib/oauth";
import { listRemoteFiles } from "../../src/lib/remote-listing";
import { uploadPartWithRetry } from "../../src/lib/s3-upload";
import { STORAGE_KEY } from "../../src/lib/settings";
import { uploadTransferReport } from "../../src/lib/transfer-report";

vi.mock("../../src/lib/oauth");
vi.mock("../../src/lib/s3-upload");
vi.mock("@brain-bbqs/ember-client", { spy: true });
vi.mock("../../src/lib/remote-listing", { spy: true });
vi.mock("../../src/lib/transfer-report", { spy: true });

const TOKENS: OAuthTokenSet = { accessToken: "a", refreshToken: "r", expiresAt: Number.MAX_SAFE_INTEGER };
const SIZE = 100 * 2 ** 20; // two parts, of 64 and of 36 MB
const parts = planParts(SIZE);
type Content = [string, string];

const digestOf = (text: string) => new TextEncoder().encode(text.padEnd(DIGEST_BYTES, "."));
const etagOf = (content: Content) =>
  combineDigests(Uint8Array.from(content.flatMap((text) => Array.from(digestOf(text)))), parts.length);

/** What each file holds now, by its name. */
const onDrive = new Map<string, Content>();
/** The etags of what the archive has. */
const onEmber = new Set<string>();
/** The etag of what each file is linked to. */
let registered: Record<string, string> = {};
/** The parts that were read since the last click on "Upload". */
let read: { name: string; part: number }[] = [];
/** The parts that the workers are reading, when they wait for the test to `finish` them. */
let held: { name: string; finish: () => void }[] | null = null;

class FakeWorker {
  private listener!: (e: { data: HashWorkerResponse }) => void;
  addEventListener(_type: string, listener: (e: { data: HashWorkerResponse }) => void): void {
    this.listener = listener;
  }
  postMessage(msg: HashWorkerRequest): void {
    const { requestId } = msg;
    if (msg.type === "cancel") return this.listener({ data: { type: "cancelled", requestId } });
    const { file, part } = msg;
    const finish = () => {
      read.push({ name: file.name, part: part.number });
      const digest = digestOf(onDrive.get(file.name)![part.number - 1]);
      this.listener({ data: { type: "done", requestId, digest } });
    };
    if (held) held.push({ name: file.name, finish });
    else setTimeout(finish, 0);
  }
}

const uploads: string[] = [];
function answer(path: string, json: Record<string, never>): unknown {
  if (path.includes("/assets/?")) return { results: [], next: null };
  if (path === "/uploads/initialize/") {
    const { value } = json.digest as { value: string };
    if (onEmber.has(value)) throw new ApiError("Blob already exists.", 409);
    const upload_id = String(uploads.push(value) - 1);
    return { upload_id, parts: parts.map(({ number, size }) => ({ part_number: number, size, upload_url: "s3" })) };
  }
  if (path === "/blobs/digest/") return { blob_id: json.value };
  if (path.endsWith("/complete/")) return { complete_url: "s3", body: "" };
  if (path.endsWith("/validate/")) {
    const etag = uploads[Number(path.split("/")[2])];
    if (!Array.from(onDrive.values(), etagOf).includes(etag)) throw new ApiError("ETag does not match.", 400);
    onEmber.add(etag);
    return { blob_id: etag };
  }
  const { path: assetPath } = json.metadata as { path: string };
  registered[assetPath.split("/").at(-1)!] = json.blob_id;
  return { asset_id: "asset" };
}

/** A file that holds `now`, and held `scanned` when an earlier visit scanned it, if one did. */
async function driveFile(name: string, now: Content, scanned?: Content): Promise<File> {
  const file = fakeFolderFile(name, `base/${name}`, SIZE);
  onDrive.set(name, now);
  if (!scanned) return file;
  const cache = openChecksumCache();
  const key = checksumCacheKey({ relativeDir: "base", name, size: SIZE, lastModified: file.lastModified });
  for (const part of parts) cache.putPart(key, parts, part.number, digestOf(scanned[part.number - 1]));
  await cache.flush(key);
  return file;
}

async function upload(...files: File[]): Promise<void> {
  el("reset-all-btn").click();
  read = [];
  pickFolder(files);
  await vi.waitFor(() => expect(el("remote-banner-title").textContent).toBe("Nothing uploaded yet"));
  await vi.waitFor(() => expect(el("upload-all-btn").textContent).toContain(`Upload ${files.length} file`));
  el("upload-all-btn").click();
}

/** Finishes the parts that are being read, once there are as many. */
async function finishReading(count: number): Promise<void> {
  await vi.waitFor(() => expect(held).toHaveLength(count));
  for (const { finish } of held!.splice(0)) finish();
}

const outcome = () =>
  vi.waitFor(() => expect(el("cancel-all-btn").hidden).toBe(true)).then(() => el("progress-footer-left").textContent);
const partsRead = (name: string) =>
  read
    .filter((r) => r.name === name)
    .map(({ part }) => part)
    .sort();
const inRows = (role: string) => Array.from(document.querySelectorAll<HTMLElement>(`#file-list [data-role="${role}"]`));
const badges = () => inRows("badge").map((badge) => badge.textContent);

beforeAll(async () => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ dandisetId: "000123", oauth: TOKENS }));
  vi.stubGlobal("Worker", FakeWorker);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, text: () => Promise.resolve("") }));
  Object.defineProperty(navigator, "hardwareConcurrency", { value: 2, configurable: true });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(Math, "random").mockReturnValue(0); // the sample of a scanned file is its first part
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
  vi.mocked(uploadPartWithRetry).mockResolvedValue("part-etag");
  vi.mocked(apiFetch).mockImplementation((async (_cfg: unknown, path: string, options?: { json?: never }) =>
    answer(path, options?.json ?? {})) as typeof apiFetch);
  await bootMain();
  await vi.waitFor(() => expect(el("dandiset-single").hidden).toBe(false));
});

beforeEach(() => {
  onDrive.clear();
  onEmber.clear();
  registered = {};
  held = null;
});

it("links a file to what EMBER has only after reading all of it", async () => {
  onEmber
    .add(etagOf(["same", "file"]))
    .add(etagOf(["edited", "before"]))
    .add(etagOf(["new", "here"]));
  const files = [
    await driveFile("same.bin", ["same", "file"], ["same", "file"]),
    await driveFile("edited.bin", ["edited", "after"], ["edited", "before"]),
    await driveFile("new-here.bin", ["new", "here"]),
    await driveFile("not-there.bin", ["not", "there"], ["not", "there"]),
  ];
  await upload(...files);
  expect(await outcome()).toBe("4 done");
  expect(registered).toEqual({
    "same.bin": etagOf(["same", "file"]),
    "edited.bin": etagOf(["edited", "after"]),
    "new-here.bin": etagOf(["new", "here"]),
    "not-there.bin": etagOf(["not", "there"]),
  });
  // Nothing is read again that this upload has read in full, or that is sent anyway.
  expect(partsRead("new-here.bin")).toEqual([1, 2]);
  expect(partsRead("not-there.bin")).toEqual([1]);

  // EMBER has all of them now, so none of the saved scans is used any more.
  await upload(...files);
  expect(await outcome()).toBe("4 done");
  for (const { name } of files) expect(partsRead(name), name).toEqual([1, 2]);
});

it("goes on from the saved scan after a failed upload", async () => {
  const file = await driveFile("sent-twice.bin", ["sent", "twice"]);
  vi.mocked(uploadPartWithRetry).mockRejectedValueOnce(new Error("offline"));
  await upload(file);
  expect(await outcome()).toBe("1 error");
  await upload(file);
  expect(await outcome()).toBe("1 done");
  expect(partsRead(file.name)).toEqual([1]);
});

it("does not go on from the saved scan when EMBER has received something else", async () => {
  const file = await driveFile("not-sent.bin", ["not sent", "after"], ["not sent", "before"]);
  await upload(file);
  expect(await outcome()).toBe("1 error");
  await upload(file);
  expect(await outcome()).toBe("1 done");
  expect(registered[file.name]).toBe(etagOf(["not sent", "after"]));
});

it("reads files again one after the other, while the rest is still being scanned", async () => {
  held = [];
  const known: Content = ["known", "file"];
  onEmber.add(etagOf(known));
  await upload(
    await driveFile("a.bin", known, known),
    await driveFile("b.bin", known, known),
    await driveFile("c.bin", ["new", "file"]),
  );
  await finishReading(2); // the samples of the known ones
  await vi.waitFor(() => expect(held!.map(({ name }) => name)).toEqual(["c.bin", "c.bin", "a.bin", "a.bin"]));
  expect(badges()).toEqual(["Scanning", "Waiting", "Scanning"]);
  held.pop()!.finish();
  expect(inRows("progress")[0].style.width).toBe("36%");
  await finishReading(4); // among them the first part of b.bin
  await finishReading(1);
  expect(await outcome()).toBe("3 done");
});

it("sends a file that turns out to have changed when it is read again", async () => {
  held = [];
  onEmber.add(etagOf(["large", "before"]));
  await upload(await driveFile("large.bin", ["large", "after"], ["large", "before"]));
  await finishReading(1);
  let whenSent: unknown;
  vi.mocked(uploadPartWithRetry).mockImplementationOnce((_url, _part, _onProgress, signal) => {
    whenSent = [badges(), signal];
    return Promise.resolve("part-etag");
  });
  await finishReading(2);
  expect(await outcome()).toBe("1 done");
  expect(whenSent).toEqual([["Uploading"], expect.any(AbortSignal)]);
});

it("ends the second reading on Cancel", async () => {
  held = [];
  onEmber.add(etagOf(["large", "file"]));
  await upload(await driveFile("large.bin", ["large", "file"], ["large", "file"]));
  await finishReading(1);
  await vi.waitFor(() => expect(held).toHaveLength(2));
  el("cancel-all-btn").click();
  expect(await outcome()).toBe("1 cancelled");
  expect(badges()).toEqual(["Cancelled"]);
  expect(registered).toEqual({});
});
