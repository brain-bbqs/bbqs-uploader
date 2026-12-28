import { bytesPerSecToMBps } from "@brain-bbqs/utils";
import { computeDandiEtag, planParts } from "./etag";
import { REMOTE_PREFIX, TRANSFER_REPORT_DIR } from "./remote-listing";
import type { SessionConfig } from "./session";
import type { UploadOutcome } from "./upload-outcome";
import { uploadBlob, findExistingAsset, createOrReplaceAsset } from "./upload-pipeline";

// The shape below must stay in sync with public/schemas/transfer-report.v1.schema.json, kept
// alongside as an external, language-agnostic contract for anything reading these files back out
// of sourcedata/raw/.transfer/ (this TS interface has no runtime presence in the uploaded JSON).

// Not run through sanitizePath: that function strips leading dots from path segments (they read
// as accidental "trim this" punctuation on a user-supplied filename), which would turn our
// intentionally-hidden ".transfer" directory into a plain "transfer" one. This path is fully
// under our control, not derived from a dropped file, so it skips that sanitization entirely.
//
// The filename is keyed on when the batch started, which stays fixed while it runs: every report on
// one "Upload" batch replaces the one before it, and each batch still gets a file of its own.
function reportPath(batchStartedAt: string): string {
  return `${REMOTE_PREFIX}${TRANSFER_REPORT_DIR}/transfer-${batchStartedAt.replace(/[:.]/g, "-")}.json`;
}

export interface PhaseStats {
  startedAt: string;
  completedAt: string;
  MBps: number;
}

/** When a file's checksum or upload began: the wall-clock time to report, and a clock to time it by. */
export interface PhaseStart {
  at: string;
  ms: number;
}

export function startPhase(): PhaseStart {
  return { at: new Date().toISOString(), ms: performance.now() };
}

/** The rate at which a phase handled `bytes` between `start` and now. */
export function phaseStats(start: PhaseStart, bytes: number): PhaseStats {
  const durationSec = (performance.now() - start.ms) / 1000;
  return {
    startedAt: start.at,
    completedAt: new Date().toISOString(),
    MBps: durationSec > 0 ? bytesPerSecToMBps(bytes / durationSec) : 0,
  };
}

export interface FileTransferStats {
  path: string;
  sizeBytes: number;
  // null (rather than omitted) when no chunk/byte of this phase was ever processed (e.g. a
  // checksum or upload cancelled before its first progress tick, or an upload never attempted
  // because it was blocked, or with nothing to send because the archive already had the content),
  // and for a checksum still being computed when the report was written.
  // A cancellation with partial progress still records the rate it achieved up to that point, and
  // so does an upload that is still running.
  checksum: PhaseStats | null;
  upload: PhaseStats | null;
  // "pending" until the file settles, so it also covers one still being scanned or uploaded when
  // the report was written.
  status: UploadOutcome | "pending";
}

// Bump whenever the shape changes, and add the new version to the schema's list alongside it, so a
// reader can tell historical report instances apart. A major bump (a breaking change) gets a `.v2.`
// file with its own `$id` next to the `.v1.` one, which stays published for the reports written with
// it. Not tied to the app's own version, which is in `appVersion`.
export const TRANSFER_REPORT_SCHEMA_VERSION = "1.1.0";

export interface TransferReport {
  schemaVersion: typeof TRANSFER_REPORT_SCHEMA_VERSION;
  // Of the page that wrote the report. A tab keeps the version it was opened with, so this can be an
  // older one than was online at the time.
  appVersion: string;
  dandisetId: string;
  sessionStartedAt: string;
  updatedAt: string;
  summary: {
    totalBytes: number;
    hashMBps: number;
    uploadMBps: number;
    filesTotal: number;
    filesDone: number;
    filesErrored: number;
  };
  files: FileTransferStats[];
}

/**
 * Uploads a JSON snapshot of this session's transfer stats to a timestamped hidden path (one
 * file per "Upload" batch, replaced in place by each later report on the same batch), using the
 * same checksum/multipart-upload pipeline as any other asset — it's just a small in-memory file
 * instead of a dropped one. It's a performance record, not a manifest of what was uploaded
 * (DANDI's own asset listing already covers that).
 */
export async function uploadTransferReport(
  cfg: SessionConfig,
  report: TransferReport,
  batchStartedAt: string,
): Promise<void> {
  const path = reportPath(batchStartedAt);
  const file = new File([JSON.stringify(report, null, 2)], path.split("/").pop()!, {
    type: "application/json",
  });
  const parts = planParts(file.size);
  const etag = await computeDandiEtag(file, parts);

  const existing = await findExistingAsset(cfg, path);
  const { blobId } = await uploadBlob(cfg, file, etag, parts, () => {});
  await createOrReplaceAsset(cfg, path, blobId, existing?.asset_id ?? null, file.type);
}
