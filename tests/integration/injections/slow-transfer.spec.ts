import { test, expect } from "@playwright/test";
import { expectNoHorizontalOverflow, seedTheme } from "@brain-bbqs/test-utils/playwright";
import { THEME_KEY } from "../../../src/lib/settings";

// Exercises the "?test&mock_upload=N&slow_transfer" live test injection documented in
// docs/README.md, on a phone in one theme and a desktop in the other.
for (const { theme, width, param, message } of [
  { theme: "light", width: 320, param: "slow_transfer", message: "A wired or faster internet connection may help." },
  {
    theme: "dark",
    width: 1280,
    param: "slow_transfer=unclear",
    message: "The drive or the connection could be the cause.",
  },
] as const) {
  test(`?test&mock_upload&${param} (${theme} mode, ${width}px wide)`, async ({ page }) => {
    // The mock scans come first, for up to a few seconds.
    test.setTimeout(60000);
    await page.setViewportSize({ width, height: 800 });
    await seedTheme(page, theme, { storageKey: THEME_KEY });
    // Files of 24 GB, which take hours at the made-up speed, and outside of subfolders: on a phone, the
    // row of a deeply nested file is wider than the page, whatever the hint does.
    await page.addInitScript(() => (Math.random = () => 0.24));
    await page.goto(`/?test&mock_upload=2&${param}`);
    await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
    await expect(page.locator("#file-list .file-item")).toHaveCount(2);
    const tips = page.getByRole("dialog", { name: "Tips for faster uploads" });
    await expect(tips).toBeHidden();

    await page.locator("#upload-all-btn").click();
    const hint = page.locator("#slow-transfer-hint");
    await expect(hint).toBeVisible({ timeout: 30000 });
    await expect(page.getByRole("status")).toContainText("Your upload is running at about 4.0 MB/s");
    await expect(page.getByRole("status")).toContainText(message);
    await expectNoHorizontalOverflow(page);
    const box = (await hint.boundingBox())!;
    const button = (await hint.getByRole("button").boundingBox())!;
    expect(button.x + button.width).toBeLessThanOrEqual(box.x + box.width);

    await hint.getByRole("button", { name: "See tips" }).click();
    await expect(tips).toBeInViewport({ ratio: 1 });
    await expectNoHorizontalOverflow(page);
    await page.keyboard.press("Escape");
    await expect(tips).toBeHidden();
    await page.getByRole("button", { name: "Tips for faster uploads" }).click();
    await expect(tips).toBeVisible();
    await tips.getByRole("button", { name: "Close" }).click();
    await expect(tips).toBeHidden();

    await page.locator("#reset-all-btn").click();
    await expect(hint).toBeHidden();
  });
}
