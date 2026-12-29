# Live Testing

## Live test injections

| URL                                     | What it should look like                                                | Try it                                                                      |
| --------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| `?test&num_datasets=0`                  | No-datasets-found message                                               | [Open](https://upload.brain-bbqs.org/?test&num_datasets=0)                  |
| `?test&num_datasets=1`                  | Single dataset, shown as plain text with an archive link                | [Open](https://upload.brain-bbqs.org/?test&num_datasets=1)                  |
| `?test&num_datasets=2`                  | Dropdown with 2 fake datasets                                           | [Open](https://upload.brain-bbqs.org/?test&num_datasets=2)                  |
| `?test&num_datasets=0&embargoed=false`  | Same no-datasets-found message; `embargoed` is ignored with no dataset  | [Open](https://upload.brain-bbqs.org/?test&num_datasets=0&embargoed=false)  |
| `?test&num_datasets=1&embargoed=false`  | Single dataset that isn't embargoed: error card, upload button disabled | [Open](https://upload.brain-bbqs.org/?test&num_datasets=1&embargoed=false)  |
| `?test&num_datasets=2&embargoed=false`  | Dropdown of 2 fake datasets, neither embargoed: same error card/disable | [Open](https://upload.brain-bbqs.org/?test&num_datasets=2&embargoed=false)  |
| `?test&num_datasets=1&human_subjects`   | Single dataset flagged as human subjects: warning banner, upload gated  | [Open](https://upload.brain-bbqs.org/?test&num_datasets=1&human_subjects)   |
| `?test&mock_upload=25`                  | A nested batch of 25 fake files, scanning then uploading                | [Open](https://upload.brain-bbqs.org/?test&mock_upload=25)                  |
| `?test&mock_upload=25&remote_listing=8` | Same, with 8 files faked as already on the archive (two that differ)    | [Open](https://upload.brain-bbqs.org/?test&mock_upload=25&remote_listing=8) |
| `?test&mock_upload=25&remote_listing=0` | Staged files against an empty dataset: "Nothing uploaded yet" banner    | [Open](https://upload.brain-bbqs.org/?test&mock_upload=25&remote_listing=0) |
| `?test&mock_upload=25&slow_transfer`    | The mock batch, uploading for longer, with a made-up slow-transfer hint | [Open](https://upload.brain-bbqs.org/?test&mock_upload=25&slow_transfer)    |
| `?test&mock_upload=25&long_upload`      | The mock batch with a made-up note about the hours left                 | [Open](https://upload.brain-bbqs.org/?test&mock_upload=25&long_upload)      |
| `?test&mock_upload=25&stalled_upload`   | The mock batch, scanned and then stuck at 0% with the stall message     | [Open](https://upload.brain-bbqs.org/?test&mock_upload=25&stalled_upload)   |
| `?test&mock_upload=25&failed_files`     | The mock batch, in which two files fail, with the message at its end    | [Open](https://upload.brain-bbqs.org/?test&mock_upload=25&failed_files)     |
| `?test&remote_listing=12`               | Read-only "Load from EMBER" browse of 12 fake archive files             | [Open](https://upload.brain-bbqs.org/?test&remote_listing=12)               |
| `?test&remote_listing=0`                | Read-only browse of an empty dataset ("currently empty" banner)         | [Open](https://upload.brain-bbqs.org/?test&remote_listing=0)                |
| `?test&signed_out`                      | The page as a signed-out visitor sees it, regardless of your real state | [Open](https://upload.brain-bbqs.org/?test&signed_out)                      |
| `?test&freeze_scan`                     | Every staged file hangs mid-scan once "Upload" is clicked               | [Open](https://upload.brain-bbqs.org/?test&freeze_scan)                     |

`?test` alone (without one of the above) is a no-op that never changes anything by itself.
`src/lib/test-overrides.ts` reads the parameters.

Fake datasets use negative identifiers (e.g. `-000001`) so they're never mistaken for real ones.
Sign-in state is untouched and nothing is written to `localStorage`, so all of the above are safe to try at any time, whether or not you're actually signed in.

`num_datasets` fakes are embargoed (uploadable) by default; add `&embargoed=false` to preview the blocked state instead, on either `num_datasets=1` (single dataset text) or `num_datasets=2`+ (dropdown).

Adding `&human_subjects` to any `num_datasets` injection marks every fake dataset as containing human-subjects data (in real usage: the draft's description containing the exact phrase `CONTAINS HUMAN SUBJECTS`), so the red warning banner appears below the "Tips for faster uploads" link, and the dropzone stays hidden and the upload button disabled until "I confirm" is clicked.

`mock_upload=N` stages `N` fake files (10 MB-100 GB each) nested randomly across folders, ready for the include/exclude tree; clicking "Upload" animates the Scanning bar and then the Uploading bar.
No bytes are read, hashed, or sent anywhere.
While it's active, every file (including a genuinely dropped one) runs through the same simulated timers, so don't combine this with a real upload.

Adding `&slow_transfer` to `mock_upload=N` shows the hint about a slow upload while the mock files upload, and sends them at the speed that the hint states, so they take hours. Nothing is measured: the speed and the cause are made up. The plain form blames the connection, `&slow_transfer=unclear` leaves the cause open, and `&slow_transfer=drive` shows the hint about a slow drive during a scan at that speed instead. It has no effect without `mock_upload`.

In real usage the hint follows the speed over the last minute. A slow upload can come from the drive as well as the connection, because the browser reads a file while it sends it. So the hint blames the connection only when the scan is over, and read the files at least three times as fast as the upload sent them in a full minute without it; otherwise it leaves the cause open. The upload also slows down a scan that runs next to it, so the hint blames the drive for a slow scan only while the scan takes longer than the upload. While the upload takes longer, the hint is about the upload if that is slow. If it is not, the hint leaves the cause open when the two together read less than USB 2.0 can carry (60 MB/s), and says nothing when they read more. How long the upload takes is not known until a file of 100 MB or more has been sent for a minute; before that, the hint blames the drive when the two together read less than 60 MB/s. `SLOW_TRANSFER` in `src/lib/slow-transfer.ts` holds every limit it depends on.

Adding `&long_upload` or `&stalled_upload` to `mock_upload=N` previews the two messages about uploads that take hours. The first sends the mock files at 15 MB/s and shows the time left at that speed; with only a few small files that can be under an hour, and then there is no note. `&slow_transfer` includes it, because a slow upload usually shows both. In real usage the note asks to keep the tab open and the computer awake while more than an hour is left. The time is the longest of three: that of the scan, that of the whole upload at the recent speed of the files of 100 MB and more, and that of the smaller files. Those take time for the requests of each file as well as for its bytes, so what both took lately is applied to the number and the size of the files that are left. The time is a minimum ("At least") until files of the kind that makes up most of what is left have been sent for a minute, or any files if those are under 300 KB. See `src/lib/time-left.ts`. The stall message replaces both the slow hint and the note, once a file still has parts to send and nothing has been sent for two minutes. `LONG_UPLOAD` in `src/lib/long-upload.ts` holds the limits.

Adding `&failed_files` to `mock_upload=N` lets the first two mock files that are sent fail, to preview the message that a batch with failures ends with. In real usage it counts every file that was not uploaded, cancelled ones included and empty ones not, but appears only when at least one failed or was blocked, and once nothing runs any more. After a switch to another dataset it also counts the files of an upload to the former one, unless the new one has them already, and then appears without a failure as well. To preview that, use `&num_datasets=2` in place of `&failed_files`, upload, and select the other dataset. Its button opens the folder picker and keeps the list until a folder is chosen. For the same folder it then keeps the ignore patterns and the deselected files, and the "already on EMBER" check deselects what the archive already has.

`remote_listing=N` fabricates the archive's `sourcedata/raw/` contents instead of asking EMBER. With staged files (combined with `mock_upload=N` or a genuinely picked folder), it drives the "already on EMBER" diff: the first `N` staged files (by path) are reported as already uploaded, with the first of them at a different size and the second uploaded long ago, so one row shows "Changed" and one "Newer date" (both stay selected for replacement) while the rest show "Uploaded" (and start deselected); `remote_listing=0` previews the nothing-uploaded-yet banner. With nothing staged, it instead auto-opens the read-only "Load from EMBER" browse over `N` fabricated archive files (add `num_datasets=1` to also preview the button in the Dataset card that triggers it for real).

`signed_out` forces every auth-dependent render (the header's sign-in control, the Dataset card, upload blocking) to behave as if signed out, without ever touching `oauthTokens` or `localStorage`, so it also works while genuinely signed in.

`freeze_scan` gives every staged file a scan that never finishes once "Upload" is clicked (scanning starts at "Upload", not on drop): the "Scanning" badge, Cancel button, and 0% summary figures hold still indefinitely (a real scan of a small file finishes in milliseconds, too fast to look at or screenshot). "Cancel all" still cancels the frozen scans. The Chromatic file-queued snapshot uses this to capture the mid-scan state deterministically.

## Expected console noise when re-uploading

Re-uploading content the archive already has (routine when re-testing with the same assets) prints lines like this in the DevTools console:

```
POST https://api-dandi.emberarchive.org/api/uploads/initialize/ 409 (Conflict)
```

Nothing is wrong. The 409 is the server's dedup fast-path working as intended: a blob with the same digest already exists, so the uploader reuses it and re-transfers zero bytes (the row reads "Replaced / matched existing content" if the file at that path had it). If the digest comes from an earlier scan, it reads the whole file again first, since the file may have changed. The app catches and handles the response without logging anything itself; the console line comes from the browser, which reports every non-2xx network response and gives pages no way to suppress that (a proposal to add one, [whatwg/fetch#1815](https://github.com/whatwg/fetch/issues/1815), was declined). It also fires in real usage, not just testing: re-dropping a folder after a partial failure or closing the tab mid-batch recovers through this exact path. The same 409 for `/uploads/<id>/validate/` comes from identical files that are uploaded at the same time: the archive adds the content of the fastest one, and the uploader links the others to it.

Please don't "fix" the noise with a `POST /blobs/digest/` existence pre-check. That was tried and reverted: it trades the 409 (only on re-uploads) for a logged 404 on every genuinely new upload (the common case), and the check-then-initialize sequence is racy. The official dandi-cli dropped the identical pre-check for the same reason ([dandi/dandi-cli#494](https://github.com/dandi/dandi-cli/issues/494)) and instead treats the 409 as its success path. The only real fix is server-side (returning a non-4xx for the dedup case), tracked upstream in [dandi/dandi-archive#1813](https://github.com/dandi/dandi-archive/issues/1813).

To hide the lines while testing: in Chrome, tick "Hide network" in the Console panel's settings (gear icon), or use a negative filter like `-url:emberarchive.org`; in Firefox, 4xx network lines are controlled by the "Errors" filter button, and the filter box supports negation (e.g. `-409`).
