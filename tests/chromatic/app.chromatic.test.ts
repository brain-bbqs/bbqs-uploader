import { argosScreenshot } from "@argos-ci/playwright";
// Chromatic's `test`, so that these same specs serve both services: it archives each page for
// playwright.chromatic.config.ts, and argosScreenshot takes the picture for playwright.argos.config.ts.
import { test, expect } from "@chromatic-com/playwright";
import { expectNoHorizontalOverflow, forEachViewport, stubIdentity } from "@brain-bbqs/test-utils/playwright";
import { seedSignedIn } from "../integration/helpers/auth";
import { dropFile } from "../integration/helpers/drop";

forEachViewport(test, "Main page - default", async ({ page }, viewport) => {
  // The upload card (dropzone included) only shows once signed in; the default, signed-out
  // landing view instead leads with the sign-in button.
  await page.goto("/");
  await expect(page.locator("#oauth-signin-btn")).toBeVisible();
  await expect(page.locator("#folder-card")).toBeHidden();
  await expectNoHorizontalOverflow(page);
  await argosScreenshot(page, `default [${viewport.name}]`);
});

forEachViewport(test, "Main page - file queued", async ({ page }, viewport) => {
  await seedSignedIn(page);
  // Without a stub this lookup goes to the real archive, and the avatar shows whatever it answers.
  await stubIdentity(page);
  // A real scan of this 32-byte file finishes in milliseconds, racing the end-of-test snapshot
  // between the mid-scan and scan-finished states; the freeze_scan injection pins the row
  // mid-scan (scanning starts at "Upload" now) so the capture always shows the "Scanning" badge
  // and Cancel button.
  await page.goto("/?test&freeze_scan");
  await dropFile(page, { name: "clip.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(32) });
  await page.locator("#upload-all-btn").click();
  const row = page.locator("#file-list .file-item");
  await expect(row).toBeVisible();
  await expect(row.locator('[data-role="badge"]')).toHaveText("Scanning");
  await expect(page.locator("#cancel-all-btn")).toBeVisible();
  // The initials arrive with the account lookup, which nothing above waits for.
  await expect(page.locator("#oauth-avatar")).toHaveText("TU");
  await expectNoHorizontalOverflow(page);
  await argosScreenshot(page, `file queued [${viewport.name}]`);
});
