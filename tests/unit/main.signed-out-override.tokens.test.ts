// @vitest-environment jsdom
// Boots src/main.ts with "?test&signed_out&mock_upload=2" for someone who is really signed in, with
// an access token that has run out: previewing the signed-out page must leave their sign-in alone.
// Separate file from main.signed-out-override.test.ts, which boots without any tokens.
import "fake-indexeddb/auto";
import { beforeAll, expect, it, vi } from "vitest";
import { bootMain, el } from "./helpers/mainHarness";
import { STORAGE_KEY } from "../../src/lib/settings";

const fetchMock = vi.fn(() => Promise.reject(new Error("network disabled in test")));
const stored = JSON.stringify({
  dandisetId: "000123",
  oauth: { accessToken: "expired-access", refreshToken: "refresh", expiresAt: 0 },
});

beforeAll(async () => {
  vi.stubGlobal("fetch", fetchMock);
  localStorage.setItem(STORAGE_KEY, stored);
  await bootMain("?test&signed_out&mock_upload=2");
  await vi.waitFor(() => {
    expect(el("upload-all-btn").textContent).toContain("Upload 2 files (");
  });
});

it("does not spend the real refresh token on a mock upload", async () => {
  el("upload-all-btn").click();
  await vi.waitFor(() => {
    expect(el("progress-summary").hidden).toBe(false);
  });
  expect(fetchMock).not.toHaveBeenCalled();
  expect(localStorage.getItem(STORAGE_KEY)).toBe(stored);
});
