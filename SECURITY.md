# Security notes

bbqs-uploader is a fully static, backend-free page (see `package.json`'s
description) — there is no server to hold a session, set an `httpOnly`
cookie, or otherwise keep a credential out of client-side JavaScript. Any
credential used to call the DANDI API (the pasted API key before this PR, the
OAuth access/refresh tokens since) has to live somewhere the browser's JS can
read it back out. That constraint doesn't go away; the sections below are
about managing it deliberately instead of by accident.

## The actual risk is XSS, not "clear text storage" by itself

A token sitting in `localStorage`/`sessionStorage` is only exploitable
remotely if an attacker can first get JavaScript to execute on this origin
(XSS) — at which point they could just make authenticated requests directly,
credential theft is a bonus, not the primary damage. So before treating a
"clear text storage of sensitive information" scanner alert as something to
dismiss or work around, actually check whether that precondition holds:

```
grep -rn "innerHTML\|outerHTML\|insertAdjacentHTML" src/
```

For every hit, confirm any _dynamic_ (user-supplied, API-returned, or
otherwise non-literal) string is assigned via `.textContent` (or an
`element.value` type property) rather than concatenated into the HTML string
itself. A fixed, hardcoded template assigned via `innerHTML` is fine — the
risk is interpolating untrusted data into HTML source, not the property name.
As of this writing, both `innerHTML` uses in `src/` (`fileRow.ts` and
`fileTree.ts`) follow this pattern: static skeleton via `innerHTML`, then
`.textContent` for anything dynamic (file names, dandiset titles,
usernames). Keep it that way: this is the property that makes accepting
client-side token storage a reasonable call for this app.
The "What's New" modal is no longer one of them: it comes from
`@brain-bbqs/ui`, whose changelog renderer reads `CHANGELOG.md` into plain
objects and builds the DOM nodes itself (`createElement` and text nodes),
never parsing markup, and sets a link's `href` only for an absolute `https:`
URL.

Also keep an eye on:

- **No third-party runtime scripts.** Nothing in `index.html` loads a CDN
  `<script>` tag. A compromised third-party script is the other realistic way
  a token in storage gets exfiltrated even without a bug in this app's own
  code, so keep it that way.
- **Minimal runtime dependencies.** Currently `@brain-bbqs/utils` (the BBQS
  apps' own shared helpers, published from `brain-bbqs/bbqs-web-components`,
  with no dependencies of its own) and `@brain-bbqs/ember-client` (the shared
  EMBER archive client from the same repository, which depends only on
  `@brain-bbqs/utils` and `spark-md5`). `spark-md5` is no longer a direct
  dependency of the app; it arrives through `@brain-bbqs/ember-client`, which
  uses it for the MD5 and DANDI etag hashing, and still ships in the bundle.
  `@brain-bbqs/ui` (the shared page shell from the same repository, which
  depends only on `@brain-bbqs/utils`) is a runtime dependency too: besides
  its stylesheet, the page takes the theme toggle, the account menu's
  rendering, the human-subjects gate, the dropzone wiring and the "What's
  New" modal from it. None of
  those parse markup (they build nodes and set `.textContent`), and the only
  storage they touch is the theme preference, through `@brain-bbqs/utils`.
  Every added runtime dependency, direct or transitive, is
  something that could be compromised upstream and ship code that reads
  `localStorage`; don't add one without a reason.

## The task force check reads a public list, without our token

`listIncomingDandisets` (from `@brain-bbqs/ember-client`, called by the
dataset picker in `src/main.ts`) offers an "Incoming: " dandiset only if a
member of the data ingest task force co-owns it. On every load of the picker
it reads two things:

- **Who the members are**, from
  [`data-ingest-task-force.json`](https://github.com/brain-bbqs/bbqs-web-components/blob/main/data-ingest-task-force.json)
  on `main` of bbqs-web-components, through `raw.githubusercontent.com`. The
  file is public on purpose, and the request carries **no credentials of
  ours**. It must stay that way: the signed-in user's token is for the archive
  alone. `tests/unit/dandisets.test.ts` pins that, as does the
  package's own suite.
- **Who owns each candidate**, from the archive itself, with the user's token.
  The archive tells an owner who the other owners are, embargoed or not.

The list is data, not code: it is parsed as JSON, its names are only compared
with the owners', and they are never rendered. It can be changed by whoever can
merge to that repository, whose packages this app already runs. If the list or
the owners cannot be read, the check fails closed: the dandiset is not offered,
and if that leaves none, the picker says that the check could not be made.

This is also not a hard access-control boundary even when working correctly:
real upload authorization is still enforced entirely by DANDI's own dandiset
ownership permissions. The check only curates what this app's picker shows; it
grants no capability on its own.

## Handling a "clear text storage" alert on a new credential

1. Run the `innerHTML`/XSS check above. If it turns up a real
   injection point, fix _that_ — it's a bigger problem than where the token
   sits, and no storage choice below fixes it.
2. If it doesn't, decide how much persistence the credential actually needs,
   in order of decreasing exposure:
   - `localStorage` — survives browser restarts. Lowest friction, largest
     exposure window (persists until explicitly cleared or signed out).
   - `sessionStorage` — survives reloads, clears on tab close. Meaningfully
     smaller window than `localStorage`, but scanners (CodeQL included)
     generally flag this the same way — expect to still need step 3.
   - In-memory only (a plain module variable, no Storage API) — cleared on
     any reload/navigation, not just tab close. Removes the flagged sink
     entirely, at the cost of re-authenticating on every page load.
3. If you land on `localStorage` or `sessionStorage`, dismiss the resulting
   alert as an accepted, documented trade-off (link this file) rather than
   trying to "encrypt" the value client-side first — any decryption key
   reachable by this app's own JS is reachable by an attacker's injected JS
   too, so client-side encryption of a client-held secret is not a real
   mitigation, just a false sense of one.

**Precedent:** [PR #16](https://github.com/brain-bbqs/bbqs-uploader/pull/16)
proposed dropping persistence entirely for the pasted API key (in-memory /
re-enter-each-session, option 2's strictest form above) rather than dismissing
its alert. [PR #19](https://github.com/brain-bbqs/bbqs-uploader/pull/19)
replaced that key with OAuth tokens persisted in `localStorage` — decide the
same question for those tokens using the checklist above rather than assuming
the OAuth migration made #16's alert moot; it's the same sink, just renamed.

## OAuth token lifecycle (as of the PR #19 EMBER sign-in flow)

- Where the tokens live: the access/refresh token set is persisted in
  `localStorage` under `bbqs-uploader.settings.v1`, next to the picked
  dandiset id, through `createArchiveSettingsStore` from
  `@brain-bbqs/ember-client` (configured as `settingsStore` in
  `src/lib/settings.ts`). The write itself happens inside that package, which
  carries the `codeql[js/clear-text-storage-of-sensitive-data]` marker for
  this decision; CodeQL does not analyze `node_modules`, so this repo's own
  scan no longer reports the sink, but the accepted trade-off above is the
  same one. The PKCE verifier and state sit in `sessionStorage` under
  `bbqs-uploader.oauth-pkce.v1` only between the redirect out to the archive
  and the redirect back.

- An access token lasts as long as the archive's token response says
  (`expires_in`; its source sets one day). `createCurrentToken()` in
  `src/lib/session.ts` renews it with the `refresh_token` once it has less than
  60s left: before the page lists the datasets or what one of them holds, when
  another dataset is picked, and on every archive request of an upload and of
  its transfer reports; those requests also renew it when the archive refuses
  it. So a batch can outlast an access token, and a signed-in user is prompted
  to sign in again only when the refresh token itself is invalid, the user
  explicitly signed out, or stored settings were cleared.

- A sign-out revokes the refresh token via `/oauth/revoke_token/`, which ends
  the access token too. Revoking only the access token would leave the refresh
  token usable on the `django-oauth-toolkit` version the archive pins (3.2.0).
  It is best effort: without a connection nothing is revoked.

- Each refresh token works once, and using it also ends the access token that
  came with it (`ROTATE_REFRESH_TOKEN`, on by default). So renewals never run
  side by side in one tab, a tab whose refresh token was already used by
  another one takes over the tokens that tab stored, and tokens are written
  only at a sign-in, a renewal or a sign-out: saving the picked dataset keeps
  the stored ones.

- A sign-out in any tab signs out the other ones as well, through the browser's
  `storage` event, and their running uploads stop at the next archive request.
  A sign-out during a renewal wins too: the new tokens are neither stored nor
  used, but they are not revoked either.
