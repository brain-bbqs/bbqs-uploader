import { closeSync, mkdtempSync, openSync, statSync, utimesSync, writeFileSync, writeSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, expect, type Route } from "@playwright/test";
import { mockUploadApi, S3, S3_PART_HEADERS } from "./helpers/api-mock";
import { dropFile } from "./helpers/drop";
import { API, seedSignedIn } from "./helpers/auth";

const DB_NAME = "bbqs-uploader.checksum-cache";
const STORE = "files";

/** Two parts. Written to disk, as Playwright rejects in-memory setFiles buffers this large, and to be dropped
 *  twice from the same path, so that its name, size and date (the cache's file identity) stay the same. */
const PART_SIZES = [64 * 1024 * 1024, 10];
const BIG_SIZE = PART_SIZES[0] + PART_SIZES[1];
function writeBigFile(): string {
  const bigPath = join(mkdtempSync(join(tmpdir(), "bbqs-cache-")), "big.bin");
  writeFileSync(bigPath, Buffer.alloc(BIG_SIZE, 7));
  return bigPath;
}

/** Runs in the page: how many parts the cache record for the single stored file marks present. */
function storedPresentParts([dbName, store]: [string, string]): Promise<number> {
  return new Promise((resolve) => {
    const openRequest = indexedDB.open(dbName);
    openRequest.onerror = () => resolve(-1);
    openRequest.onsuccess = () => {
      const db = openRequest.result;
      const getAll = db.transaction(store).objectStore(store).getAll();
      getAll.onerror = () => resolve(-1);
      getAll.onsuccess = () => {
        db.close();
        const records = getAll.result as { present: Uint8Array; partCount: number }[];
        if (records.length !== 1) {
          resolve(-1);
          return;
        }
        let count = 0;
        for (let i = 0; i < records[0].partCount; i++) {
          if (records[0].present[i >> 3] & (1 << (i & 7))) count++;
        }
        resolve(count);
      };
    };
  });
}

test("re-dropping an unchanged file after a reload hashes only one verification part", async ({ page }) => {
  const workerUrls: string[] = [];
  page.on("worker", (w) => workerUrls.push(w.url()));

  const bigPath = writeBigFile();

  await seedSignedIn(page);
  // Hashing starts at "Upload", which then proceeds into the (irrelevant here) network pipeline;
  // failing the first upload call keeps this test's traffic fully mocked while the scan — the
  // part under test — completes normally.
  await page.route("**/uploads/initialize/", (route) => route.fulfill({ status: 500, body: "stubbed" }));
  await page.goto("/");
  await dropFile(page, bigPath);
  await page.locator("#upload-all-btn").click();

  // First batch: a full scan, fanning the two parts out across two pool workers.
  await expect(page.locator("#progress-hash-files")).toHaveText("1 of 1", { timeout: 60_000 });
  await expect.poll(() => workerUrls.length).toBe(2);

  // Both part digests must be persisted (write-through settles just after the scan finishes)
  // before the reload wipes the page.
  await expect
    .poll(() => page.evaluate(storedPresentParts, [DB_NAME, STORE] as [string, string]), { timeout: 10_000 })
    .toBe(2);

  await page.reload();
  workerUrls.length = 0;
  await dropFile(page, bigPath);
  await page.locator("#upload-all-btn").click();

  // Second batch: every part comes from the cache, so the pool only re-hashes the single
  // verification part — observable as exactly one worker (of a pool that fans a full scan of
  // this file out to two) ever spawning in the fresh page.
  await expect(page.locator("#progress-hash-files")).toHaveText("1 of 1", { timeout: 60_000 });
  await expect.poll(() => workerUrls.length).toBe(1);
});

test("a file edited without a new size or date is uploaded as it is now, though EMBER has the old one", async ({
  page,
}) => {
  const bigPath = writeBigFile();
  const etags: string[] = [];
  const blobs: string[] = [];
  await page.addInitScript(() => (Math.random = () => 0)); // verifies the first part, which stays the same
  await seedSignedIn(page);
  await mockUploadApi(page);
  await page.route(`${API}/uploads/initialize/`, (route: Route) => {
    const { contentSize, digest } = route.request().postDataJSON() as {
      contentSize: number;
      digest: { value: string };
    };
    if (contentSize !== BIG_SIZE) return route.fulfill({ status: 500, body: "the transfer report" });
    etags.push(digest.value);
    if (etags.length === 1) return route.fulfill({ status: 500, body: "keeps the scan for the next time" });
    if (digest.value === etags[0]) return route.fulfill({ status: 409, body: "" });
    const parts = PART_SIZES.map((size, i) => ({ part_number: i + 1, size, upload_url: `${S3}/part-${i + 1}` }));
    return route.fulfill({ json: { upload_id: "upload-1", parts } });
  });
  await page.route(`${API}/blobs/digest/`, (route: Route) => route.fulfill({ json: { blob_id: "the old one" } }));
  await page.route(`${S3}/part-2`, (route: Route) => route.fulfill({ headers: S3_PART_HEADERS, body: "" }));
  await page.route(`${API}/uploads/upload-1/validate/`, (route: Route) =>
    route.fulfill({ json: { blob_id: `blob of ${etags.at(-1)}` } }),
  );
  await page.route(`${API}/dandisets/000123/versions/draft/assets/`, (route: Route) => {
    blobs.push((route.request().postDataJSON() as { blob_id: string }).blob_id);
    return route.fulfill({ json: { asset_id: "asset-1" } });
  });
  const upload = async () => {
    await page.goto("/");
    await dropFile(page, bigPath);
    await page.locator("#upload-all-btn").click();
  };

  await upload();
  await expect(page.locator("#progress-footer-left")).toHaveText("1 error", { timeout: 60_000 });
  await expect.poll(() => page.evaluate(storedPresentParts, [DB_NAME, STORE] as [string, string])).toBe(2);

  const { atime, mtime } = statSync(bigPath);
  const fd = openSync(bigPath, "r+");
  writeSync(fd, "edited", PART_SIZES[0] + 2);
  closeSync(fd);
  utimesSync(bigPath, atime, mtime);

  await upload();
  await expect(page.locator("#progress-footer-left")).toHaveText("1 done", { timeout: 60_000 });
  const [scanned, reused, current, ...rest] = etags;
  expect(reused).toBe(scanned);
  expect(current).not.toBe(scanned);
  expect(rest).toEqual([]);
  expect(blobs).toEqual([`blob of ${current}`]);
});
