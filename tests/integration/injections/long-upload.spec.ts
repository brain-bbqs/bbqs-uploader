import { test, expect } from "@playwright/test";
import { expectNoHorizontalOverflow, seedTheme } from "@brain-bbqs/test-utils/playwright";
import { THEME_KEY } from "../../../src/lib/settings";

// Exercises the two previews of the messages about long uploads documented in docs/README.md, on a
// phone in one theme and a desktop in the other.
for (const { theme, width, param } of [
  { theme: "light", width: 320, param: "stalled_upload" },
  { theme: "dark", width: 1280, param: "long_upload" },
] as const) {
  test(`?test&mock_upload&${param} (${theme} mode, ${width}px wide)`, async ({ page }) => {
    // The mock scans come first, for up to a few seconds.
    test.setTimeout(60000);
    await page.setViewportSize({ width, height: 800 });
    await seedTheme(page, theme, { storageKey: THEME_KEY });
    // Keeps the mock files small and out of random subfolders; see slow-transfer.spec.ts.
    await page.addInitScript(() => (Math.random = () => 0));
    await page.goto(`/?test&mock_upload=2&${param}`);
    await expect(page.locator("#file-list .file-item")).toHaveCount(2);

    await page.locator("#upload-all-btn").click();
    const hint = page.getByRole("status");
    const note = page.locator("#long-upload-note");
    if (param === "stalled_upload") {
      await expect(hint).toContainText("Nothing has been sent for more than 2 minutes.", { timeout: 30000 });
      await expect(hint.getByRole("button")).toBeHidden();
      await expect(note).toBeHidden();
    } else {
      await expect(note).toHaveText("At least 14 hours left. Keep this tab open and your computer awake.");
      await expect(note).toHaveText("About 14 hours left. Keep this tab open and your computer awake.");
      await expect(page.locator("#slow-transfer-hint")).toBeHidden();
    }
    await expectNoHorizontalOverflow(page);

    await page.locator("#reset-all-btn").click();
    await expect(hint).toBeHidden();
    await expect(note).toBeHidden();
  });
}
