import { test, expect, type Page, type Route } from "@playwright/test";
import { API, seedSignedIn } from "./helpers/auth";
import { mockExistingAsset, mockUploadApi, S3, S3_PART_HEADERS } from "./helpers/api-mock";
import { dropFile } from "./helpers/drop";
import { FIRST_REPORT_MS } from "../../src/lib/batch-reporter";
import type { TransferReport } from "../../src/lib/transfer-report";

const CLIP = "sourcedata/raw/dataset/clip.mp4";
const METADATA = { path: CLIP, encodingFormat: "video/mp4", dateModified: expect.any(String) };

/** Returns the list that fills with the assets created for clip.mp4. The batch's transfer report, which
 *  goes to the same address, is left out. */
function collectCreatedAssets(page: Page): unknown[] {
  const created: unknown[] = [];
  page.on("request", (request) => {
    if (request.method() !== "POST" || request.url() !== `${API}/dandisets/000123/versions/draft/assets/`) return;
    const asset = request.postDataJSON();
    if (asset.metadata.path === CLIP) created.push(asset);
  });
  return created;
}

test("full upload pipeline against a mocked DANDI API", async ({ page }) => {
  const createdAssets = collectCreatedAssets(page);
  await mockUploadApi(page);

  await seedSignedIn(page);
  await page.goto("/");
  await expect(page.locator("#dandiset-single")).toBeVisible();
  await expect(page.locator("#oauth-signed-in")).toBeVisible();
  // Only one "Incoming: " dataset was seeded, so it's shown as plain text, not a dropdown.
  await expect(page.locator("#dandiset-id")).toBeHidden();
  await expect(page.locator("#oauth-avatar")).toHaveText("TU");
  await expect(page.locator("#oauth-username")).toHaveText("test-user");

  await dropFile(page, { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(32) });

  const row = page.locator("#file-list .file-item").first();
  await expect(row.locator('[data-role="badge"]')).toBeHidden();
  await expect(row).toHaveAttribute("title", CLIP);
  await expect(page.locator("#upload-all-btn")).toHaveText("Upload 1 file (32 B)");
  await page.locator("#upload-all-btn").click();

  await expect(row.locator('[data-role="badge"]')).toHaveText("Done", { timeout: 15000 });
  // No per-file view/download links — just one dataset-level link, shown once configured.
  await expect(row.locator('[data-role="status"]')).toHaveText("");
  await expect(page.locator("#view-dataset-link")).toBeVisible();
  await expect(page.locator("#view-dataset-link")).toHaveAttribute(
    "href",
    "https://dandi.emberarchive.org/dandiset/000123/draft/files?location=sourcedata%2Fraw",
  );
  expect(createdAssets).toEqual([{ blob_id: "blob-1", metadata: METADATA }]);
});

test("replaces the existing asset (PUT) when one exists at the path and the content changed", async ({ page }) => {
  const createdAssets = collectCreatedAssets(page);
  await mockUploadApi(page);
  // An asset already sits at the path, so registration must go through PUT, not POST.
  const replacedAssets = await mockExistingAsset(page, CLIP);
  await page.route(`${API}/uploads/upload-1/validate/`, (route: Route) =>
    route.fulfill({ json: { blob_id: "blob-2" } }),
  );

  await seedSignedIn(page);
  await page.goto("/");
  await expect(page.locator("#dandiset-single")).toBeVisible();

  await dropFile(page, { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(32) });

  const row = page.locator("#file-list .file-item").first();
  await page.locator("#upload-all-btn").click();

  await expect(row.locator('[data-role="badge"]')).toHaveText("Replaced", { timeout: 15000 });
  await expect(row.locator('[data-role="status"]')).toContainText("content updated");
  expect(replacedAssets).toEqual([{ blob_id: "blob-2", metadata: METADATA }]);
  expect(createdAssets).toEqual([]);
});

test("replaces via the server digest fast-path (409) without re-transferring bytes", async ({ page }) => {
  let bytesUploaded = false;
  const createdAssets = collectCreatedAssets(page);
  await mockUploadApi(page);
  const replacedAssets = await mockExistingAsset(page, CLIP);
  // 409 = the server already holds a blob with this digest; no S3 traffic should follow.
  await page.route(`${API}/uploads/initialize/`, (route: Route) => route.fulfill({ status: 409, body: "blob exists" }));
  await page.route(`${API}/blobs/digest/`, (route: Route) => route.fulfill({ json: { blob_id: "blob-1" } }));
  await page.route(`${S3}/**`, (route: Route) => {
    bytesUploaded = true;
    return route.fulfill({ status: 500, body: "" });
  });

  await seedSignedIn(page);
  await page.goto("/");
  await expect(page.locator("#dandiset-single")).toBeVisible();

  await dropFile(page, { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(32) });

  const row = page.locator("#file-list .file-item").first();
  await page.locator("#upload-all-btn").click();

  await expect(row.locator('[data-role="badge"]')).toHaveText("Replaced", { timeout: 15000 });
  await expect(row.locator('[data-role="status"]')).toContainText("matched existing content");
  expect(replacedAssets).toEqual([{ blob_id: "blob-1", metadata: METADATA }]);
  expect(createdAssets).toEqual([]);
  expect(bytesUploaded).toBe(false);
});

test("adds two identical files that are uploaded at the same time", async ({ page }) => {
  await mockUploadApi(page);
  // The archive knows the content of neither one when they start, and takes it only once.
  let validations = 0;
  await page.route(`${API}/uploads/upload-1/validate/`, (route: Route) =>
    route.fulfill(++validations === 1 ? { json: { blob_id: "blob-1" } } : { status: 409, body: "identical blob" }),
  );
  await page.route(`${API}/blobs/digest/`, (route: Route) => route.fulfill({ json: { blob_id: "blob-1" } }));
  const blobs = new Map<string, string>();
  page.on("request", (request) => {
    if (request.method() !== "POST" || request.url() !== `${API}/dandisets/000123/versions/draft/assets/`) return;
    const { blob_id, metadata } = request.postDataJSON() as { blob_id: string; metadata: { path: string } };
    blobs.set(metadata.path, blob_id);
  });

  await seedSignedIn(page);
  await page.goto("/");
  await expect(page.locator("#dandiset-single")).toBeVisible();
  await dropFile(page, [
    { name: "a.xml", buffer: Buffer.alloc(32) },
    { name: "b.xml", buffer: Buffer.alloc(32) },
  ]);
  await page.locator("#upload-all-btn").click();

  await expect(page.locator("#progress-footer-left")).toHaveText("2 done");
  expect(blobs.get("sourcedata/raw/dataset/a.xml")).toBe("blob-1");
  expect(blobs.get("sourcedata/raw/dataset/b.xml")).toBe("blob-1");
});

test("offers a file that was edited after its upload, although its size is the same, until it is replaced", async ({
  page,
}) => {
  await mockUploadApi(page);
  await seedSignedIn(page);
  const onEmber = { asset_id: "existing-1", path: CLIP, size: 32, created: "2025-03-02T10:00:00.123456Z" };
  await page.route(`${API}/dandisets/000123/versions/draft/assets/?path=*`, (route: Route) =>
    route.fulfill({ json: { results: [onEmber], next: null } }),
  );
  await page.route(`${API}/dandisets/000123/versions/draft/assets/existing-1/`, (route: Route) => {
    onEmber.created = new Date().toISOString();
    return route.fulfill({ json: onEmber });
  });
  await page.goto("/");
  await expect(page.locator("#dandiset-single")).toBeVisible();

  const folder = await dropFile(page, { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(32) });
  const badge = page.locator('#file-list .file-item [data-role="badge"]');
  await expect(badge).toHaveText("Newer date");
  await page.locator("#upload-all-btn").click();
  await expect(badge).toHaveText("Replaced");

  await page.locator("#reset-all-btn").click();
  await page.locator("#folder-input").setInputFiles(folder);
  await expect(badge).toHaveText("Uploaded");
  await expect(page.locator("#upload-all-btn")).toBeHidden();
});

/** Each file's status in a report, by name: the order follows the picked folder's own listing. */
function statuses(report: TransferReport): Record<string, string> {
  return Object.fromEntries(report.files.map((f) => [f.path.replace("sourcedata/raw/dataset/", ""), f.status]));
}

test("a batch with a failed file and one still uploading posts a report before it ends, and replaces it at the end", async ({
  page,
}) => {
  /** Every registration of the report asset: how, where, and the report itself. */
  const registered: { method: string; path: string; report: TransferReport }[] = [];
  let reportBody = "";
  let slowFileReached = () => {};
  const slowFileUploading = new Promise<void>((resolve) => (slowFileReached = resolve));
  let releaseSlowFile = () => {};
  const slowFileReleased = new Promise<void>((resolve) => (releaseSlowFile = resolve));

  await page.clock.install();
  await mockUploadApi(page);
  // bad.mp4 (16 B) is refused outright, slow.mp4 (32 B) waits at the storage end, and anything else
  // is the report.
  await page.route(`${API}/uploads/initialize/`, (route: Route) => {
    const { contentSize } = route.request().postDataJSON() as { contentSize: number };
    if (contentSize === 16) return route.fulfill({ status: 500, body: "no" });
    const target = contentSize === 32 ? "slow-file" : "report";
    const part = { part_number: 1, size: contentSize, upload_url: `${S3}/${target}` };
    return route.fulfill({ json: { upload_id: "upload-1", parts: [part] } });
  });
  await page.route(`${S3}/slow-file`, async (route: Route) => {
    slowFileReached();
    await slowFileReleased;
    await route.fulfill({ status: 200, headers: S3_PART_HEADERS, body: "" });
  });
  await page.route(`${S3}/report`, (route: Route) => {
    reportBody = route.request().postData() ?? "";
    return route.fulfill({ status: 200, headers: S3_PART_HEADERS, body: "" });
  });
  await page.route(`${API}/dandisets/000123/versions/draft/assets/?path=*`, (route: Route) => {
    const path = new URL(route.request().url()).searchParams.get("path");
    const known = registered.some((r) => r.path === path);
    return route.fulfill({ json: { results: known ? [{ asset_id: "report-1", path }] : [], next: null } });
  });
  for (const assetUrl of ["", "report-1/"]) {
    await page.route(`${API}/dandisets/000123/versions/draft/assets/${assetUrl}`, (route: Route) => {
      const { path } = (route.request().postDataJSON() as { metadata: { path: string } }).metadata;
      if (path.includes(".transfer")) {
        registered.push({ method: route.request().method(), path, report: JSON.parse(reportBody) as TransferReport });
      }
      return route.fulfill({ json: { asset_id: "report-1", path } });
    });
  }

  await seedSignedIn(page);
  await page.goto("/");
  await expect(page.locator("#dandiset-single")).toBeVisible();
  await dropFile(page, [
    { name: "bad.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(16) },
    { name: "slow.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(32) },
  ]);
  await page.locator("#upload-all-btn").click();
  await expect(page.locator("#progress-footer-left")).toHaveText("1 error");
  // By now its scan is over, so nothing changes from here to its release and one report covers it all.
  await slowFileUploading;

  await page.clock.fastForward(FIRST_REPORT_MS);
  await expect.poll(() => registered.length).toBe(1);
  await expect(page.locator("#cancel-all-btn")).toBeVisible();
  expect(registered[0].method).toBe("POST");
  expect(registered[0].path).toMatch(/^sourcedata\/raw\/\.transfer\/transfer-[\dTZ-]+\.json$/);
  expect(statuses(registered[0].report)).toEqual({ "bad.mp4": "error", "slow.mp4": "pending" });

  releaseSlowFile();
  await expect(page.locator("#progress-footer-left")).toHaveText("1 done, 1 error");
  await expect.poll(() => registered.length).toBe(2);
  expect(registered[1].method).toBe("PUT");
  expect(registered[1].path).toBe(registered[0].path);
  expect(statuses(registered[1].report)).toEqual({ "bad.mp4": "error", "slow.mp4": "done" });
});
