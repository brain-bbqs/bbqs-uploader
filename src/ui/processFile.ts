import { isInterruption, sanitizeFilename, sanitizePath, throwIfInterrupted } from "@brain-bbqs/utils";
import {
  ApiError,
  configProblems,
  diagnoseCors,
  friendlyError,
  type ArchiveConfig,
  type FilePart,
} from "@brain-bbqs/ember-client";
import { createFileRow, type FileRow } from "./fileRow";
import { REMOTE_DIR } from "../lib/remote-listing";
import type { SessionConfig } from "../lib/session";
import type { UploadOutcome } from "../lib/upload-outcome";
import { uploadBlob, findExistingAsset, createOrReplaceAsset, type HashSource } from "../lib/upload-pipeline";
import { UNREADABLE_FILE_MESSAGE, UPLOADER_MESSAGES } from "../lib/errors";

/** A background hash already started (or completed) for a file — see `startHashing` in main.ts. */
export interface HashJob extends HashSource {
  parts: FilePart[];
  promise: Promise<string>;
}

let fileCounter = 0;

/** Adds a row to the file list with its computed archive path, ready for a later batch upload. */
export function queueFileRow(
  container: HTMLUListElement,
  file: File,
  relativeDir: string,
  withCheckbox = false,
): { row: FileRow; path: string } {
  const id = `file-${fileCounter++}`;
  const prefix = [REMOTE_DIR, ...relativeDir.split("/").filter(Boolean)].join("/");
  const path = sanitizePath(prefix, sanitizeFilename(file.name));
  const row = createFileRow(container, file, id, path, withCheckbox);
  return { row, path };
}

export async function uploadFile(
  row: FileRow,
  file: File,
  path: string,
  cfg: SessionConfig,
  activeUploads: Set<AbortController>,
  hashJob: HashJob,
  // Reports bytes uploaded so far for this file (0..file.size), for an aggregate progress bar.
  onUploadProgress?: (bytesDone: number) => void,
): Promise<UploadOutcome> {
  const problems = configProblems(cfg);
  if (problems.length) {
    row.setBadge("Blocked", "err");
    row.setStatus(problems.join(" "), "err");
    onUploadProgress?.(file.size);
    return "blocked";
  }

  const abort = new AbortController();
  activeUploads.add(abort);

  try {
    // --- 1. Checksum — already started (or finished) in the background -----
    const etag = await hashJob.promise;
    row.setProgress(0);

    // --- 2. Existing-asset lookup -----------------------------------------
    // A path match alone says nothing about content, so it never skips the upload;
    // it only tells asset registration to replace (PUT) instead of create (POST).
    // Content dedup stays server-side: uploadBlob's digest check reuses the
    // existing blob without re-transferring bytes when the content is already known.
    row.setBadge("Uploading", "upload");
    const existing = await findExistingAsset(cfg, path);
    // Without this, a file cancelled during the lookup would still open an upload on the archive.
    throwIfInterrupted(abort.signal);

    // --- 3. Blob upload --------------------------------------------------
    const blobId = await uploadBlob(
      cfg,
      file,
      etag,
      hashJob.parts,
      (f) => {
        row.setProgress(f);
        row.setStatus(`${(f * 100).toFixed(0)}%`);
        onUploadProgress?.(f * file.size);
      },
      abort.signal,
      hashJob,
    );

    // --- 4. Asset registration -------------------------------------------
    // An edit made since the file was read would count as older than this upload in every later comparison. A
    // drive that is gone by now does no harm: the archive has all of the file.
    if ((await readError(file)) === "NotReadableError") throw new Error(UNREADABLE_FILE_MESSAGE);
    // The requests around the parts are not aborted, so a Cancel during one of them has to take effect
    // here: the file must not appear in the dataset after it.
    throwIfInterrupted(abort.signal);
    await createOrReplaceAsset(cfg, path, blobId, existing?.asset_id ?? null, file.type || undefined);

    if (existing) {
      row.setBadge("Replaced", "ok");
      row.setStatus(blobId === existing.blob ? "matched existing content" : "content updated", "ok");
    } else {
      row.setBadge("Done", "ok");
      row.setStatus("", "ok");
    }
    row.setProgress(1, true);
    onUploadProgress?.(file.size);
    return existing ? "replaced" : "done";
  } catch (e) {
    // The second check catches a scan cancelled via "Cancel all" before this upload's own controller
    // existed (hashJob.promise rejects with an interruption when awaited above).
    if (abort.signal.aborted || isInterruption(e)) {
      // Bytes stay uncredited here (unlike the error path below): crediting a cancelled file's
      // remaining bytes would jump the summary bar straight to "done" instead of freezing where
      // the cancel actually landed. `stopped` in progress-rate.ts still stops the rate/ETA from
      // climbing once nothing is left in flight.
      row.setBadge("Cancelled", "warn");
      return "cancelled";
    }
    // One part that failed for good fails the file, but its other parts would go on being sent, out
    // of reach for Cancel and Reset once the controller is dropped below.
    abort.abort();
    onUploadProgress?.(file.size);
    console.error(e);
    await showFileError(e, row, file, cfg);
    return "error";
  } finally {
    activeUploads.delete(abort);
  }
}

// Chromium no longer reads a chosen file once it changed on the drive ("NotReadableError") or while it is gone
// ("NotFoundError"). By their source code, Safari says "NotFoundError" for both, and Firefox reads on after a
// change. What fails because of that, like a scan, a request or the archive's check, does not say so itself.
async function readError(file: File): Promise<string | null> {
  try {
    await file.slice(0, 1).arrayBuffer();
    return null;
  } catch (e) {
    return (e as DOMException).name;
  }
}

/** Marks a row as failed and says why; with `cfg`, also what keeps the archive out of reach. */
export async function showFileError(e: unknown, row: FileRow, file: File, cfg?: ArchiveConfig): Promise<void> {
  row.setBadge("Error", "err");
  if (await readError(file)) {
    row.setStatus(UNREADABLE_FILE_MESSAGE, "err");
    return;
  }
  let msg = friendlyError(e, UPLOADER_MESSAGES);
  if (cfg && e instanceof ApiError && e.status === 0) {
    try {
      msg += ` ${await diagnoseCors(cfg)}`;
    } catch {
      /* diagnosis is best-effort */
    }
  }
  row.setStatus(msg, "err");
}
