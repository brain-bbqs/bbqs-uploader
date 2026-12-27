import { test, expect, type Route } from "@playwright/test";
import { API, seedSignedIn } from "./helpers/auth";
import { mockUploadApi, S3, S3_PART_HEADERS } from "./helpers/api-mock";
import { dropFile } from "./helpers/drop";

// Regression test for two bugs of the Cancel button: with two uploads running it went away once the
// first of them ended, and files that were scanned and waited their turn were uploaded after it.
test("Cancel is on offer while any upload runs, and keeps the files that wait their turn from being sent", async ({
  page,
}) => {
  let clipsStarted = 0;
  let releaseFirst = () => {};
  const firstReleased = new Promise<void>((resolve) => (releaseFirst = resolve));

  // Two uploads at a time, however many cores the machine has.
  await page.addInitScript(() => Object.defineProperty(navigator, "hardwareConcurrency", { value: 2 }));
  await mockUploadApi(page);
  // first.mp4 (16 B) waits at the storage end until released and the clips (32 B) for good. Anything
  // else is a transfer report.
  await page.route(`${API}/uploads/initialize/`, (route: Route) => {
    const { contentSize } = route.request().postDataJSON() as { contentSize: number };
    if (contentSize === 32) clipsStarted++;
    const target = contentSize === 16 ? "first" : contentSize === 32 ? "clip" : "part-1";
    const part = { part_number: 1, size: contentSize, upload_url: `${S3}/${target}` };
    return route.fulfill({ json: { upload_id: "upload-1", parts: [part] } });
  });
  await page.route(`${S3}/first`, async (route: Route) => {
    await firstReleased;
    await route.fulfill({ status: 200, headers: S3_PART_HEADERS, body: "" });
  });
  await page.route(`${S3}/clip`, () => {});

  await seedSignedIn(page);
  await page.goto("/");
  await expect(page.locator("#dandiset-single")).toBeVisible();
  await dropFile(page, [
    { name: "first.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(16) },
    ...Array.from({ length: 5 }, (_, i) => ({
      name: `clip-${i}.mp4`,
      mimeType: "video/mp4",
      buffer: Buffer.alloc(32),
    })),
  ]);

  // The clips are left out of the first upload and make up a second one while that is running.
  await page.locator("#select-none-btn").click();
  await page.getByLabel("Include first.mp4").check();
  await page.locator("#upload-all-btn").click();
  await page.locator("#select-all-btn").click();
  await expect(page.locator("#upload-all-btn")).toHaveText("Upload 5 files (160 B)");
  await page.locator("#upload-all-btn").click();
  await expect(page.locator("#progress-hash-files")).toHaveText("6 of 6");
  await expect.poll(() => clipsStarted).toBe(2);

  releaseFirst();
  await expect(page.locator("#progress-footer-left")).toHaveText("1 done");
  await expect(page.locator("#cancel-all-btn")).toBeVisible();

  await page.locator("#cancel-all-btn").click();
  await expect(page.locator("#progress-footer-left")).toHaveText("1 done, 5 cancelled");
  await expect(page.locator("#cancel-all-btn")).toBeHidden();
  expect(clipsStarted).toBe(2);
});
