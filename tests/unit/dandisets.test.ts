import { afterEach, describe, expect, it, vi } from "vitest";
import { jsonResponse, routeFetch } from "@brain-bbqs/test-utils/vitest";
import { listIncomingDandisets, TASK_FORCE_URL, type ArchiveConfig } from "@brain-bbqs/ember-client";

// listIncomingDandisets lives in @brain-bbqs/ember-client, whose own suite covers it in full. This
// suite pins the one property SECURITY.md promises about it from this app's side, so a package
// update that broke it would fail here too: the user's token goes to the archive and nowhere else.

const cfg: ArchiveConfig = {
  api: "https://api-dandi.emberarchive.org/api",
  web: "https://dandi.emberarchive.org",
  accessToken: "token-1",
  dandisetId: "",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("listIncomingDandisets, as the dataset picker calls it", () => {
  it("sends the access token to the archive but never to where the task force list is", async () => {
    const fetchMock = vi.fn(
      routeFetch([
        {
          match: "/dandisets/?user=me",
          respond: jsonResponse({
            results: [
              { identifier: "000100", draft_version: { name: "Incoming: Alpha Lab" }, embargo_status: "EMBARGOED" },
            ],
          }),
        },
        { match: "/dandisets/000100/users/", respond: jsonResponse([{ username: "a-member" }]) },
        { match: TASK_FORCE_URL, respond: jsonResponse({ members: ["a-member"] }) },
      ]),
    );
    vi.stubGlobal("fetch", fetchMock);

    const { datasets } = await listIncomingDandisets(cfg, { onUnverified: () => {} });

    expect(datasets).toEqual([{ identifier: "000100", title: "Incoming: Alpha Lab", embargoed: true }]);
    const [listUrl, listInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(listUrl).toBe("https://api-dandi.emberarchive.org/api/dandisets/?user=me&embargoed=true&page_size=1000");
    expect((listInit.headers as Record<string, string>).Authorization).toBe("Bearer token-1");
    const ownersCall = fetchMock.mock.calls.find(([url]) => String(url) === `${cfg.api}/dandisets/000100/users/`);
    expect((ownersCall?.[1]?.headers as Record<string, string>).Authorization).toBe("Bearer token-1");
    expect(fetchMock.mock.calls.filter(([url]) => !String(url).startsWith(cfg.api))).toEqual([[TASK_FORCE_URL]]);
  });

  it("fails closed, silently, when the task force list cannot be read", async () => {
    const warn = vi.spyOn(console, "warn");
    vi.stubGlobal(
      "fetch",
      vi.fn(
        routeFetch([
          {
            match: "/dandisets/?user=me",
            respond: jsonResponse({
              results: [
                { identifier: "000100", draft_version: { name: "Incoming: Broken" }, embargo_status: "EMBARGOED" },
              ],
            }),
          },
          { match: "/dandisets/000100/users/", respond: jsonResponse([{ username: "a-member" }]) },
          { match: TASK_FORCE_URL, respond: () => Promise.reject(new TypeError("down")) },
        ]),
      ),
    );

    const result = await listIncomingDandisets(cfg, { onUnverified: () => {} });

    expect(result).toEqual({ datasets: [], unverified: 1 });
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
  });
});
