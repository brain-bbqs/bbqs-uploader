// @vitest-environment jsdom
// Boots src/main.ts signed in with "?test&freeze_scan". The frozen batch is only a preview, so it must
// not leave a transfer report in the real dataset, however long someone looks at it. A signed-out
// boot, whose reports the archive would refuse anyway, is in main.freeze-scan.test.ts.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { bootMain, el, fakeFolderFile, pickFolder } from "./helpers/mainHarness";
import {
  fetchArchiveUser,
  fetchDraftMetadata,
  listIncomingDandisets,
  type OAuthTokenSet,
} from "@brain-bbqs/ember-client";
import { FIRST_REPORT_MS } from "../../src/lib/batch-reporter";
import { ensureFreshToken, handleRedirectCallback } from "../../src/lib/oauth";
import { listRemoteFiles } from "../../src/lib/remote-listing";
import { STORAGE_KEY } from "../../src/lib/settings";
import { uploadTransferReport } from "../../src/lib/transfer-report";

vi.mock("../../src/lib/oauth");
vi.mock("@brain-bbqs/ember-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@brain-bbqs/ember-client")>()),
  fetchArchiveUser: vi.fn(),
  listIncomingDandisets: vi.fn(),
  fetchDraftMetadata: vi.fn(),
}));
vi.mock("../../src/lib/remote-listing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/remote-listing")>()),
  listRemoteFiles: vi.fn(),
}));
vi.mock("../../src/lib/transfer-report", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/transfer-report")>()),
  uploadTransferReport: vi.fn(),
}));

const SEEDED_TOKENS: OAuthTokenSet = {
  accessToken: "seeded-access",
  refreshToken: "seeded-refresh",
  expiresAt: Number.MAX_SAFE_INTEGER,
};

beforeAll(async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("network disabled in test"))),
  );
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ dandisetId: "000123", oauth: SEEDED_TOKENS }));
  vi.mocked(handleRedirectCallback).mockResolvedValue(null);
  vi.mocked(ensureFreshToken).mockImplementation((current) => Promise.resolve(current));
  vi.mocked(fetchArchiveUser).mockResolvedValue(null);
  vi.mocked(listIncomingDandisets).mockResolvedValue({
    datasets: [{ identifier: "000123", title: "Incoming: First", embargoed: true }],
    unverified: 0,
  });
  vi.mocked(fetchDraftMetadata).mockResolvedValue({});
  vi.mocked(listRemoteFiles).mockResolvedValue(new Map());
  vi.mocked(uploadTransferReport).mockResolvedValue(undefined);

  await bootMain("?test&freeze_scan");
  await vi.waitFor(() => {
    expect(el("dandiset-single").hidden).toBe(false);
  });
  pickFolder([fakeFolderFile("a.bin", "base/a.bin", 64)]);
  await vi.waitFor(() => {
    expect(el("upload-all-btn").textContent).toContain("Upload 1 file (");
  });
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});

afterAll(() => {
  vi.useRealTimers();
});

it("sends no transfer report for a frozen batch: not while it hangs, and not on Reset", async () => {
  el("upload-all-btn").click();
  await vi.advanceTimersByTimeAsync(FIRST_REPORT_MS);
  expect(document.querySelector('#file-list [data-role="badge"]')!.textContent).toBe("Scanning");
  expect(uploadTransferReport).not.toHaveBeenCalled();

  el("reset-all-btn").click();
  await vi.advanceTimersByTimeAsync(0);
  expect(uploadTransferReport).not.toHaveBeenCalled();
});
