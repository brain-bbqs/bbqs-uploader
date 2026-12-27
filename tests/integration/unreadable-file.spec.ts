import fs from "node:fs";
import path from "node:path";
import { test, expect, type Route } from "@playwright/test";
import { UNREADABLE_FILE_MESSAGE } from "../../src/lib/errors";
import { mockUploadApi, S3, S3_PART_HEADERS } from "./helpers/api-mock";
import { API, seedSignedIn } from "./helpers/auth";
import { dropFile } from "./helpers/drop";

// The browser notices by itself that a picked file changed on the drive. What fails because of that
// depends on when it happens: the scan, the request that sends the file, or the archive's check.
const changes: Record<string, (file: string) => void> = {
  changed: (file) => fs.writeFileSync(file, Buffer.alloc(32, 1)),
  deleted: (file) => fs.rmSync(file, { force: true }),
};

for (const [name, change] of Object.entries(changes)) {
  for (const when of ["before its scan", "before it is sent", "while the archive checks it"]) {
    test(`a file that is ${name} ${when} says that it cannot be read`, async ({ page }) => {
      let file = "";
      await mockUploadApi(page);
      if (when === "before it is sent") {
        // Chromium fails such a request by itself; a mock answers before it reads the file.
        await page.route(`${S3}/part-1`, (route: Route) => {
          change(file);
          return route.abort();
        });
      }
      if (when === "while the archive checks it") {
        await page.route(`${S3}/part-1`, (route: Route) => {
          change(file);
          return route.fulfill({ status: 200, headers: S3_PART_HEADERS, body: "" });
        });
        await page.route(`${API}/uploads/upload-1/validate/`, (route: Route) =>
          route.fulfill({ status: 400, body: "ETag does not match" }),
        );
      }
      await seedSignedIn(page);
      await page.goto("/");
      await expect(page.locator("#dandiset-single")).toBeVisible();
      const dir = await dropFile(page, { name: "clip.mp4", buffer: Buffer.alloc(32) });
      file = path.join(dir, "clip.mp4");
      const row = page.locator("#file-list .file-item").first();
      await expect(row).toBeVisible();
      if (when === "before its scan") change(file);

      await page.locator("#upload-all-btn").click();
      await expect(row.locator('[data-role="badge"]')).toHaveText("Error", { timeout: 15000 });
      await expect(row.locator('[data-role="status"]')).toHaveText(UNREADABLE_FILE_MESSAGE);
    });
  }
}
