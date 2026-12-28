import { test, expect, type Route } from "@playwright/test";
import { stubTaskForceCheck, stubDraftMetadata } from "@brain-bbqs/test-utils/playwright";
import { API, seedSignedIn } from "./helpers/auth";
import { mockUploadApi } from "./helpers/api-mock";
import { dropFile } from "./helpers/drop";

// Regression test: a file that the former dataset already had stayed deselected after a switch, and was
// left out of the upload to a dataset that did not have it.
test("sends the whole folder to a dataset that has none of it, although the former one had a part", async ({
  page,
}) => {
  const datasets = ["000123", "000456"];
  const added: string[] = [];
  await seedSignedIn(page);
  await stubTaskForceCheck(page, "000456");
  await stubDraftMetadata(page, "000456");
  await mockUploadApi(page);
  await page.route(`${API}/dandisets/?user=me&embargoed=true&page_size=1000`, (route: Route) =>
    route.fulfill({
      json: {
        results: datasets.map((identifier) => ({
          identifier,
          draft_version: { name: `Incoming: ${identifier}` },
          embargo_status: "EMBARGOED",
        })),
      },
    }),
  );
  // The first dataset has one of the two files, the second one nothing.
  await page.route(`${API}/dandisets/*/versions/draft/assets/?path=*`, (route: Route) => {
    const first = { asset_id: "asset-1", path: "sourcedata/raw/dataset/clip-1.mp4", size: 32 };
    return route.fulfill({ json: { results: route.request().url().includes("/000123/") ? [first] : [], next: null } });
  });
  await page.route(`${API}/dandisets/000456/versions/draft/assets/`, (route: Route) => {
    const { metadata } = route.request().postDataJSON() as { metadata: { path: string } };
    added.push(metadata.path);
    return route.fulfill({ json: { asset_id: "asset-2", path: metadata.path } });
  });

  await page.goto("/");
  await page.locator("#dandiset-id").selectOption("000123");
  await dropFile(
    page,
    [1, 2].map((n) => ({ name: `clip-${n}.mp4`, mimeType: "video/mp4", buffer: Buffer.alloc(32, n) })),
  );
  await expect(page.locator("#remote-banner")).toContainText("Already on EMBER: 1 file");
  await expect(page.locator("#upload-all-btn")).toHaveText("Upload 1 file (32 B)");

  await page.locator("#dandiset-id").selectOption("000456");
  await expect(page.locator("#remote-banner")).toContainText("Nothing uploaded yet");
  await expect(page.locator("#upload-all-btn")).toHaveText("Upload 2 files (64 B)");
  await page.locator("#upload-all-btn").click();
  await expect(page.locator("#progress-footer-left")).toHaveText("2 done");
  expect(added.sort()).toEqual(["sourcedata/raw/dataset/clip-1.mp4", "sourcedata/raw/dataset/clip-2.mp4"]);
});
