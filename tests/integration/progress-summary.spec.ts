import { test, expect } from "@playwright/test";
import { seedSignedIn } from "./helpers/auth";
import { mockExistingAsset, mockUploadApi } from "./helpers/api-mock";
import { dropFile } from "./helpers/drop";

test("tracks overall progress and per-outcome counts across a mixed batch", async ({ page }) => {
  await mockUploadApi(page, { partSize: 16 });
  // clip.mp4 already exists (replaced via PUT); other.bin does not (created via POST).
  await mockExistingAsset(page, "sourcedata/raw/dataset/clip.mp4");

  await seedSignedIn(page);
  await page.goto("/");
  await expect(page.locator("#dandiset-single")).toBeVisible();

  await expect(page.locator("#progress-summary")).toBeHidden();

  await dropFile(page, [
    { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(16) },
    { name: "other.bin", mimeType: "application/octet-stream", buffer: Buffer.alloc(16) },
  ]);

  // Scanning now starts at "Upload", not on drop, so staging alone shows no progress summary —
  // just the selection UI and the Upload button carrying the batch's size.
  await expect(page.locator("#progress-summary")).toBeHidden();
  await expect(page.locator("#upload-all-btn")).toHaveText("Upload 2 files (32 B)");

  await page.locator("#upload-all-btn").click();
  await expect(page.locator("#progress-summary")).toBeVisible();

  await expect(page.locator("#progress-upload-files")).toHaveText("2 of 2", { timeout: 15000 });
  await expect(page.locator("#progress-hash-files")).toHaveText("2 of 2");
  await expect(page.locator("#progress-hash-pct")).toHaveText("100%");
  await expect(page.locator("#progress-upload-pct")).toHaveText("100%");
  await expect(page.locator("#progress-hash-eta")).toHaveText("done");
  await expect(page.locator("#progress-upload-eta")).toHaveText("done");
  await expect(page.locator("#progress-footer-left")).toContainText("1 done");
  await expect(page.locator("#progress-footer-mid")).toContainText("1 replaced");
  const hashWidth = await page.locator("#progress-hash-fill").evaluate((el) => el.style.width);
  const uploadWidth = await page.locator("#progress-upload-fill").evaluate((el) => el.style.width);
  expect(hashWidth).toBe("100%");
  expect(uploadWidth).toBe("100%");
});
