import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type OAuthTokenSet } from "@brain-bbqs/ember-client";
import { createCurrentToken, sessionFetch, type SessionConfig } from "../../src/lib/session";

// Before the modules load, as the sign-in client keeps the clock that it finds then.
vi.hoisted(() => vi.useFakeTimers());

const HOUR = 3600_000;
const archive = { api: "https://api.example.org/api", web: "https://example.org", dandisetId: "000123" };

/** The archive as far as sign-ins go: a refresh token works once, and using it drops the access token
 *  that came with it. */
function createArchive() {
  let count = 0;
  /** When each access token ends, and which one came with each refresh token that is still unused. */
  const accessTokens = new Map<string, number>();
  const refreshTokens = new Map<string, string>();
  const state = {
    refreshes: 0,
    offline: false,
    /** What reached the API, as "METHOD path token status". */
    requests: [] as string[],
    issue(): OAuthTokenSet {
      count++;
      const tokens = { accessToken: `at-${count}`, refreshToken: `rt-${count}`, expiresAt: Date.now() + 10 * HOUR };
      accessTokens.set(tokens.accessToken, tokens.expiresAt);
      refreshTokens.set(tokens.refreshToken, tokens.accessToken);
      return tokens;
    },
    dropAccessToken: (token: string) => accessTokens.delete(token),
    endSignIn() {
      accessTokens.clear();
      refreshTokens.clear();
    },
    async fetch(url: string, init: RequestInit = {}): Promise<Response> {
      await new Promise((resolve) => setTimeout(resolve, 100));
      if (state.offline) throw new TypeError("Failed to fetch");
      if (url.endsWith("/token/")) {
        state.refreshes++;
        const used = new URLSearchParams(init.body as string).get("refresh_token")!;
        if (!refreshTokens.has(used)) return new Response('{"error": "invalid_grant"}', { status: 400 });
        accessTokens.delete(refreshTokens.get(used)!);
        refreshTokens.delete(used);
        const { accessToken, refreshToken } = state.issue();
        return Response.json({ access_token: accessToken, refresh_token: refreshToken, expires_in: 36_000 });
      }
      const token = new Headers(init.headers).get("Authorization")?.replace("Bearer ", "") ?? "";
      const status = (accessTokens.get(token) ?? 0) > Date.now() ? 200 : 401;
      state.requests.push(`${init.method} ${url.replace(archive.api, "")} ${token} ${status}`);
      return Response.json({ token }, { status });
    },
  };
  return state;
}

/** A tab of the app; all of them share `storage`. */
function openTab(storage: { oauth: OAuthTokenSet | null | undefined }) {
  let tokens = storage.oauth ?? null;
  const currentToken = createCurrentToken({
    get: () => tokens,
    set: (renewed) => (storage.oauth = tokens = renewed),
    getStored: () => storage.oauth,
  });
  const cfg: SessionConfig = { ...archive, accessToken: tokens?.accessToken ?? "", currentToken };
  return { cfg, currentToken, signOut: () => (storage.oauth = tokens = null) };
}

let server: ReturnType<typeof createArchive>;

/** Lets everything that is on its way arrive. */
async function settle<T>(promise: Promise<T>): Promise<T> {
  promise.catch(() => {});
  await vi.advanceTimersByTimeAsync(5000);
  return promise;
}

beforeEach(() => {
  server = createArchive();
  vi.stubGlobal("fetch", vi.fn(server.fetch));
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(() => {
  vi.useRealTimers();
});

describe("sessionFetch", () => {
  it("uses the token as it is while that is good", async () => {
    const { cfg } = openTab({ oauth: server.issue() });
    expect(await settle(sessionFetch(cfg, "/info/"))).toEqual({ token: "at-1" });
    expect(server.refreshes).toBe(0);
  });

  it("renews the sign-in when it is about to expire, and keeps the new one", async () => {
    const storage = { oauth: server.issue() };
    const { cfg } = openTab(storage);
    await vi.advanceTimersByTimeAsync(10 * HOUR - 30_000);
    expect(await settle(sessionFetch(cfg, "/info/"))).toEqual({ token: "at-2" });
    expect(storage.oauth).toMatchObject({ accessToken: "at-2", refreshToken: "rt-2" });

    await vi.advanceTimersByTimeAsync(10 * HOUR);
    expect(await settle(sessionFetch(cfg, "/info/"))).toEqual({ token: "at-3" });
    expect(server.requests).toEqual(["GET /info/ at-2 200", "GET /info/ at-3 200"]);
  });

  it("renews once for requests that need it at the same time", async () => {
    const { cfg } = openTab({ oauth: server.issue() });
    await vi.advanceTimersByTimeAsync(11 * HOUR);
    const answers = await settle(Promise.all([1, 2, 3].map(() => sessionFetch(cfg, "/info/"))));
    expect(answers).toEqual([{ token: "at-2" }, { token: "at-2" }, { token: "at-2" }]);
    expect(server.refreshes).toBe(1);
  });

  it("tries once more, with the same request, when the archive refuses the token", async () => {
    const { cfg } = openTab({ oauth: server.issue() });
    // It ended before its time, or the clock of this computer is off.
    server.dropAccessToken("at-1");
    const options = { method: "POST", json: { parts: [1] } };
    expect(await settle(sessionFetch(cfg, "/uploads/u1/complete/", options))).toEqual({ token: "at-2" });
    const calls = vi.mocked(fetch).mock.calls.filter(([url]) => String(url).endsWith("/complete/"));
    expect(calls).toHaveLength(2);
    expect(calls[0][1]).toMatchObject({ body: '{"parts":[1]}', headers: { Authorization: "Bearer at-1" } });
    expect(calls[1][1]).toMatchObject({ body: '{"parts":[1]}', headers: { Authorization: "Bearer at-2" } });
  });

  it("does not renew again for a token that was refused after its successor arrived", async () => {
    const { cfg, currentToken } = openTab({ oauth: server.issue() });
    server.dropAccessToken("at-1");
    const both = Promise.all([sessionFetch(cfg, "/a/"), sessionFetch(cfg, "/b/")]);
    expect(await settle(both)).toEqual([{ token: "at-2" }, { token: "at-2" }]);
    expect(await currentToken("at-1")).toBe("at-2");
    expect(server.refreshes).toBe(1);
  });

  it("passes on other errors without a renewal", async () => {
    const { cfg } = openTab({ oauth: server.issue() });
    vi.mocked(fetch).mockResolvedValueOnce(new Response("", { status: 403 }));
    await expect(sessionFetch(cfg, "/info/")).rejects.toMatchObject({ status: 403 });
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(sessionFetch(cfg, "/info/")).rejects.toMatchObject({ status: 0 });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("gives up with the refusal when the sign-in cannot be renewed", async () => {
    const storage = { oauth: server.issue() };
    const { cfg } = openTab(storage);
    server.endSignIn();
    await expect(settle(sessionFetch(cfg, "/info/"))).rejects.toMatchObject({ status: 401 });
    expect(server.requests).toHaveLength(1);
    expect(storage.oauth.accessToken).toBe("at-1");
  });

  it("recovers from a renewal that failed for lack of a connection", async () => {
    const { cfg } = openTab({ oauth: server.issue() });
    await vi.advanceTimersByTimeAsync(11 * HOUR);
    server.offline = true;
    await expect(settle(sessionFetch(cfg, "/info/"))).rejects.toMatchObject({ status: 0 });
    server.offline = false;
    expect(await settle(sessionFetch(cfg, "/info/"))).toEqual({ token: "at-2" });
  });

  it("renews also when the storage cannot be read", async () => {
    const tokens = server.issue();
    const set = vi.fn();
    const currentToken = createCurrentToken({ get: () => tokens, set, getStored: () => undefined });
    await vi.advanceTimersByTimeAsync(11 * HOUR);
    await settle(currentToken());
    expect(set).toHaveBeenCalledWith(expect.objectContaining({ accessToken: "at-2" }));
  });

  it("sends nothing once signed out", async () => {
    const { cfg, signOut } = openTab({ oauth: server.issue() });
    signOut();
    const refusal = settle(sessionFetch(cfg, "/info/"));
    await expect(refusal).rejects.toBeInstanceOf(ApiError);
    await expect(refusal).rejects.toMatchObject({ status: 401 });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("stays signed out when that happens during a renewal", async () => {
    const storage: { oauth: OAuthTokenSet | null } = { oauth: server.issue() };
    const { currentToken, signOut } = openTab(storage);
    await vi.advanceTimersByTimeAsync(11 * HOUR);
    const token = currentToken();
    signOut();
    expect(await settle(token)).toBe("");
    expect(storage.oauth).toBeNull();
  });

  it("is a plain request for a config without a session", async () => {
    const { accessToken } = server.issue();
    expect(await settle(sessionFetch({ ...archive, accessToken }, "/info/"))).toEqual({ token: "at-1" });
  });
});

describe("with the app open in two tabs", () => {
  it("takes over the sign-in that the other tab renewed", async () => {
    const storage = { oauth: server.issue() };
    const [first, second] = [openTab(storage), openTab(storage)];
    await vi.advanceTimersByTimeAsync(11 * HOUR);
    expect(await settle(sessionFetch(first.cfg, "/info/"))).toEqual({ token: "at-2" });
    expect(await settle(sessionFetch(second.cfg, "/info/"))).toEqual({ token: "at-2" });
  });

  it("stays signed out when the other tab signs out during a renewal", async () => {
    const storage: { oauth: OAuthTokenSet | null } = { oauth: server.issue() };
    const [first, second] = [openTab(storage), openTab(storage)];
    await vi.advanceTimersByTimeAsync(11 * HOUR);
    const token = second.currentToken();
    first.signOut();
    await settle(token);
    expect(server.refreshes).toBe(1);
    expect(storage.oauth).toBeNull();
  });

  it("does not sign in again after a sign-out in the other tab", async () => {
    const storage: { oauth: OAuthTokenSet | null } = { oauth: server.issue() };
    const [first, second] = [openTab(storage), openTab(storage)];
    first.signOut();
    await vi.advanceTimersByTimeAsync(11 * HOUR);
    await expect(settle(sessionFetch(second.cfg, "/info/"))).rejects.toMatchObject({ status: 401 });
    expect(server.refreshes).toBe(0);
    expect(storage.oauth).toBeNull();
  });
});
