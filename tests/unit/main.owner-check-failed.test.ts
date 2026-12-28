// @vitest-environment jsdom
// Boots the real app as a signed-in visitor while the list of task force members cannot be read: the
// dataset is not offered, and the page says that the check failed, not that there is no dataset.
import "fake-indexeddb/auto";
import { TASK_FORCE_URL } from "@brain-bbqs/ember-client";
import { jsonResponse, routeFetch } from "@brain-bbqs/test-utils/vitest";
import { beforeAll, expect, it, vi } from "vitest";
import { bootMain, el } from "./helpers/mainHarness";

const API = "https://api-dandi.emberarchive.org/api";

const archive = routeFetch([
  { match: `${API}/users/me/`, respond: () => jsonResponse({ username: "ada", name: "Ada Lovelace" }) },
  {
    match: `${API}/dandisets/?user=me`,
    respond: () =>
      jsonResponse({
        results: [{ identifier: "000123", draft_version: { name: "Incoming: Test Lab" }, embargo_status: "EMBARGOED" }],
      }),
  },
  { match: `${API}/dandisets/000123/users/`, respond: () => jsonResponse([{ username: "a-member" }]) },
  { match: TASK_FORCE_URL, respond: () => jsonResponse({}, 503) },
]);

const stored = JSON.stringify({ oauth: { accessToken: "stored-token", expiresAt: Date.now() + 3_600_000 } });

beforeAll(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal("fetch", archive);
  localStorage.setItem("bbqs-uploader.settings.v1", stored);
  await bootMain();
  await vi.waitFor(() => expect(archive.callsTo(TASK_FORCE_URL)).toHaveLength(1));
});

it("says the check could not be made, and offers no dataset", async () => {
  await vi.waitFor(() =>
    expect(el("dandiset-message").textContent).toContain("Could not check who owns your incoming datasets"),
  );
  expect(el("dandiset-message").hidden).toBe(false);
  expect(el("dandiset-id").hidden).toBe(true);
  expect(el("dandiset-single").hidden).toBe(true);
});
