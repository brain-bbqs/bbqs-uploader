// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  startLogin,
  handleRedirectCallback,
  ensureFreshToken,
  revokeToken,
  OAUTH_CLIENT_ID,
  OAUTH_PKCE_STORAGE_KEY,
} from "../../src/lib/oauth";

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("startLogin", () => {
  it("redirects to the archive's authorize endpoint with PKCE params and stashes the verifier", async () => {
    const navigate = vi.fn();

    await startLogin(navigate);

    expect(navigate).toHaveBeenCalledTimes(1);
    const url = new URL(navigate.mock.calls[0][0] as string);
    expect(url.origin + url.pathname).toBe("https://api-dandi.emberarchive.org/oauth/authorize/");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("client_id")).toBe(OAUTH_CLIENT_ID);
    expect(url.searchParams.get("redirect_uri")).toBe(`${window.location.origin}${window.location.pathname}`);
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("code_challenge")).toBeTruthy();
    expect(url.searchParams.get("state")).toBeTruthy();
  });
});

describe("startLogin default navigation", () => {
  it("falls back to a real window navigation when no navigate callback is given", async () => {
    // jsdom implements location.assign as a not-implemented no-op (it logs to the virtual
    // console rather than throwing synchronously in the page), so the default navigate arrow
    // can run for real; the observable effect is the stashed PKCE verifier.
    await startLogin().catch(() => {});
    expect(sessionStorage.getItem("bbqs-uploader.oauth-pkce.v1")).toBeTruthy();
  });
});

describe("startLogin redirect_uri", () => {
  it("uses the page's own current path, not a hardcoded one, so it works from any deploy location", async () => {
    window.history.replaceState({}, "", `${window.location.origin}/pr-preview/pr-19/`);
    const navigate = vi.fn();
    await startLogin(navigate);
    const url = new URL(navigate.mock.calls[0][0] as string);
    expect(url.searchParams.get("redirect_uri")).toBe(`${window.location.origin}/pr-preview/pr-19/`);
  });
});

describe("handleRedirectCallback", () => {
  it("returns null and leaves the URL untouched when there's no code/state in it", async () => {
    window.history.replaceState({}, "", `${window.location.origin}/`);
    const result = await handleRedirectCallback();
    expect(result).toBeNull();
  });

  it("returns null and strips OAuth params when state doesn't match a pending login", async () => {
    window.history.replaceState({}, "", `${window.location.origin}/?code=abc&state=unknown-state`);
    const result = await handleRedirectCallback();
    expect(result).toBeNull();
    expect(window.location.search).toBe("");
  });

  it("treats a corrupted pending-login record as no pending login at all", async () => {
    sessionStorage.setItem("bbqs-uploader.oauth-pkce.v1", "{not json");
    window.history.replaceState({}, "", `${window.location.origin}/?code=abc&state=some-state`);
    const result = await handleRedirectCallback();
    expect(result).toBeNull();
    // The unusable record was consumed, not left behind for the next callback.
    expect(sessionStorage.getItem("bbqs-uploader.oauth-pkce.v1")).toBeNull();
  });

  it("exchanges the code for tokens via PKCE when state matches, then cleans the URL", async () => {
    const navigate = vi.fn();
    await startLogin(navigate);
    const authorizeUrl = new URL(navigate.mock.calls[0][0] as string);
    const state = authorizeUrl.searchParams.get("state")!;

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: "at-1", refresh_token: "rt-1", expires_in: 36000 }),
    });
    vi.stubGlobal("fetch", fetchMock);

    window.history.replaceState({}, "", `${window.location.origin}/?code=the-code&state=${state}`);
    const before = Date.now();
    const tokens = await handleRedirectCallback();

    expect(window.location.search).toBe("");
    expect(tokens).not.toBeNull();
    expect(tokens!.accessToken).toBe("at-1");
    expect(tokens!.refreshToken).toBe("rt-1");
    expect(tokens!.expiresAt).toBeGreaterThanOrEqual(before + 36000 * 1000);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api-dandi.emberarchive.org/oauth/token/");
    const body = new URLSearchParams(init.body as string);
    expect(body.get("grant_type")).toBe("authorization_code");
    expect(body.get("code")).toBe("the-code");
    expect(body.get("client_id")).toBe(OAUTH_CLIENT_ID);
    expect(body.get("client_secret")).toBeNull();
    expect(body.get("code_verifier")).toBeTruthy();
  });
});

describe("ensureFreshToken", () => {
  it("returns the same token set unchanged when it isn't near expiry", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const tokens = { accessToken: "at", refreshToken: "rt", expiresAt: Date.now() + 3600_000 };
    const result = await ensureFreshToken(tokens);
    expect(result).toBe(tokens);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refreshes via refresh_token grant (no client_secret) when near/past expiry", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: "at-2", refresh_token: "rt-2", expires_in: 100 }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const tokens = { accessToken: "at-old", refreshToken: "rt-old", expiresAt: Date.now() - 1 };
    const result = await ensureFreshToken(tokens);
    expect(result.accessToken).toBe("at-2");

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://api-dandi.emberarchive.org/oauth/token/");
    const body = new URLSearchParams(init.body as string);
    expect(body.get("grant_type")).toBe("refresh_token");
    expect(body.get("refresh_token")).toBe("rt-old");
    expect(body.get("client_secret")).toBeNull();
  });

  it("gives up and returns the stale token as-is if there's no refresh token", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const tokens = { accessToken: "at-old", expiresAt: Date.now() - 1 };
    const result = await ensureFreshToken(tokens);
    expect(result).toBe(tokens);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("surfaces a failed token request with the response detail in the error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 400, text: () => Promise.resolve("invalid_grant") }),
    );
    const tokens = { accessToken: "at-old", refreshToken: "rt-old", expiresAt: Date.now() - 1 };
    await expect(ensureFreshToken(tokens)).rejects.toThrow(/HTTP 400.*invalid_grant/);
  });

  it("still reports the HTTP status when the failure response body is unreadable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 502, text: () => Promise.reject(new Error("stream broke")) }),
    );
    const tokens = { accessToken: "at-old", refreshToken: "rt-old", expiresAt: Date.now() - 1 };
    const err = await ensureFreshToken(tokens).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe("OAuth token request failed (HTTP 502)");
  });
});

describe("revokeToken", () => {
  it("sends the access token when there is no refresh token", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(""));
    vi.stubGlobal("fetch", fetchMock);
    await revokeToken({ accessToken: "at", expiresAt: 0 });
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new URLSearchParams(init.body as string).get("token")).toBe("at");
  });

  it("posts to the revoke endpoint and never throws, even on failure", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("network down"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(revokeToken({ accessToken: "at", expiresAt: 0 })).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledWith(
      "https://api-dandi.emberarchive.org/oauth/revoke_token/",
      expect.objectContaining({ method: "POST" }),
    );
  });
});

// The client now comes from @brain-bbqs/ember-client's createOAuthClient. Everything a browser
// already holds, or the archive already has registered, must read exactly as it did before.
describe("compatibility with sign-ins made before the move to @brain-bbqs/ember-client", () => {
  it("keeps the registered client id and the PKCE sessionStorage key", () => {
    expect(OAUTH_CLIENT_ID).toBe("KoQNdyPaJULkfRJXa9YSm6PTC29TLzEz8yZH3vNv");
    expect(OAUTH_PKCE_STORAGE_KEY).toBe("bbqs-uploader.oauth-pkce.v1");
  });

  it("completes a login whose verifier and state the previous code stashed", async () => {
    // What the app's own savePendingLogin wrote: JSON of { verifier, state } under the PKCE key.
    sessionStorage.setItem("bbqs-uploader.oauth-pkce.v1", '{"verifier":"old-verifier","state":"old-state"}');
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: "at-1", refresh_token: "rt-1", expires_in: 36000 }),
    });
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState({}, "", `${window.location.origin}/?code=the-code&state=old-state&scope=read`);

    const tokens = await handleRedirectCallback();

    expect(tokens?.accessToken).toBe("at-1");
    expect(window.location.search).toBe("");
    expect(sessionStorage.getItem("bbqs-uploader.oauth-pkce.v1")).toBeNull();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api-dandi.emberarchive.org/oauth/token/");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/x-www-form-urlencoded" });
    expect(init.body).toBe(
      new URLSearchParams({
        grant_type: "authorization_code",
        code: "the-code",
        redirect_uri: `${window.location.origin}/`,
        client_id: OAUTH_CLIENT_ID,
        code_verifier: "old-verifier",
      }).toString(),
    );
  });

  it("refreshes a stored token set with the same request body as before", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: "at-2", refresh_token: "rt-2", expires_in: 100 }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await ensureFreshToken({ accessToken: "at-old", refreshToken: "rt-old", expiresAt: Date.now() + 59_000 });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.body).toBe(`grant_type=refresh_token&refresh_token=rt-old&client_id=${OAUTH_CLIENT_ID}`);
  });

  it("revokes with the same request as before, but for the refresh token", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal("fetch", fetchMock);

    await revokeToken({ accessToken: "at", refreshToken: "rt", expiresAt: 0 });

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.body).toBe(`token=rt&token_type_hint=access_token&client_id=${OAUTH_CLIENT_ID}`);
  });
});
