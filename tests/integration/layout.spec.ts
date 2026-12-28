import fs from "node:fs";
import path from "node:path";
import { test, expect } from "@playwright/test";
import { expectNoHorizontalOverflow } from "@brain-bbqs/test-utils/playwright";
import { seedSignedIn } from "./helpers/auth";
import { dropFile } from "./helpers/drop";

// Common phone widths, narrowest first. The rows a narrow screen squeezes are the header (logo,
// title and sign-in button or avatar) and the staged folder's summary (name, stats and button).
const PHONE_WIDTHS = [320, 360, 375, 390, 414];

for (const width of PHONE_WIDTHS) {
  test.describe(`at ${width}px wide`, () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
    });

    test("the signed-out page does not scroll sideways", async ({ page }) => {
      await page.goto("/");
      await page.locator("#oauth-signin-btn").waitFor();
      await expectNoHorizontalOverflow(page);
    });

    test("the signed-in page does not scroll sideways", async ({ page }) => {
      await seedSignedIn(page);
      await page.goto("/");
      await page.locator("#oauth-avatar").waitFor();
      await expectNoHorizontalOverflow(page);
    });

    test("a staged folder's summary keeps its button inside the row", async ({ page }) => {
      await seedSignedIn(page);
      await page.goto("/");
      await dropFile(page, { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(32) });
      const summary = page.locator("#folder-summary");
      await expect(summary).toBeVisible();
      // Pinned to about the longest stats line the formatter produces, rather than staging 999
      // files of hundreds of gigabytes to reach it.
      await page.locator("#folder-summary-stats").evaluate((el) => (el.textContent = "999 files, 999 GB"));

      const row = await summary.boundingBox();
      const button = await page.locator("#change-folder-btn").boundingBox();
      expect(button!.x + button!.width).toBeLessThanOrEqual(row!.x + row!.width);
      await expectNoHorizontalOverflow(page);
    });

    test("two folder levels fit, and many make the list scroll sideways, but not the page", async ({
      page,
    }, testInfo) => {
      const folder = testInfo.outputPath("dataset");
      const levels = Array.from({ length: 12 }, (_, i) => `level-${i + 1}`);
      for (const depth of [2, 12]) {
        const dir = path.join(folder, ...levels.slice(0, depth));
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, "recording.bin"), "x");
      }

      await seedSignedIn(page);
      await page.goto("/?test&mock_upload=1&stalled_upload");
      await expect(page.locator("#file-list .file-item")).toHaveCount(1);
      await page.locator("#reset-all-btn").click();
      await page.locator("#folder-input").setInputFiles(folder);
      await page.locator("#upload-all-btn").click();
      // No row is wider than that of a file on its way.
      await expect(page.locator("#file-list .badge")).toHaveText(["Uploading", "Uploading"]);

      const hiddenWidth = (el: Element) => el.scrollWidth - el.clientWidth;
      expect(await page.locator('[title$="/level-2/recording.bin"]').evaluate(hiddenWidth)).toBe(0);
      expect(await page.locator("#file-list").evaluate(hiddenWidth)).toBeGreaterThan(0);
      expect(await page.locator("html").evaluate(hiddenWidth)).toBe(0);
    });
  });
}
