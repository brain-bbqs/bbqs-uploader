import { test, expect } from "@playwright/test";
import { expectNoHorizontalOverflow, seedTheme } from "@brain-bbqs/test-utils/playwright";
import { THEME_KEY } from "../../../src/lib/settings";

// Exercises the "?test&mock_upload=N&failed_files" live test injection documented in docs/README.md,
// on a phone in one theme and a desktop in the other.
for (const { theme, width } of [
  { theme: "light", width: 320 },
  { theme: "dark", width: 1280 },
] as const) {
  test(`?test&mock_upload&failed_files (${theme} mode, ${width}px wide)`, async ({ page }) => {
    // The mock scans and uploads come first, for up to a few seconds each.
    test.setTimeout(60000);
    await page.setViewportSize({ width, height: 800 });
    await seedTheme(page, theme, { storageKey: THEME_KEY });
    // Files outside of subfolders; see slow-transfer.spec.ts.
    await page.addInitScript(() => (Math.random = () => 0));
    await page.goto("/?test&mock_upload=4&failed_files");
    await expect(page.locator("#file-list .file-item")).toHaveCount(4);
    const hint = page.locator("#failed-files-hint");
    await expect(hint).toBeHidden();

    await page.locator("#upload-all-btn").click();
    await expect(page.getByRole("status")).toContainText(
      "2 files were not uploaded. Choose the folder again to send only what is missing.",
      { timeout: 30000 },
    );
    await expectNoHorizontalOverflow(page);

    // The list stays until a folder is chosen.
    const chooser = page.waitForEvent("filechooser");
    await hint.getByRole("button", { name: "Choose folder" }).click();
    await chooser;
    await expect(hint).toBeVisible();
    await expect(page.locator("#file-list .file-item")).toHaveCount(4);
  });
}
