import {
  apiFetch,
  ApiError,
  type ApiFetchOptions,
  type ArchiveConfig,
  type OAuthTokenSet,
} from "@brain-bbqs/ember-client";
import { ensureFreshToken } from "./oauth";

/** Where the sign-in lives: in this page, and in the storage that every tab of the app shares. */
export interface TokenStore {
  get(): OAuthTokenSet | null;
  /** Keeps renewed tokens, in the page and in the storage. */
  set(tokens: OAuthTokenSet): void;
  /** What the storage holds now: null when someone signed out, undefined when it cannot be read. */
  getStored(): OAuthTokenSet | null | undefined;
}

/** The access token to use right now, or "" when signed out. Renewed first when it is about to
 *  expire, or when it is still the one that the archive just refused. */
export type CurrentToken = (refusedToken?: string) => Promise<string>;

/** A config for work that can outlast an access token, such as a batch of uploads. */
export interface SessionConfig extends ArchiveConfig {
  currentToken?: CurrentToken;
}

/**
 * Renews the sign-in, once at a time. The archive takes each refresh token only once, and drops the
 * access token that came with it as soon as it is used. So two renewals at the same time would end
 * the sign-in, and a request that still carries the old access token is refused.
 */
export function createCurrentToken(store: TokenStore): CurrentToken {
  let renewal: { refusedToken: string | undefined; done: Promise<void> } | null = null;

  async function renew(refusedToken: string | undefined): Promise<void> {
    const before = store.get();
    if (!before || (refusedToken !== undefined && before.accessToken !== refusedToken)) return;
    // Signed out in another tab, which a renewal would undo.
    if (store.getStored() === null) return;
    const due = refusedToken === undefined ? before : { ...before, expiresAt: 0 };
    let renewed: OAuthTokenSet;
    try {
      renewed = await ensureFreshToken(due);
    } catch {
      // Another tab may have used the refresh token first, and stored what it got for it.
      const stored = store.getStored();
      if (!stored || stored.expiresAt <= before.expiresAt) return;
      renewed = stored;
    }
    // A sign-out during the wait stands, here or in another tab.
    if (renewed !== due && store.get() === before && store.getStored() !== null) store.set(renewed);
  }

  return async (refusedToken) => {
    while (renewal && renewal.refusedToken !== refusedToken) await renewal.done;
    renewal ??= {
      refusedToken,
      done: renew(refusedToken).finally(() => {
        renewal = null;
      }),
    };
    await renewal.done;
    return store.get()?.accessToken ?? "";
  };
}

/** `apiFetch` for a request that is answered with a body, as all of this app's are: only a 204 has none. */
async function fetchBody<T>(cfg: ArchiveConfig, path: string, options?: ApiFetchOptions): Promise<T> {
  return (await apiFetch<T>(cfg, path, options))!;
}

/** Asks the archive with the access token of the moment, and a second time with a new one if it refuses
 *  that. Safe for every method: a refused request did nothing. */
export async function sessionFetch<T>(cfg: SessionConfig, path: string, options?: ApiFetchOptions): Promise<T> {
  const { currentToken } = cfg;
  if (!currentToken) return fetchBody<T>(cfg, path, options);
  const accessToken = await currentToken();
  // Without a token it would go out as an anonymous request, whose answer can be misleading.
  if (!accessToken) throw new ApiError("Not signed in.", 401);
  try {
    return await fetchBody<T>({ ...cfg, accessToken }, path, options);
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401) throw e;
    const renewed = await currentToken(accessToken);
    if (!renewed || renewed === accessToken) throw e;
    return fetchBody<T>({ ...cfg, accessToken: renewed }, path, options);
  }
}
