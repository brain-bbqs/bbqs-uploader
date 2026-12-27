import "./style.css";
import { bytesPerSecToMBps, errorMessage, friendlyEta, humanSize } from "@brain-bbqs/utils";
import {
  bindAccountMenu,
  createHumanSubjectsGate,
  initThemeToggle,
  initWhatsNew,
  refreshIdentity,
  renderAuthState,
  renderVersion,
} from "@brain-bbqs/ui";
import {
  configProblems,
  containsHumanSubjects,
  fetchArchiveUser,
  fetchDraftMetadata,
  listIncomingDandisets,
  resolveConfig,
  type ArchiveConfig,
  type FilePart,
  type IncomingDandiset,
  type OAuthTokenSet,
  type StoredArchiveSettings,
} from "@brain-bbqs/ember-client";
import { getElements } from "./ui/elements";
import { initDropzone, type AcceptedFolder } from "./ui/dropzone";
import { queueFileRow, showFileError, uploadFile, type UploadOutcome, type HashJob } from "./ui/processFile";
import { createSelectionModel, type SelectionFile } from "./lib/selection";
import { isHiddenBrowseDir, listRemoteFiles, REMOTE_PREFIX } from "./lib/remote-listing";
import {
  phaseStats,
  startPhase,
  uploadTransferReport,
  TRANSFER_REPORT_SCHEMA_VERSION,
  type FileTransferStats,
  type PhaseStart,
  type PhaseStats,
  type TransferReport,
} from "./lib/transfer-report";
import { startBatchReporter, type BatchReporter } from "./lib/batch-reporter";
import {
  clearSeeAll,
  renderFileTree,
  setRevealCount,
  yieldToMain,
  DEFAULT_REVEAL_COUNT,
  type DirRowEls,
} from "./ui/fileTree";
import { createHashPool } from "./lib/etag-worker";
import { openChecksumCache, checksumCacheKey } from "./lib/checksum-cache";
import { planParts } from "./lib/etag";
import { runUploads, sortForScan } from "./lib/batch-order";
import { createLongUploadNote, createStallWatch } from "./lib/long-upload";
import { createTimeLeftEstimate, type TimeLeft } from "./lib/time-left";
import {
  createSlowTransferMonitor,
  slowTransferMessage,
  type PhaseProgress,
  type SlowTransfer,
  type TransferSide,
} from "./lib/slow-transfer";
import { createCurrentToken, type SessionConfig } from "./lib/session";
import { settingsStore, STORAGE_KEY, THEME_KEY } from "./lib/settings";
import { startLogin, handleRedirectCallback, revokeToken } from "./lib/oauth";
import { generateMockDroppedFiles, mockPhaseDurationMs, simulateProgress } from "./lib/mockUpload";
import type { FileRow } from "./ui/fileRow";
import type { DroppedFile } from "./lib/fileTree";
import changelog from "../CHANGELOG.md?raw";
import emberLogoUrl from "./assets/ember-logo.png";

declare const __APP_VERSION__: string;

// Hashing runs on a pool of FILE_CONCURRENCY generic part-hashing workers (real OS threads), one
// per CPU-core "lane". Every file's parts feed the same pool, so a lone large file fans out
// across all cores instead of serializing on one worker, while the worker count stays bounded no
// matter how many files are in flight. Workers are spawned lazily, not eagerly at page load.
const FILE_CONCURRENCY = Math.max(1, Math.min(navigator.hardwareConcurrency || 4, 8));
// Part digests persist in IndexedDB across reloads and re-drops, so re-adding an unchanged file
// skips re-hashing it (stores only file names/paths and MD5 digests — see SECURITY.md).
const checksumCache = openChecksumCache();
const hashPool = createHashPool(FILE_CONCURRENCY, checksumCache);

const els = getElements();
const activeUploads = new Set<AbortController>();
const activeHashes = new Set<AbortController>();
// Files that are scanned and wait for their turn to be sent, with their rows. "Cancel" has to end
// these too, and they are in neither set above.
const waitingUploads = new Map<File, FileRow>();
// Which of the added files are included for upload (checkboxes, ignore patterns, and the diff
// against what's already on the archive). "Upload" consumes the currently selected files as a
// batch; anything left deselected can still be selected and uploaded in a later batch.
const selection = createSelectionModel();
const rowByFile = new Map<File, FileRow>();
// Each rendered folder row's checkbox + size label, for tri-state/rollup refreshes.
const dirEls = new Map<string, DirRowEls>();
// Files in the tree right now (drives the reveal slider's range); distinct from
// totalFiles below, which only counts files handed to an upload batch and feeds the progress
// summary now that hashing starts at "Upload" rather than on drop.
let addedFiles = 0;
// The files past their own hash job (i.e. actually transferring bytes right now), as opposed
// to `uploadBatchActive()`, which is true for the whole batch from the moment "Upload" is clicked.
// A batch can have plenty of large files still to be scanned while only a couple of small ones have
// started transferring; using the batch-wide flag as the rate tracker's "is anything active"
// signal would treat that lull as real (near-zero) throughput and decay the ETA toward
// nonsense instead of freezing it the way a genuine stall does (see `stopped` in renderPhaseBar).
const uploadingFiles = new Set<File>();
// Bumped by every Reset. Files a running batch had in flight still settle after one, when everything
// above and below may already belong to the next batch, so a batch checks this before it acts. So does
// a folder that is still being drawn (see addFiles).
let resetSeq = 0;
// Set once at startup by "?test&mock_upload=N" (see readTestMockUploadCount()); while true, every
// file — mock or genuinely dropped — is scanned/uploaded by the simulated timers below instead of
// the real hash pool and network, since this mode exists purely to showcase the UI. Not meant to
// be combined with a real upload.
let mockMode = false;

// True while any upload batch is running; several can overlap, see `activeReporters`. A batch that
// only has its last report left to send is over.
function uploadBatchActive(): boolean {
  return activeReporters.size > 0;
}

// "Cancel all" is offered whenever there's background work to stop: an upload batch in progress,
// or files still hashing.
function updateCancelAllVisibility(): void {
  els.cancelAllBtn.hidden = !uploadBatchActive() && activeHashes.size === 0;
}

// Hashing starts when "Upload" is clicked, for the selected files only — scanning a large folder
// the user intends to mostly exclude shouldn't cost hours of disk reads up front.
const hashJobs = new Map<File, HashJob>();

// Per-file checksum/upload timing, snapshotted into a transfer-<timestamp>.json report asset
// (see buildTransferReport) while an "Upload" batch runs and once more when it ends. Persists
// across multiple Upload clicks in the same session, same as the cumulative byte counters below.
const fileStats = new Map<File, FileTransferStats>();
// When each upload still in flight began, so that a report written meanwhile can give its rate.
const uploadStarts = new Map<File, PhaseStart>();
// One per running batch. There can be several: files left out of one batch can be selected and
// uploaded while it is still going.
const activeReporters = new Set<BatchReporter>();
let sessionStartedAt: string | null = null;
// The dataset that each file of an upload was for.
const sentTo = new Map<File, string>();

// Shared scaffolding for the real and mock hashing paths: the "Scanning" badge, cancel
// bookkeeping, and settle handling around whatever `start` actually runs. A batch registers all of
// its files at once, so `start` says when the turn of this one has come.
function registerHashJob(
  file: File,
  row: FileRow,
  parts: FilePart[],
  start: (signal: AbortSignal, onStart: () => void) => Promise<string>,
): HashJob {
  ensureTicker();
  row.setBadge("Waiting", "mute");
  const abort = new AbortController();
  activeHashes.add(abort);
  updateCancelAllVisibility();
  let checksumStart: PhaseStart | null = null;
  const promise = start(abort.signal, () => {
    row.setBadge("Scanning", "scan");
    checksumStart = startPhase();
  });
  // Goes by what was really read: a saved checksum spares all but one part, and a cancelled or failed
  // scan stops halfway. The report's checksum field stays null (its initial value) without any of it.
  const recordChecksum = () => {
    const stats = fileStats.get(file);
    const bytesRead = readBytes.get(file) ?? 0;
    if (stats && checksumStart && bytesRead > 0) stats.checksum = phaseStats(checksumStart, bytesRead);
  };
  promise
    .then(() => {
      // Skip bookkeeping for a file resetUploader() already forgot about (Reset clicked mid-scan).
      if (!hashJobs.has(file)) return;
      waitingUploads.set(file, row);
      hashedFiles++;
      reportHashBytes(file, file.size, false);
      row.setBadge("Scanned", "mute");
      recordChecksum();
    })
    .catch((e: unknown) => {
      // Surfaced again (and handled) once uploadFile awaits this same promise; a cancelled scan
      // keeps its badge so the row doesn't silently look untouched. Its bytes are deliberately
      // left uncredited (unlike the success path above): crediting them would jump the summary
      // bar straight to "done" instead of freezing where the cancel actually landed. See
      // renderPhaseBar's `stopped` handling for how the rate/ETA still stop climbing once nothing
      // is left in flight.
      if (e instanceof DOMException && e.name === "AbortError") {
        row.setBadge("Cancelled", "warn");
      } else {
        // Its upload will report the same, but only when its turn comes, which can take hours.
        void showFileError(e, row, file);
      }
      if (hashJobs.has(file)) {
        hashBytesGivenUp += file.size - (lastHashBytes.get(file) ?? 0);
        // It will not be sent either, and the upload queue may only get to it much later.
        uploadBytesGivenUp += file.size;
        timeLeftEstimate.add(file.size, -1);
      }
      recordChecksum();
    })
    .finally(() => {
      row.setProgress(0);
      activeHashes.delete(abort);
      updateCancelAllVisibility();
    });
  const job: HashJob = { parts, promise };
  hashJobs.set(file, job);
  return job;
}

// Debug-only escape hatch that pins every scan at its just-started state: "?test&freeze_scan"
// hands each file of a batch a hash job that never settles (it still rejects on "Cancel all"), so
// the "Scanning" badge, Cancel button, and 0% summary figures hold still indefinitely. The
// Chromatic file-queued snapshot relies on this: a real scan of a tiny file finishes in
// milliseconds, racing the end-of-test capture between the mid-scan and scan-finished states —
// see docs/README.md.
function readTestFreezeScanOverride(): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.has("test") && params.has("freeze_scan");
}
const freezeScan = readTestFreezeScanOverride();

function startFrozenHashing(file: File, row: FileRow): HashJob {
  return registerHashJob(
    file,
    row,
    [],
    (signal, onStart) =>
      new Promise<string>((_, reject) => {
        onStart();
        signal.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
      }),
  );
}

function startHashing(file: File, row: FileRow, relativePath: string): HashJob {
  if (freezeScan) return startFrozenHashing(file, row);
  if (mockMode) return startMockHashing(file, row);
  // planParts() throws synchronously for files it can't plan (e.g. empty files, which DANDI
  // rejects). Since startHashing runs inside startUpload()'s loop over the batch, an uncaught
  // throw here would end that loop with the batch already taken out of the selection, and none
  // of its files would be uploaded. Routing it through registerHashJob instead turns it into an
  // ordinary rejected hash promise, so it shows as a normal "Error" row, the same as any other hash
  // failure.
  let parts: FilePart[];
  try {
    parts = planParts(file.size);
  } catch (e) {
    const error = e instanceof Error ? e : new Error(String(e));
    return registerHashJob(file, row, [], () => Promise.reject(error));
  }
  return registerHashJob(file, row, parts, (signal, onStart) =>
    hashPool.hash(
      file,
      parts,
      (f, wasRead) => {
        row.setProgress(f * 0.999);
        reportHashBytes(file, f * file.size, wasRead);
      },
      signal,
      checksumCacheKey({ relativePath, name: file.name, size: file.size, lastModified: file.lastModified }),
      onStart,
    ),
  );
}

// Mock counterpart to startHashing(): animates the "Scanning" phase for a fake (or, in mock mode,
// a genuinely dropped) file instead of running it through the real hash pool.
function startMockHashing(file: File, row: FileRow): HashJob {
  return registerHashJob(file, row, [], async (signal, onStart) => {
    onStart();
    await simulateProgress(file.size, mockDurationMs(file, "drive"), signal, (bytesDone) => {
      row.setProgress(Math.min(0.999, file.size > 0 ? bytesDone / file.size : 1));
      reportHashBytes(file, bytesDone, false);
    });
    return "mock-etag";
  });
}

// Debug-only escape hatch for looking at the slow-transfer hint: "?test&mock_upload=N&slow_transfer"
// shows it for as long as the mock files upload, and gives those more time than usual. Nothing is
// measured: the speed is made up, and the value picks the message ("connection", the default,
// "unclear", or "drive", which shows it during the scan instead). No effect on a real upload; see
// docs/README.md.
function readTestSlowTransferOverride(): SlowTransfer | null {
  const params = new URLSearchParams(window.location.search);
  if (!params.has("test") || !params.has("slow_transfer")) return null;
  const cause = params.get("slow_transfer");
  if (cause === "drive") return { side: "drive", bytesPerSec: 30 * 1024 * 1024, driveRuledOut: false };
  return { side: "network", bytesPerSec: 4 * 1024 * 1024, driveRuledOut: cause !== "unclear" };
}
const slowTransferPreview = readTestSlowTransferOverride();

// Debug-only escape hatches for the two messages about long uploads. "?test&mock_upload=N&long_upload"
// sends the mock files at a made-up speed that takes hours and shows the note that goes with it, as
// "slow_transfer" does too. "?test&mock_upload=N&stalled_upload" keeps the mock uploads at 0% and
// shows the stall at once. No effect on a real upload; see docs/README.md.
function hasTestFlag(name: string): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.has("test") && params.has(name);
}
const stalledUploadPreview = hasTestFlag("stalled_upload");
// "?test&mock_upload=N&failed_files" lets the first two mock files that are sent fail, for the message
// at the end of such a batch.
let mockFailuresLeft = hasTestFlag("failed_files") ? 2 : 0;
/** The phase that a preview slows down, and how fast that one runs. */
const pacedPreview: { side: TransferSide; bytesPerSec: number } | null =
  slowTransferPreview ?? (hasTestFlag("long_upload") ? { side: "network", bytesPerSec: 15 * 1024 * 1024 } : null);

function mockDurationMs(file: File, side: TransferSide): number {
  if (side === "network" && stalledUploadPreview) return Infinity;
  if (pacedPreview?.side !== side) return mockPhaseDurationMs(file.size);
  // The files that are sent at the same time share the speed; every mock scan runs at once.
  const sharedBy = side === "drive" ? totalFiles : Math.min(totalFiles, FILE_CONCURRENCY);
  return (file.size * sharedBy * 1000) / pacedPreview.bytesPerSec;
}

// Mock counterpart to uploadFile(): animates the "Uploading" phase instead of hitting the real
// API, finishing as "Done" unless cancelled or made to fail by "failed_files".
async function mockUploadFile(
  row: FileRow,
  file: File,
  hashJob: HashJob,
  onUploadProgress?: (bytesDone: number) => void,
): Promise<UploadOutcome> {
  const abort = new AbortController();
  activeUploads.add(abort);
  try {
    await hashJob.promise;
    row.setProgress(0);
    row.setBadge("Uploading", "upload");
    await simulateProgress(file.size, mockDurationMs(file, "network"), abort.signal, (bytesDone) => {
      const fraction = file.size > 0 ? bytesDone / file.size : 1;
      row.setProgress(fraction);
      row.setStatus(`${(fraction * 100).toFixed(0)}%`);
      onUploadProgress?.(bytesDone);
    });
    if (mockFailuresLeft > 0) {
      mockFailuresLeft--;
      throw new Error("This failure is made up.");
    }
    row.setBadge("Done", "ok");
    row.setStatus("", "ok");
    row.setProgress(1, true);
    onUploadProgress?.(file.size);
    return "done";
  } catch (e) {
    if (abort.signal.aborted || (e instanceof DOMException && e.name === "AbortError")) {
      // Bytes stay uncredited here, same as the real uploadFile() — see its catch block.
      row.setBadge("Cancelled", "warn");
      return "cancelled";
    }
    onUploadProgress?.(file.size);
    row.setBadge("Error", "err");
    row.setStatus(errorMessage(e), "err");
    return "error";
  } finally {
    activeUploads.delete(abort);
  }
}

// Cumulative progress tracker covering every file handed to an upload batch this session (across
// all "Upload" clicks), so the summary stays meaningful when a folder is uploaded in several batches.
let totalBytes = 0;
let hashDoneBytes = 0;
let uploadDoneBytes = 0;
// What a cancelled file or a failed scan left undone. It stays part of totalBytes, since the bars
// freeze where a cancel landed, but it is no longer work that is left.
let hashBytesGivenUp = 0;
let uploadBytesGivenUp = 0;
let hashedFiles = 0;
let totalFiles = 0;
const counts: Record<UploadOutcome, number> = { done: 0, replaced: 0, error: 0, cancelled: 0, blocked: 0 };
const lastHashBytes = new Map<File, number>();
// How much of each file its scan really read. What a saved checksum spares counts as done above, but not here.
const readBytes = new Map<File, number>();
const lastUploadBytes = new Map<File, number>();
let tickerRunning = false;

function ensureTicker(): void {
  if (tickerRunning) return;
  tickerRunning = true;
  window.setInterval(updateProgressSummary, 500);
}

// The "Speed" chips show an exponential moving average over roughly the last RATE_WINDOW_SEC of
// samples rather than the lifetime average: the lifetime figure keeps misreporting for minutes
// after a stall or a burst, while raw per-update deltas flicker. Samples closer together than
// RATE_SAMPLE_MIN_SEC are folded into the next one, so the rAF-coalesced bursts of worker
// messages don't feed near-zero dt into the average.
const RATE_WINDOW_SEC = 3;
const RATE_SAMPLE_MIN_SEC = 0.25;

// A phase's first ETA_WARMUP_SEC of activity shows "estimating…" instead of a time-left figure:
// checksum-cache hits complete whole files instantly at the start of a scan, and those bursts
// make the early estimate wildly optimistic (seconds shown for work that takes minutes). The
// clock starts at the phase's own first byte of progress, not when the summary appears, so the
// upload phase waiting for the first scan to finish doesn't burn its warm-up on inactivity.
const ETA_WARMUP_SEC = 30;

interface RateTracker {
  lastSampleTime: number | null;
  lastSampleBytes: number;
  bytesPerSec: number;
  firstProgressTime: number | null;
}

const hashRate: RateTracker = { lastSampleTime: null, lastSampleBytes: 0, bytesPerSec: 0, firstProgressTime: null };
const uploadRate: RateTracker = { lastSampleTime: null, lastSampleBytes: 0, bytesPerSec: 0, firstProgressTime: null };

// Watches for a transfer slow enough that better equipment would help; see SLOW_TRANSFER for when.
const slowTransfer = createSlowTransferMonitor();
// Watch for the two things worth saying about an upload that takes hours; see LONG_UPLOAD.
const stallWatch = createStallWatch();
const longUploadNote = createLongUploadNote();
let timeLeftEstimate = createTimeLeftEstimate(FILE_CONCURRENCY);

function sampleRate(tracker: RateTracker, doneBytes: number): number {
  const now = performance.now();
  if (tracker.lastSampleTime === null) {
    tracker.lastSampleTime = now;
    tracker.lastSampleBytes = doneBytes;
    return tracker.bytesPerSec;
  }
  const dt = (now - tracker.lastSampleTime) / 1000;
  if (dt < RATE_SAMPLE_MIN_SEC) return tracker.bytesPerSec;
  const instantaneous = (doneBytes - tracker.lastSampleBytes) / dt;
  const alpha = 1 - Math.exp(-dt / RATE_WINDOW_SEC);
  tracker.bytesPerSec += alpha * (instantaneous - tracker.bytesPerSec);
  tracker.lastSampleTime = now;
  tracker.lastSampleBytes = doneBytes;
  return tracker.bytesPerSec;
}

// Hash/upload progress arrives in a flood of worker messages (one per 16MB chunk, across up to
// 8 pool workers). Coalescing them into at most one DOM update per animation frame keeps the
// main thread from being swamped by redundant layout-invalidating writes.
let progressUpdateScheduled = false;
function scheduleProgressUpdate(): void {
  if (progressUpdateScheduled) return;
  progressUpdateScheduled = true;
  requestAnimationFrame(() => {
    progressUpdateScheduled = false;
    updateProgressSummary();
  });
}

function reportHashBytes(file: File, bytesDone: number, wasRead: boolean): void {
  // A late progress tick from a scan resetUploader() already forgot about would otherwise
  // re-seed lastHashBytes and skew the next batch's totals.
  if (!hashJobs.has(file)) return;
  // Progress arrives as fractions of file.size, and summing those float deltas can leave the
  // phase total an epsilon short of totalBytes forever, so renderPhaseBar's `finished` (>=)
  // check would never trip. Rounded to whole bytes, the per-file deltas telescope exactly.
  const rounded = Math.round(bytesDone);
  const prev = lastHashBytes.get(file) ?? 0;
  hashDoneBytes += rounded - prev;
  // Bytes that were not read, such as those of a saved checksum, say nothing about the drive.
  if (wasRead) {
    slowTransfer.addBytes(performance.now(), "drive", rounded - prev, file.size);
    readBytes.set(file, (readBytes.get(file) ?? 0) + rounded - prev);
  }
  lastHashBytes.set(file, rounded);
  scheduleProgressUpdate();
}

function reportUploadBytes(file: File, bytesDone: number): void {
  if (!hashJobs.has(file)) return;
  // Same whole-byte rounding as reportHashBytes, and for the same reason.
  const rounded = Math.round(bytesDone);
  const prev = lastUploadBytes.get(file) ?? 0;
  // A file gets to its full size by a credit: it failed, the archive already has its content, or the
  // archive has checked what was sent (progress stops at 99.9% until then). Other parts of a failed
  // file may still report after that, which must not turn the rest of it into work that is left.
  if (lastUploadBytes.has(file) && prev === file.size) return;
  uploadDoneBytes += rounded - prev;
  // The credit says nothing about how fast the transfer is. By the bytes as they came, as those of a tiny
  // file are rounded up to its full size.
  if (bytesDone < file.size) {
    const now = performance.now();
    slowTransfer.addBytes(now, "network", rounded - prev, file.size);
    if (rounded > prev) stallWatch.sent(now);
  }
  lastUploadBytes.set(file, rounded);
  scheduleProgressUpdate();
}

interface PhaseChipEls {
  fill: HTMLDivElement;
  pct: HTMLSpanElement;
  done: HTMLSpanElement;
  rate: HTMLSpanElement;
  eta: HTMLSpanElement;
  files: HTMLSpanElement;
}

// Chip values pair a primary figure with a quieter suffix ("1.4 GB" + "of 3.4 GB"), composed
// from text nodes rather than markup strings.
function setChipValue(el: HTMLSpanElement, main: string, sub: string): void {
  const subSpan = document.createElement("span");
  subSpan.className = "progress-chip-sub";
  subSpan.textContent = ` ${sub}`;
  el.replaceChildren(document.createTextNode(main), subSpan);
}

function renderPhaseBar(
  chipEls: PhaseChipEls,
  tracker: RateTracker,
  phaseDoneBytes: number,
  phaseDoneFiles: number,
  phaseActive: boolean,
): void {
  const pct = totalBytes > 0 ? Math.min(100, Math.round((phaseDoneBytes / totalBytes) * 100)) : 0;
  chipEls.fill.style.width = `${pct}%`;
  chipEls.fill.parentElement?.setAttribute("aria-valuenow", String(pct));

  const finished = totalBytes > 0 && phaseDoneBytes >= totalBytes;
  // Cancelling stops every in-flight hash/upload without finishing the phase's bytes, so
  // `finished` alone can't be trusted to know when to stop moving the needle: once nothing is
  // left active, freeze right there instead of letting the rate tracker keep resampling an
  // unmoving byte count, which decays the smoothed rate toward 0 and sends the ETA toward
  // infinity. `stopped` only fires once real progress had actually started, so a phase that
  // simply hasn't begun yet (uploading, while the first files are still being scanned) still reads
  // as "—", not frozen.
  const stopped = !finished && !phaseActive && tracker.firstProgressTime !== null;
  let rate: number;
  if (finished || stopped) {
    rate = tracker.bytesPerSec;
    tracker.lastSampleTime = null;
  } else {
    rate = sampleRate(tracker, phaseDoneBytes);
  }
  const remaining = Math.max(0, totalBytes - phaseDoneBytes);

  if (phaseDoneBytes > 0 && tracker.firstProgressTime === null) {
    tracker.firstProgressTime = performance.now();
  }
  const warmingUp =
    tracker.firstProgressTime === null || (performance.now() - tracker.firstProgressTime) / 1000 < ETA_WARMUP_SEC;

  chipEls.pct.textContent = `${pct}%`;
  setChipValue(chipEls.done, humanSize(phaseDoneBytes), `of ${humanSize(totalBytes)}`);
  chipEls.rate.textContent = rate > 0 ? `${humanSize(rate)}/s` : "—";
  chipEls.eta.textContent = etaText(finished, stopped, warmingUp, rate, remaining);
  setChipValue(chipEls.files, String(phaseDoneFiles), `of ${totalFiles}`);
}

function etaText(finished: boolean, stopped: boolean, warmingUp: boolean, rate: number, remaining: number): string {
  if (finished) return "done";
  if (stopped || rate <= 0) return "—";
  if (warmingUp) return "estimating…";
  return friendlyEta(remaining / rate);
}

function updateProgressSummary(): void {
  renderPhaseBar(
    {
      fill: els.progressHashFill,
      pct: els.progressHashPct,
      done: els.progressHashDone,
      rate: els.progressHashRate,
      eta: els.progressHashEta,
      files: els.progressHashFiles,
    },
    hashRate,
    hashDoneBytes,
    hashedFiles,
    activeHashes.size > 0,
  );
  renderPhaseBar(
    {
      fill: els.progressUploadFill,
      pct: els.progressUploadPct,
      done: els.progressUploadDone,
      rate: els.progressUploadRate,
      eta: els.progressUploadEta,
      files: els.progressUploadFiles,
    },
    uploadRate,
    uploadDoneBytes,
    settledFiles(),
    uploadingFiles.size > 0,
  );

  const leftParts: string[] = [];
  if (counts.done) leftParts.push(`${counts.done} done`);
  if (counts.error) leftParts.push(`${counts.error} error${counts.error === 1 ? "" : "s"}`);
  if (counts.cancelled) leftParts.push(`${counts.cancelled} cancelled`);
  if (counts.blocked) leftParts.push(`${counts.blocked} blocked`);
  els.progressFooterLeft.textContent = leftParts.join(", ");
  els.progressFooterMid.textContent = counts.replaced ? `${counts.replaced} replaced` : "";
  const slow = currentSlowTransfer();
  const stalled = isUploadStalled();
  renderTransferHint(slow && slowTransferMessage(slow), stalled);
  const time = longUploadNote.update(currentTimeLeft());
  renderLongUploadNote(stalled ? null : time);
  renderFailedFiles();
}

// Once nothing runs any more, as a new choice of the folder ends what still does. The archive's
// listing then leaves out what it already has.
function renderFailedFiles(): void {
  const message = phaseProgress().network.status === "over" ? missingFilesMessage() : null;
  if (els.failedFilesHint.hidden !== (message === null)) els.failedFilesHint.hidden = message === null;
  if (message !== null && els.failedFilesText.textContent !== message) els.failedFilesText.textContent = message;
}

function missingFilesMessage(): string | null {
  const { failed, elsewhere } = countMissingFiles();
  const files = (count: number) => (count === 1 ? "1 file" : `${count} files`);
  const notUploaded = `${files(failed)} ${failed === 1 ? "was" : "were"} not uploaded`;
  if (elsewhere === 0) {
    return failed > 0 ? `${notUploaded}. Choose the folder again to send only what is missing.` : null;
  }
  const leftOut = `${files(elsewhere)} of an upload to another dataset ${elsewhere === 1 ? "is" : "are"} left out here`;
  const them = failed + elsewhere === 1 ? "it" : "them";
  return `${failed > 0 ? `${notUploaded}, and ${leftOut}` : leftOut}. Choose the folder again to send ${them}.`;
}

// The files to try again, each counted once: not the empty ones, which the archive never takes, nor the
// ignored ones. Failed ones count whichever dataset they were for, and cancelled ones with them, but a
// Cancel alone needs no message. The others that were for another dataset count unless the selected one is
// known to have them: their rows are done with, so an upload to this one leaves them out.
function countMissingFiles(): { failed: number; elsewhere: number } {
  const selected = els.dandisetId.value;
  const isComparing = remoteBanner?.kind === "checking";
  let failed = 0;
  let cancelled = 0;
  let elsewhere = 0;
  for (const [file, { sizeBytes, status }] of fileStats) {
    const entry = selection.get(file);
    if (sizeBytes === 0 || entry?.ignoredBy) continue;
    if (status === "error" || status === "blocked") failed++;
    else if (entry?.remote === "uploaded") continue;
    else if (selected && !isComparing && sentTo.get(file) !== selected) elsewhere++;
    else if (status === "cancelled") cancelled++;
  }
  return { failed: failed > 0 ? failed + cancelled : 0, elsewhere };
}

function isUploadStalled(): boolean {
  if (mockMode) return stalledUploadPreview && uploadingFiles.size > 0;
  return stallWatch.check(performance.now(), Array.from(uploadingFiles).some(hasPartsToSend));
}

// Not so for a file that waits for the archive: to start, or, at 99.9%, to put it together and check
// it. That can take a while in which nothing is sent.
function hasPartsToSend(file: File): boolean {
  const sent = lastUploadBytes.get(file);
  return sent !== undefined && sent < Math.round(file.size * 0.999);
}

function currentTimeLeft(): TimeLeft | null {
  const { drive, network } = phaseProgress();
  if (network.status === "over" || network.bytesLeft <= 0) return null;
  if (mockMode && pacedPreview) {
    const isRunning = pacedPreview.side === "drive" ? drive.status !== "over" : uploadingFiles.size > 0;
    const { bytesLeft } = pacedPreview.side === "drive" ? drive : network;
    return isRunning
      ? { seconds: bytesLeft / pacedPreview.bytesPerSec, isMinimum: pacedPreview.side === "drive" }
      : null;
  }
  return timeLeftEstimate.timeLeft({
    scan: slowTransfer.secondsLeft("drive"),
    upload: slowTransfer.secondsLeft("network"),
    uploadBytesPerSec: slowTransfer.bytesPerSec("network"),
  });
}

function currentSlowTransfer(): SlowTransfer | null {
  if (mockMode && slowTransferPreview) {
    const running = slowTransferPreview.side === "drive" ? activeHashes : uploadingFiles;
    return running.size > 0 ? slowTransferPreview : null;
  }
  return slowTransfer.check(performance.now(), phaseProgress());
}

function phaseProgress(): Record<TransferSide, PhaseProgress> {
  const scanning = activeHashes.size > 0;
  const uploading = uploadingFiles.size > 0;
  return {
    drive: {
      status: scanning ? "running" : "over",
      bytesLeft: totalBytes - hashDoneBytes - hashBytesGivenUp,
    },
    network: {
      // A file is only sent once its own scan is done, and with one upload at a time nothing is being
      // sent between two files.
      status: uploading ? "running" : scanning || uploadBatchActive() ? "waiting" : "over",
      bytesLeft: totalBytes - uploadDoneBytes - uploadBytesGivenUp,
    },
  };
}

function renderTransferHint(slowMessage: string | null, stalled: boolean): void {
  // Everything is written only when it changes, or a screen reader would start over at every update.
  const setHidden = (el: HTMLElement, hidden: boolean): void => {
    if (el.hidden !== hidden) el.hidden = hidden;
  };
  setHidden(els.slowTransferHint, !slowMessage && !stalled);
  setHidden(els.stalledUploadText, !stalled);
  setHidden(els.slowTransferText, stalled);
  // The tips are about speed, which is not what a stalled upload lacks.
  setHidden(els.slowTransferBtn, stalled);
  if (slowMessage && els.slowTransferText.textContent !== slowMessage) els.slowTransferText.textContent = slowMessage;
}

function renderLongUploadNote(time: string | null): void {
  els.longUploadNote.hidden = time === null;
  els.longUploadTime.hidden = !time;
  if (time && els.longUploadTime.textContent !== time) els.longUploadTime.textContent = time;
}

// The slider's ruler is drawn at fixed percentages of the track — a tick per possible value
// would mean one element per dropped file, the same kind of unbounded DOM growth this file's
// other perf fixes avoid. Minor ticks land every 5%, with a labeled major tick per quarter.
const EXPAND_MINOR_TICKS = 20;
const EXPAND_LABEL_STOPS = 4;

function updateExpandDepthRange(): void {
  els.expandDepthInput.max = String(addedFiles);
  const ruler: HTMLSpanElement[] = [];
  for (let i = 0; i <= EXPAND_MINOR_TICKS; i++) {
    const tick = document.createElement("span");
    tick.className = i % (EXPAND_MINOR_TICKS / EXPAND_LABEL_STOPS) === 0 ? "tick major" : "tick";
    tick.style.left = `${(i / EXPAND_MINOR_TICKS) * 100}%`;
    ruler.push(tick);
  }
  // Deduped so a small drop doesn't repeat the same rounded number; each label sits at the track
  // position its value actually maps to.
  const values = new Set(
    Array.from({ length: EXPAND_LABEL_STOPS + 1 }, (_, i) => Math.round((i * addedFiles) / EXPAND_LABEL_STOPS)),
  );
  for (const v of values) {
    const label = document.createElement("span");
    label.className = "tick-label";
    label.style.left = addedFiles > 0 ? `${(v / addedFiles) * 100}%` : "0%";
    label.textContent = String(v);
    ruler.push(label);
  }
  els.expandDepthTicks.replaceChildren(...ruler);
  updateExpandBubble();
}

// Keeps the "N files" bubble riding centered over the slider thumb (the 8px inset is half the
// native thumb's width) and its number in sync with the input's value.
function updateExpandBubble(): void {
  const value = Number(els.expandDepthInput.value);
  const max = Number(els.expandDepthInput.max);
  els.expandDepthValue.textContent = String(value);
  const fraction = max > 0 ? value / max : 0;
  els.expandDepthBubble.style.left = `calc(8px + (100% - 16px) * ${fraction})`;
}

renderVersion(els.versionIndicator, __APP_VERSION__);

initWhatsNew(els.whatsNew, { changelog });

// The pre-paint script configs/vite.config.ts injects into index.html already applied any stored
// theme override before first paint, so the toggle only has to flip and persist it.
initThemeToggle(els.themeToggle, { storageKey: THEME_KEY });

// The same place to ask for help as in the tips.
els.helpdeskLink.href = els.consultationLink.href;
for (const opener of [els.speedTipsBtn, els.slowTransferBtn]) {
  opener.addEventListener("click", () => els.speedTipsModal.showModal());
}
els.speedTipsClose.addEventListener("click", () => els.speedTipsModal.close());
// A click whose target is the <dialog> itself landed on its backdrop; one on its content did not.
els.speedTipsModal.addEventListener("click", (e) => {
  if (e.target === els.speedTipsModal) els.speedTipsModal.close();
});

let oauthTokens: OAuthTokenSet | null = null;
// The dandiset id restored from a previous session, applied once the dropdown is populated with
// the signed-in user's incoming datasets (a <select> can't hold a value before its options exist).
let storedDandisetId = "";
// The dandiset picker's current option list, kept around so currentConfig() can look up the
// selected dandiset's embargo status without a second API round-trip.
let currentDatasets: IncomingDandiset[] = [];
// Whether the currently selected dataset's draft description carries the human-subjects marker
// phrase. The gate remembers the dandiset ids the user already confirmed this session, so
// flipping between datasets in the dropdown doesn't demand re-confirming one already confirmed.
// The counter guards the metadata fetch so a slow response can't apply to a newer selection.
let humanSubjectsRequired = false;
const humanSubjectsGate = createHumanSubjectsGate(
  {
    banner: els.humanSubjectsBanner,
    unconfirmed: els.humanSubjectsUnconfirmed,
    confirmBtn: els.humanSubjectsConfirmBtn,
    confirmed: els.humanSubjectsConfirmed,
  },
  () => {
    updateUploadGate();
    updateDropzoneVisibility();
    updateCardsVisibility();
  },
);
let humanSubjectsRefreshSeq = 0;

// Debug-only escape hatch for previewing the signed-out UI regardless of the real sign-in state:
// "?test&signed_out" forces every auth-dependent render to behave as if oauthTokens were null,
// without ever touching it (or localStorage) — see docs/README.md.
function readTestSignedOutOverride(): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.has("test") && params.has("signed_out");
}
const forceSignedOut = readTestSignedOutOverride();

function loadSettings(): void {
  const s = settingsStore.load();
  if (s) {
    if (s.dandisetId) storedDandisetId = s.dandisetId;
    if (s.oauth) oauthTokens = s.oauth;
  }
}

// Keeps the sign-in that is stored, which another tab may have renewed or ended since this one read it.
function saveSettings(): void {
  const stored = settingsStore.load();
  storeSettings(stored ? stored.oauth : (oauthTokens ?? undefined));
}

function saveSignIn(tokens: OAuthTokenSet | null): void {
  oauthTokens = tokens;
  storeSettings(tokens ?? undefined);
}

function storeSettings(oauth: OAuthTokenSet | undefined): void {
  settingsStore.save({
    // Falls back to the remembered id while the picker is empty (signed out, loading, failed
    // fetch) so clearing the <select> never wipes the dataset to restore on the next sign-in.
    dandisetId: els.dandisetId.value.trim() || storedDandisetId,
    oauth,
  });
}

function currentConfig(): ArchiveConfig {
  const selected = currentDatasets.find((d) => d.identifier === els.dandisetId.value);
  return resolveConfig({
    dandisetId: els.dandisetId.value,
    oauthAccessToken: forceSignedOut ? undefined : oauthTokens?.accessToken,
    embargoed: selected?.embargoed,
  });
}

function isSignedIn(): boolean {
  return !forceSignedOut && !!oauthTokens;
}

// True while the file list shows the read-only "Load from EMBER" browse of existing archive
// contents rather than a staged local folder. Picking a folder (or Reset) leaves browse mode.
let remoteBrowseActive = false;

// True from the moment a folder is picked. It is staged, with its files in the selection, only once
// all of its rows are drawn, which takes seconds for a large one (see addFiles).
function folderPicked(): boolean {
  return !els.folderSummary.hidden;
}

// The folder card (dropzone / picked-folder summary) is only worth showing while signed in with
// the selected dataset's human-subjects warning (if any) confirmed; the one exception is a
// picked folder, which survives a mid-session sign-out or a switch to an unconfirmed dataset.
// The files card (tree, selection, progress) only appears once it has content to show: a staged
// folder or the read-only archive browse.
function updateCardsVisibility(): void {
  const staged = selection.files().length > 0;
  els.folderCard.hidden = (!isSignedIn() || humanSubjectsUnconfirmed()) && !folderPicked();
  els.filesCard.hidden = !staged && !remoteBrowseActive;
  updateLoadRemoteBtn();
}

// The dropzone is only useful before a folder has been picked; after that its card spot belongs
// to the picked-folder summary row. It's also withheld while the selected dataset's
// human-subjects warning awaits its "I confirm", so nothing can even be staged before the
// warning is acknowledged.
function updateDropzoneVisibility(): void {
  els.dropzone.hidden = !isSignedIn() || folderPicked() || humanSubjectsUnconfirmed();
}

// "Load from EMBER" browses existing archive contents before a folder is picked; after that the
// folder's own diff tells that story, so the button retires.
function updateLoadRemoteBtn(): void {
  const canReal = isSignedIn() && !!currentConfig().dandisetId;
  const canTest = readTestRemoteListingCount() !== null && !!els.dandisetId.value;
  els.loadRemoteBtn.hidden = folderPicked() || (!canReal && !canTest);
}

// Also retires the pre-paint script's stand-in attribute (see configs/vite.config.ts): once the
// real auth state is known, the element-level hidden state is authoritative.
function renderAuthUI(): void {
  renderAuthState(els, isSignedIn());
  updateDropzoneVisibility();
  updateCardsVisibility();
}

// "?test&signed_out" must not spend the real sign-in's refresh token either.
const currentToken = createCurrentToken({
  get: () => (forceSignedOut ? null : oauthTokens),
  set: saveSignIn,
  getStored() {
    const stored = settingsStore.load();
    return stored ? (stored.oauth ?? null) : undefined;
  },
});

// Refreshes the OAuth access token first if it's near expiry, so the config used for the request
// that follows always carries a live token instead of one that's about to be rejected.
async function ensureFreshOAuth(): Promise<void> {
  await currentToken();
}

// The dataset picker has three mutually exclusive views: a plain-text status message (signed
// out, loading, no datasets, error), plain text naming the one dataset there's nothing to choose
// between, or a dropdown when there's an actual choice to make.
function showDandisetView(view: "message" | "single" | "dropdown"): void {
  els.dandisetMessage.hidden = view !== "message";
  els.dandisetSingle.hidden = view !== "single";
  els.dandisetId.hidden = view !== "dropdown";
  updateUploadGate();
}

// True while the selected dataset holds human-subjects data the user hasn't confirmed
// de-identification/IRB coverage for yet.
function humanSubjectsUnconfirmed(): boolean {
  return humanSubjectsGate.isBlocking(els.dandisetId.value);
}

// True while the selected dataset must not be uploaded to: either it isn't embargoed, or its
// human-subjects warning hasn't been confirmed yet.
function uploadBlocked(): boolean {
  return currentConfig().embargoed === false || humanSubjectsUnconfirmed();
}

// Shows a single error card in the Dataset section (rather than repeating the same message on
// every file row) when the currently selected dandiset is not embargoed, and disables the upload
// button while any gate (embargo, unconfirmed human-subjects data) blocks the batch from even
// being started.
function updateUploadGate(): void {
  els.dandisetEmbargoError.hidden = currentConfig().embargoed !== false;
  els.uploadAllBtn.disabled = uploadBlocked();
}

// Reflects the human-subjects state onto the warning banner (below the "Tips for faster uploads"
// link): hidden for ordinary datasets, the full scary warning with its "I confirm" button for an
// unconfirmed human-subjects dataset, or a slimmed "confirmed" notice once confirmed this session.
// The gate's onChange then re-applies the upload gate and the folder card's visibility.
function renderHumanSubjectsBanner(): void {
  humanSubjectsGate.render(els.dandisetId.value, humanSubjectsRequired && !!els.dandisetId.value);
}

// Debug-only companion to "?test&num_datasets=N": adding "&human_subjects" marks every fake
// dataset as containing human-subjects data, so the warning banner and its confirm flow can be
// previewed without a real flagged dandiset — see docs/README.md.
function readTestHumanSubjectsOverride(): boolean {
  const params = new URLSearchParams(window.location.search);
  return params.has("test") && params.has("human_subjects");
}

// Re-resolves whether the newly selected dataset needs the human-subjects gate by fetching its
// draft metadata and looking for the marker phrase in the description. While the fetch is in
// flight the banner is hidden and the gate open; if the fetch fails the gate deliberately stays
// open too (the marker is a best-effort convention, and blocking every upload on a transient
// metadata hiccup would be worse), with a console warning left behind.
async function refreshHumanSubjectsGate(): Promise<void> {
  const seq = ++humanSubjectsRefreshSeq;
  humanSubjectsRequired = false;
  renderHumanSubjectsBanner();
  // Fake "?test&num_datasets=N" datasets have no real draft to fetch. Detected via the select's
  // raw value: resolveConfig() deliberately blanks their negative identifiers out of
  // currentConfig(), so cfg.dandisetId can never carry the "-" marker.
  if (els.dandisetId.value.startsWith("-")) {
    if (readTestHumanSubjectsOverride()) {
      humanSubjectsRequired = true;
      renderHumanSubjectsBanner();
    }
    return;
  }
  const cfg = currentConfig();
  if (!cfg.dandisetId || !isSignedIn()) return;
  try {
    const metadata = await fetchDraftMetadata(cfg);
    if (seq !== humanSubjectsRefreshSeq) return;
    humanSubjectsRequired = containsHumanSubjects(metadata);
  } catch (e) {
    if (seq !== humanSubjectsRefreshSeq) return;
    console.warn("Could not check the selected dataset's metadata for human-subjects data:", e);
  }
  renderHumanSubjectsBanner();
}

// Empties the dandiset picker, remembering the id it held so a later repopulation (signing back
// in, a retried fetch) can restore the same pick. The <select> keeps its options even while
// hidden, so without this a stale selection would keep leaking into currentConfig() after the
// list it came from is gone.
function clearDandisetSelection(): void {
  if (els.dandisetId.value) storedDandisetId = els.dandisetId.value;
  els.dandisetId.replaceChildren();
  currentDatasets = [];
}

// A status message means there is no dataset to act on (signed out, loading, none found, error),
// so the picker's selection goes with it -- otherwise the card heading's "View on EMBER" button
// would stay pointing at the dataset selected before a mid-session sign-out.
function setDandisetPlaceholder(text: string): void {
  els.dandisetMessage.textContent = text;
  clearDandisetSelection();
  showDandisetView("message");
}

// With only one incoming dataset there's nothing to choose between, so show its name as plain
// text instead of a single-option dropdown (the card heading's "View on EMBER" button covers the
// way out to the archive).
function showDandisetSingle(dataset: IncomingDandiset): void {
  showDandisetView("single");
  const idCode = document.createElement("code");
  idCode.textContent = dataset.identifier;
  els.dandisetSingleText.replaceChildren("Uploading directly to EMBER Dandiset ", idCode, `, "${dataset.title}"`);
}

// Populates the dandiset picker (dropdown or single-dataset text) from a resolved list of
// datasets, shared by the real signed-in fetch and the "?test&num_datasets=N" debug override.
function applyDatasetList(datasets: IncomingDandiset[]): void {
  currentDatasets = datasets;
  if (!datasets.length) {
    setDandisetPlaceholder(
      "You have not been added to any direct-upload datasets; please reach out to EMBER/BBQS admins to request this.",
    );
    return;
  }
  // Dropdown mode (more than one dataset) always ranks options by ascending integer id, oldest
  // dandiset first, regardless of the order the archive returned them in.
  const ordered =
    datasets.length > 1 ? [...datasets].sort((a, b) => Number(a.identifier) - Number(b.identifier)) : datasets;
  els.dandisetId.replaceChildren(
    ...ordered.map((d) => {
      const opt = document.createElement("option");
      opt.value = d.identifier;
      opt.textContent = `(${d.identifier}) ${d.title}`;
      return opt;
    }),
  );
  const match = ordered.find((d) => d.identifier === storedDandisetId);
  const selected = match ?? ordered[0];
  // The select stays populated even when hidden (single-dataset view) so currentConfig() keeps
  // reading a real dandiset id from it.
  els.dandisetId.value = selected.identifier;
  if (datasets.length === 1) {
    showDandisetSingle(selected);
  } else {
    showDandisetView("dropdown");
  }
}

// Debug-only escape hatch for previewing the dataset picker's various states without a real
// account: e.g. "?test&num_datasets=2" fills in that many fake datasets, and "?test&num_datasets=0"
// previews the no-datasets-found state. Adding "&embargoed=false" previews the upload-blocked
// state instead of the (default) normal embargoed one. Bypasses sign-in entirely, so it also
// works for a signed-out visitor. "?test" alone (no num_datasets) is a no-op, so the override
// only ever kicks in when explicitly parameterized.
function readTestDatasetOverride(): IncomingDandiset[] | null {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("num_datasets");
  if (!params.has("test") || raw === null) return null;
  const count = Math.max(0, Number(raw) || 0);
  const embargoed = params.get("embargoed") !== "false";
  // Negative identifiers (e.g. "-000001") so a fake dataset is never mistaken for a real one.
  return Array.from({ length: count }, (_, i) => ({
    identifier: `-${String(i + 1).padStart(6, "0")}`,
    title: `Incoming: Test dataset ${i + 1}`,
    embargoed,
  }));
}

// Populates the Dataset card's dropdown from the signed-in user's owned dandisets.
async function refreshDandisetOptions(): Promise<void> {
  if (forceSignedOut) {
    setDandisetPlaceholder("Please sign in to see your incoming datasets.");
    updateViewDatasetLink();
    void refreshHumanSubjectsGate();
    return;
  }
  const testDatasets = readTestDatasetOverride();
  if (testDatasets) {
    // Only the dataset list is faked; sign-in state (and thus the header avatar) still reflects
    // whatever the browser is really signed in as, if anything.
    if (oauthTokens) {
      await ensureFreshOAuth();
      void refreshIdentity(els, () => fetchArchiveUser(currentConfig()));
    }
    applyDatasetList(testDatasets);
    updateViewDatasetLink();
    void refreshHumanSubjectsGate();
    return;
  }
  if (!oauthTokens) {
    setDandisetPlaceholder("Please sign in to see your incoming datasets.");
    updateViewDatasetLink();
    void refreshHumanSubjectsGate();
    return;
  }
  const previousDandisetId = els.dandisetId.value;
  await ensureFreshOAuth();
  void refreshIdentity(els, () => fetchArchiveUser(currentConfig()));
  setDandisetPlaceholder("Loading your incoming datasets…");
  try {
    // Candidates whose admin check could not complete are left out without a console warning;
    // the result's `unverified` count is not surfaced in the picker yet.
    const { datasets } = await listIncomingDandisets(currentConfig(), { onUnverified: () => {} });
    applyDatasetList(datasets);
  } catch {
    setDandisetPlaceholder("Could not load your datasets");
  }
  saveSettings();
  updateViewDatasetLink();
  void refreshHumanSubjectsGate();
  // The dropzone is live as soon as stored tokens load, so a folder can be staged while this list
  // is still loading; its archive check then found no dataset and did nothing. Selecting one here
  // fires no "change" event, so re-run the check against it.
  if (els.dandisetId.value && els.dandisetId.value !== previousDandisetId) void refreshRemoteListing();
}

function updateViewDatasetLink(): void {
  const cfg = currentConfig();
  if (cfg.dandisetId) {
    els.viewDatasetLink.href = `${cfg.web}/dandiset/${cfg.dandisetId}/draft/files?location=${encodeURIComponent(REMOTE_PREFIX.replace(/\/$/, ""))}`;
    els.viewDatasetLink.hidden = false;
  } else {
    els.viewDatasetLink.hidden = true;
  }
  updateLoadRemoteBtn();
}

function updateUploadBar(): void {
  const s = selection.summary();
  // Keyed off staged files, not the rendered list: the read-only archive browse fills the list
  // with rows nothing can be done to.
  els.uploadBar.hidden = selection.files().length === 0;
  els.uploadAllBtn.hidden = s.selectedFiles === 0;
  els.uploadAllBtn.textContent = `Upload ${s.selectedFiles} file${s.selectedFiles === 1 ? "" : "s"} (${humanSize(s.selectedBytes)})`;
}

// Reflects one file's selection state onto its row: checkbox, dimming, and the badge/status pair
// describing how it compares to the archive. Consumed rows are left alone — from the moment a
// file joins an upload batch, the scanning/uploading pipeline owns its badge and status.
function applyRowAppearance(f: SelectionFile): void {
  const row = rowByFile.get(f.file);
  if (!row?.checkbox) return;
  if (f.consumed) {
    row.checkbox.disabled = true;
    row.el.classList.remove("deselected", "ignored");
    return;
  }
  if (f.ignoredBy !== null) {
    row.el.classList.add("deselected", "ignored");
    row.checkbox.checked = false;
    row.checkbox.disabled = true;
    row.checkbox.title = `Excluded by ignore pattern "${f.ignoredBy}"`;
    row.setBadge("Ignored", "mute");
    row.setStatus("");
    return;
  }
  row.checkbox.disabled = false;
  row.checkbox.title = "";
  row.checkbox.checked = f.checked;
  row.el.classList.toggle("deselected", !f.checked);
  row.el.classList.remove("ignored");
  if (f.remote === "uploaded") {
    row.setBadge("Uploaded", "ok");
    row.setStatus(f.checked ? "will replace" : "already on EMBER", f.checked ? "warn" : "");
  } else if (f.remote === "changed") {
    row.setBadge("Changed", "warn");
    row.setStatus(f.checked ? "will replace" : "differs on EMBER", f.checked ? "warn" : "");
  } else if (selection.hasRemote()) {
    row.setBadge("New", "upload");
    row.setStatus("");
  } else {
    row.hideBadge();
    row.setStatus("");
  }
}

// Refreshes everything derived from the selection: folder tri-states and size rollups, the
// summary line, and the Upload button's live count.
function refreshSelectionUI(): void {
  const aggregates = selection.dirAggregates();
  for (const [dirPath, dir] of dirEls) {
    const agg = aggregates.get(dirPath);
    if (!agg) continue;
    dir.checkbox.checked = agg.selectable > 0 && agg.selected === agg.selectable;
    dir.checkbox.indeterminate = agg.selected > 0 && agg.selected < agg.selectable;
    dir.checkbox.disabled = agg.selectable === 0;
    dir.sizeEl.textContent =
      agg.selectable === 0
        ? humanSize(agg.allBytes)
        : agg.selected === agg.selectable
          ? humanSize(agg.selectableBytes)
          : `${humanSize(agg.selectedBytes)} of ${humanSize(agg.selectableBytes)}`;
  }
  const s = selection.summary();
  const filesStrong = document.createElement("strong");
  filesStrong.textContent = `${s.selectedFiles} of ${s.totalFiles} file${s.totalFiles === 1 ? "" : "s"}`;
  const bytesStrong = document.createElement("strong");
  bytesStrong.textContent = humanSize(s.selectedBytes);
  els.selectionSummary.replaceChildren(filesStrong, " selected, ", bytesStrong, ` of ${humanSize(s.totalBytes)}`);
  updateUploadBar();
  updateUploadGate();
  updateIgnoreBoxDisabled();
}

// The ignore entry box only affects files still waiting to be uploaded, so once a batch has
// finished consuming every staged file there's nothing left it could exclude; leaving it
// interactive then just invites a user to type a pattern that visibly does nothing. It stays
// usable until the last running batch ends.
function updateIgnoreBoxDisabled(): void {
  const files = selection.files();
  const disabled = files.length > 0 && !uploadBatchActive() && files.every((f) => f.consumed);
  els.ignorePatternInput.disabled = disabled;
  els.ignorePatternAddBtn.disabled = disabled;
}

function refreshAllRows(): void {
  for (const f of selection.files()) applyRowAppearance(f);
}

function renderIgnoreChips(): void {
  els.ignoreChips.replaceChildren(
    ...selection.patterns().map((pattern) => {
      const chip = document.createElement("span");
      chip.className = "ignore-chip";
      const text = document.createElement("span");
      text.textContent = pattern;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "✕";
      remove.setAttribute("aria-label", `Stop ignoring ${pattern}`);
      remove.addEventListener("click", () => {
        setIgnorePatterns(selection.patterns().filter((p) => p !== pattern));
      });
      chip.append(text, remove);
      return chip;
    }),
  );
}

function setIgnorePatterns(patterns: string[]): void {
  selection.setPatterns(patterns);
  renderIgnoreChips();
  refreshAllRows();
  refreshSelectionUI();
}

function addIgnorePatternFromInput(): void {
  const value = els.ignorePatternInput.value.trim();
  if (!value || selection.patterns().includes(value)) return;
  els.ignorePatternInput.value = "";
  setIgnorePatterns([...selection.patterns(), value]);
}

// ---- "Already on EMBER" check -------------------------------------------------------------
// Fetched once files are staged (and re-fetched on dataset switch or "Re-check"): what already
// exists under sourcedata/raw/ in the selected dataset's draft, folded into the tree as
// Uploaded/Changed/New badges, with already-uploaded files deselected.

let remoteCheckSeq = 0;

type RemoteBannerState =
  | { kind: "checking" }
  | { kind: "checked"; files: number; bytes: number }
  | { kind: "browse"; files: number; bytes: number }
  | { kind: "failed" };

function showEmberBannerLogo(): void {
  els.remoteBannerIcon.className = "remote-banner-icon-logo";
  const img = document.createElement("img");
  img.src = emberLogoUrl;
  img.alt = "";
  img.className = "remote-banner-logo";
  els.remoteBannerIcon.replaceChildren(img);
}

let remoteBanner: RemoteBannerState | null = null;

function renderRemoteBanner(state: RemoteBannerState | null): void {
  remoteBanner = state;
  els.remoteBanner.hidden = state === null;
  if (!state) return;
  els.remoteBanner.classList.toggle("checked", state.kind === "checked" || state.kind === "browse");
  els.remoteBanner.classList.toggle("failed", state.kind === "failed");
  els.remoteRecheckBtn.hidden = state.kind === "checking";
  if (state.kind === "checking") {
    els.remoteBannerIcon.className = "remote-banner-spinner";
    els.remoteBannerIcon.textContent = "";
    els.remoteBannerTitle.textContent = "Checking EMBER…";
    els.remoteBannerBody.textContent = "Listing what is already in this dataset.";
  } else if (state.kind === "failed") {
    els.remoteBannerIcon.className = "";
    els.remoteBannerIcon.textContent = "⚠️";
    els.remoteBannerTitle.textContent = "Couldn't check what's already on EMBER";
    els.remoteBannerBody.textContent = "Everything below is treated as new; re-check to try again.";
  } else if (state.files === 0) {
    showEmberBannerLogo();
    els.remoteBannerTitle.textContent = "Nothing uploaded yet";
    if (state.kind === "browse") {
      els.remoteBannerBody.textContent =
        "This dataset is currently empty; pick a base folder to start an initial upload.";
    } else {
      els.remoteBannerBody.textContent = "This dataset is currently empty.";
    }
  } else if (state.kind === "browse") {
    showEmberBannerLogo();
    els.remoteBannerTitle.textContent = `On EMBER: ${state.files} file${state.files === 1 ? "" : "s"} (${humanSize(state.bytes)})`;
    els.remoteBannerBody.textContent =
      "Currently uploaded content; choose the matching base folder to submit new uploads.";
  } else {
    showEmberBannerLogo();
    els.remoteBannerTitle.textContent = `Already on EMBER: ${state.files} file${state.files === 1 ? "" : "s"} (${humanSize(state.bytes)})`;
    els.remoteBannerBody.textContent = "Existing files are deselected below; re-select to replace the previous upload.";
  }
}

// Debug-only escape hatch for previewing the "already on EMBER" diff without a real dataset:
// "?test&remote_listing=N" fabricates a listing that marks the first N staged files (by path) as
// already uploaded, with the first of them reporting a different size so one row shows
// "Changed" — see docs/README.md.
function readTestRemoteListingCount(): number | null {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("remote_listing");
  if (!params.has("test") || raw === null) return null;
  const count = Math.floor(Number(raw) || 0);
  return count >= 0 ? count : null;
}

// The subfolders that the first listing of the dataset collapsed, null before it. Only that one
// collapses any (a later Re-check must not undo the user's own expanding).
let collapsedByListing: DirRowEls[] | null = null;

function applyRemoteListing(listing: Map<string, number>): void {
  selection.applyRemote(listing);
  refreshAllRows();
  refreshSelectionUI();
  // Folders the archive already holds in full are the ones there's nothing left to decide
  // about, so they start collapsed; the reveal slider (see its input listener) re-expands
  // everything on demand.
  if (!collapsedByListing) {
    collapsedByListing = [];
    const aggregates = selection.dirAggregates();
    for (const [dirPath, dir] of dirEls) {
      const agg = aggregates.get(dirPath);
      if (!agg || agg.files === 0 || agg.uploaded < agg.files) continue;
      dir.setExpanded(false);
      collapsedByListing.push(dir);
    }
  }
  let bytes = 0;
  for (const size of listing.values()) bytes += size;
  renderRemoteBanner({ kind: "checked", files: listing.size, bytes });
}

// Undoes what a listing did to the staged tree: re-selects the files that only the listing had
// deselected, as already uploaded, and re-expands the folders that it collapsed.
function forgetRemoteDiff(): void {
  selection.clearRemote();
  for (const dir of collapsedByListing ?? []) dir.setExpanded(true);
  refreshAllRows();
  refreshSelectionUI();
}

async function refreshRemoteListing(): Promise<void> {
  if (selection.files().length === 0) return;
  // The "Compare with EMBER" toggle turns the whole archive check off (classic staging).
  if (!els.remoteCheckToggle.checked) {
    renderRemoteBanner(null);
    return;
  }
  const seq = ++remoteCheckSeq;
  const testCount = readTestRemoteListingCount();
  if (testCount !== null) {
    const paths = selection
      .files()
      .map((f) => ({ path: f.path, size: f.file.size }))
      .sort((a, b) => a.path.localeCompare(b.path))
      .slice(0, testCount);
    applyRemoteListing(new Map(paths.map((p, i) => [p.path, i === 0 ? p.size + 1 : p.size])));
    return;
  }
  const cfg = currentConfig();
  if (!isSignedIn() || !cfg.dandisetId) {
    renderRemoteBanner(null);
    return;
  }
  renderRemoteBanner({ kind: "checking" });
  try {
    await ensureFreshOAuth();
    const listing = await listRemoteFiles(currentConfig());
    if (seq !== remoteCheckSeq) return;
    applyRemoteListing(listing);
  } catch (e) {
    if (seq !== remoteCheckSeq) return;
    console.warn("Could not list the dataset's existing sourcedata/raw/ contents:", e);
    renderRemoteBanner({ kind: "failed" });
  }
}

// ---- "Load from EMBER" browse ------------------------------------------------------------
// A read-only rendering of what the dataset already holds under sourcedata/raw/, shown in the
// files card before any folder is picked, to inform/remind which base folder to select. Rows
// carry no checkboxes and nothing is uploadable; picking a folder (or Reset) replaces it.

function clearRemoteBrowse(): void {
  if (!remoteBrowseActive) return;
  remoteBrowseActive = false;
  els.fileList.replaceChildren();
  clearSeeAll(els.fileList);
  els.fileList.classList.remove("browse");
  els.destRoot.classList.remove("browse");
  els.destRoot.hidden = true;
  dirEls.clear();
  addedFiles = 0;
  renderRemoteBanner(null);
}

async function renderRemoteBrowse(listing: Map<string, number>): Promise<void> {
  const seq = remoteCheckSeq;
  clearRemoteBrowse();
  renderRemoteBanner({ kind: "checking" });
  remoteBrowseActive = true;
  els.fileList.classList.add("browse");
  els.destRoot.classList.add("browse");
  // The .transfer/ and clip-extractor/ folders hold machinery (this app's machine-written
  // transfer reports, see transfer-report.ts, and the clip-extractor tool's outputs) rather
  // than dataset content, so the browse hides them.
  const entries: { file: File; relativePath: string }[] = Array.from(listing, ([fullPath, size]) => {
    const rel = fullPath.startsWith("sourcedata/raw/") ? fullPath.slice("sourcedata/raw/".length) : fullPath;
    const segments = rel.split("/").filter(Boolean);
    const name = segments.pop() ?? rel;
    // Placeholder File objects (no content, shadowed size) — the tree renderer and rows only
    // ever read name/size, the same trick the mock-upload injection uses.
    const file = new File([], name);
    Object.defineProperty(file, "size", { value: size, configurable: true });
    return { file, relativePath: segments.join("/") };
  }).filter((e) => !isHiddenBrowseDir(e.relativePath));
  if (!(await drawFiles(entries, false, () => seq === remoteCheckSeq))) return;
  let bytes = 0;
  for (const entry of entries) bytes += entry.file.size;
  renderRemoteBanner({ kind: "browse", files: entries.length, bytes });
  updateCardsVisibility();
  updateUploadBar();
}

async function loadRemoteBrowse(): Promise<void> {
  if (folderPicked()) return; // the folder's diff already tells this story
  const seq = ++remoteCheckSeq;
  const testCount = readTestRemoteListingCount();
  if (testCount !== null) {
    // Debug-only companion path: fabricate the archive contents from mock files, so the browse
    // can be previewed without a real dataset — see docs/README.md.
    const listing = new Map(
      generateMockDroppedFiles(testCount).map((e) => [
        ["sourcedata/raw", e.relativePath, e.file.name].filter(Boolean).join("/"),
        e.file.size,
      ]),
    );
    await renderRemoteBrowse(listing);
    return;
  }
  const cfg = currentConfig();
  if (!isSignedIn() || !cfg.dandisetId) return;
  remoteBrowseActive = true; // the checking banner needs the files card on screen
  updateCardsVisibility();
  renderRemoteBanner({ kind: "checking" });
  try {
    await ensureFreshOAuth();
    const listing = await listRemoteFiles(currentConfig());
    if (seq !== remoteCheckSeq) return;
    await renderRemoteBrowse(listing);
  } catch (e) {
    if (seq !== remoteCheckSeq) return;
    console.warn("Could not list the dataset's existing sourcedata/raw/ contents:", e);
    renderRemoteBanner({ kind: "failed" });
  }
}

// How many files to queue (create a row for) per animation frame. Doing
// this for an entire large folder in one synchronous loop would block the browser from painting
// until it's done, on top of the tree render itself.
const ADD_FILES_CHUNK_SIZE = 200;

interface DrawnFile extends DroppedFile {
  row: FileRow;
  path: string;
}

// Lists the files of a folder, or of the archive, with their rows. They are drawn off the page and put
// on it in one step: something else can take their place in one of the pauses, as `isCurrent` tells, and
// must not find a part of them there. Resolves to null then.
async function drawFiles(
  entries: DroppedFile[],
  withCheckbox: boolean,
  isCurrent: () => boolean,
): Promise<DrawnFile[] | null> {
  addedFiles = entries.length;
  updateExpandDepthRange();
  els.expandDepthInput.value = String(Math.min(DEFAULT_REVEAL_COUNT, addedFiles));
  updateExpandBubble();

  const tree = document.createElement("ul");
  const onDirCheckbox = (dirPath: string, checked: boolean): void => {
    for (const f of selection.setSubtreeChecked(dirPath, checked)) applyRowAppearance(f);
    refreshSelectionUI();
  };
  const rendered = await renderFileTree(tree, entries, onDirCheckbox, isCurrent);
  const drawn: DrawnFile[] = [];
  for (const { file, relativePath } of entries) {
    const { row, path } = queueFileRow(rendered.targets.get(file) ?? tree, file, relativePath, withCheckbox);
    drawn.push({ file, relativePath, row, path });
    if (drawn.length % ADD_FILES_CHUNK_SIZE === 0) await yieldToMain();
    if (!isCurrent()) return null;
  }

  for (const [dirPath, dir] of rendered.dirs) dirEls.set(dirPath, dir);
  while (tree.firstChild) els.fileList.append(tree.firstChild);
  setRevealCount(els.fileList, Number(els.expandDepthInput.value));
  els.destRoot.hidden = false;
  return drawn;
}

// Set while the folder picker is open for the files that a batch did not upload.
let isChoosingAgain = false;

// Starts over with the same folder, without the files that were left out of it before: "only what is
// missing" does not include those.
function chooseAgain(folder: AcceptedFolder): void {
  const isSameFolder = folder.folderName === els.folderSummaryName.textContent;
  const patterns = isSameFolder ? selection.patterns() : [];
  const leftOut = selection.files().filter((f) => !f.consumed && !f.checked && !f.deselectedByRemote);
  resetUploader();
  setIgnorePatterns(patterns);
  void addFiles(folder, new Set(isSameFolder ? leftOut.map((f) => f.path) : []));
}

async function addFiles(
  { folderName, entries }: AcceptedFolder,
  leftOutPaths: ReadonlySet<string> = new Set(),
): Promise<void> {
  // The page holds one folder at a time, the last one picked. It replaces a folder before it, staged or
  // still being drawn, as well as the read-only archive browse.
  if (folderPicked() || remoteBrowseActive) resetUploader();
  const seq = resetSeq;

  // Takes the dropzone's place before the rows are drawn, which takes seconds for a large folder: with
  // the dropzone still there, it would look as if nothing had happened, and invite another drop.
  const folderBytes = entries.reduce((sum, { file }) => sum + file.size, 0);
  els.folderSummaryName.textContent = folderName || "Selected folder";
  els.folderSummaryStats.textContent = `${entries.length} file${entries.length === 1 ? "" : "s"}, ${humanSize(folderBytes)}`;
  els.folderSummary.hidden = false;
  updateDropzoneVisibility();
  updateCardsVisibility();

  const drawn = await drawFiles(entries, true, () => seq === resetSeq);
  if (!drawn) return;
  for (const { file, relativePath, row, path } of drawn) {
    rowByFile.set(file, row);
    const selected = selection.add(file, relativePath, path, !leftOutPaths.has(path));
    // A new row looks as if its file was included, which these are not.
    if (selected.ignoredBy !== null || !selected.checked) applyRowAppearance(selected);
    row.checkbox?.addEventListener("change", () => {
      selection.setChecked(file, row.checkbox!.checked);
      applyRowAppearance(selected);
      refreshSelectionUI();
    });
  }
  els.selectionBar.hidden = false;
  updateCardsVisibility();
  refreshSelectionUI();
  void refreshRemoteListing();
}

// The rate so far of an upload still in flight, or null when there is none to give yet. A file at
// 100% that has not settled is left out: it may be one that failed, which uploadFile credits in
// full before its outcome is known.
function uploadStatsSoFar(file: File): PhaseStats | null {
  const start = uploadStarts.get(file);
  const bytesDone = lastUploadBytes.get(file) ?? 0;
  return start && bytesDone > 0 && bytesDone < file.size ? phaseStats(start, bytesDone) : null;
}

function settledFiles(): number {
  return counts.done + counts.replaced + counts.error + counts.cancelled + counts.blocked;
}

// Everything on record right now, as one report. The per-file entries are copies, since a report
// can wait to be sent while the originals go on changing.
function buildTransferReport(dandisetId: string, startedAt: string): TransferReport {
  return {
    schemaVersion: TRANSFER_REPORT_SCHEMA_VERSION,
    dandisetId,
    sessionStartedAt: startedAt,
    updatedAt: new Date().toISOString(),
    summary: {
      totalBytes,
      hashMBps: bytesPerSecToMBps(hashRate.bytesPerSec),
      uploadMBps: bytesPerSecToMBps(uploadRate.bytesPerSec),
      filesTotal: totalFiles,
      filesDone: counts.done + counts.replaced,
      filesErrored: counts.error,
    },
    files: Array.from(fileStats, ([file, stats]) => ({ ...stats, upload: stats.upload ?? uploadStatsSoFar(file) })),
  };
}

// Sends a batch's report to the dataset the batch started with, whichever one is picked by now, but
// with a current access token: a long batch can outlive the token it started with. Resolves to
// false when the report was skipped: a mock or frozen batch is only a preview, which must not leave
// anything in a real dataset, and the archive would refuse the report of someone who is signed out.
async function sendTransferReport(
  batchCfg: SessionConfig,
  report: TransferReport,
  batchStartedAt: string,
): Promise<boolean> {
  if (mockMode || freezeScan) return false;
  const cfg = { ...batchCfg, accessToken: await currentToken() };
  if (configProblems(cfg).length) return false;
  await uploadTransferReport(cfg, report, batchStartedAt);
  return true;
}

async function startUpload(): Promise<void> {
  // The upload button is disabled while any gate blocks the batch (see updateUploadGate), so
  // this only matters if startUpload is somehow triggered anyway.
  if (uploadBlocked()) return;
  const selectedBatch = selection.consumeSelected();
  if (!selectedBatch.length) return;
  const batchStartedAt = new Date().toISOString();
  sessionStartedAt ??= batchStartedAt;
  // Captured while it is known to be set: only a Reset clears it, and this batch's last report is
  // built before that.
  const batchSessionStartedAt = sessionStartedAt;
  const batch: { file: File; row: FileRow; path: string; relativePath: string }[] = [];
  for (const f of selectedBatch) {
    const row = rowByFile.get(f.file);
    if (!row) continue;
    applyRowAppearance(f);
    row.setStatus("");
    fileStats.set(f.file, {
      path: f.path,
      sizeBytes: f.file.size,
      checksum: null,
      upload: null,
      status: "pending",
    });
    sentTo.set(f.file, els.dandisetId.value);
    totalFiles++;
    totalBytes += f.file.size;
    timeLeftEstimate.add(f.file.size, 1);
    batch.push({ file: f.file, row, path: f.path, relativePath: f.relativePath });
  }
  // Hashing for the whole batch starts here, up front: the hash pool takes the files one after
  // another, and the per-file uploads below, in the same order, each await their own file's job.
  for (const { file, row, relativePath } of sortForScan(batch)) startHashing(file, row, relativePath);
  // A batch can outlast the access token, so each of its requests asks for the one to use.
  const cfg: SessionConfig = { ...currentConfig(), currentToken };
  const seq = resetSeq;
  const reporter = startBatchReporter({
    progress: () => [totalFiles, hashDoneBytes, hashedFiles, uploadDoneBytes, settledFiles()].join("/"),
    build: () => buildTransferReport(cfg.dandisetId, batchSessionStartedAt),
    send: (report) => sendTransferReport(cfg, report, batchStartedAt),
  });
  activeReporters.add(reporter);
  els.progressSummary.hidden = false;
  refreshSelectionUI();
  updateCancelAllVisibility();
  updateProgressSummary();

  await runUploads(batch, FILE_CONCURRENCY, async ({ file, row, path }) => {
    // A Reset clicked mid-batch drops every file's hash job out from under this still-running
    // queue; treat a file resetUploader() already forgot about as a no-op rather than crashing.
    const job = hashJobs.get(file);
    if (!job) return;
    // Wait out this file's own scan before counting it toward the upload phase's "active"
    // signal — until then it isn't moving any bytes yet, regardless of how many other files in
    // the batch already are. The hash job itself is unaffected by awaiting it again once settled.
    const scanned = await job.promise.then(
      () => true,
      () => false,
    );
    if (seq !== resetSeq) return;
    if (!scanned) {
      // Given up when its scan ended; from here on the outcome below accounts for its bytes.
      uploadBytesGivenUp -= file.size;
      timeLeftEstimate.add(file.size, 1);
    } else if (!waitingUploads.delete(file)) {
      return; // a Cancel ended it while it waited for this turn
    }
    uploadingFiles.add(file);
    const uploadStart = startPhase();
    uploadStarts.set(file, uploadStart);
    const timedUpload = timeLeftEstimate.start(performance.now(), file.size);
    // Progress stops short of the full size until the archive has checked what was sent. So the step to
    // the full size is a credit, and the only step for content that the archive already has.
    let bytesSent = 0;
    const onUploadProgress = (bytesDone: number) => {
      if (bytesDone < file.size) {
        bytesSent = bytesDone;
        timedUpload.sent(performance.now(), bytesDone);
      }
      reportUploadBytes(file, bytesDone);
    };
    let outcome: UploadOutcome;
    try {
      outcome = mockMode
        ? await mockUploadFile(row, file, job, onUploadProgress)
        : await uploadFile(row, file, path, cfg, activeUploads, job, onUploadProgress);
    } finally {
      uploadStarts.delete(file);
      uploadingFiles.delete(file);
    }
    if (seq !== resetSeq) return;
    timeLeftEstimate.add(file.size, -1);
    counts[outcome]++;
    const stats = fileStats.get(file);
    if (stats) {
      stats.status = outcome;
      if (outcome === "done" || outcome === "replaced") {
        timedUpload.done(performance.now());
        if (bytesSent > 0) stats.upload = phaseStats(uploadStart, file.size);
      } else if (outcome === "cancelled") {
        // "blocked" and "error" both force-credit the progress bar to 100% (see uploadFile), so
        // lastUploadBytes can't distinguish real transfer from that forced credit for them — only
        // "cancelled" leaves it uncredited and therefore trustworthy. Stays null (its initial
        // value) when not a single byte made it out before the cancel.
        uploadBytesGivenUp += file.size - (lastUploadBytes.get(file) ?? 0);
        if (bytesSent > 0) stats.upload = phaseStats(uploadStart, bytesSent);
      }
    }
    if (outcome === "error") reporter.fileErrored();
    updateProgressSummary();
  });
  if (seq !== resetSeq) return;

  activeReporters.delete(reporter);
  updateCancelAllVisibility();
  updateUploadBar();
  updateIgnoreBoxDisabled();

  await reporter.finish();
}

// Clears the uploader back to its just-loaded, no-files state: cancels any in-flight scanning or
// uploading, drops the queued/hashed file bookkeeping, and hides the panels that only make sense
// once files are present.
function resetUploader(): void {
  // Has to come first: a batch cut short here gets its last report, built from the records and
  // counters cleared below and then sent in the background.
  for (const reporter of activeReporters) void reporter.finish();
  activeReporters.clear();
  resetSeq++; // whatever a running batch still does no longer counts
  isChoosingAgain = false;
  for (const controller of activeHashes) controller.abort();
  for (const controller of activeUploads) controller.abort();
  clearRemoteBrowse();
  hashJobs.clear();
  waitingUploads.clear();
  lastHashBytes.clear();
  readBytes.clear();
  lastUploadBytes.clear();
  fileStats.clear();
  sentTo.clear();
  selection.clear();
  rowByFile.clear();
  dirEls.clear();
  collapsedByListing = null;
  remoteCheckSeq++; // discard any in-flight listing so it can't apply to the next folder
  sessionStartedAt = null;
  els.fileList.replaceChildren();
  clearSeeAll(els.fileList);
  els.folderSummary.hidden = true;
  els.selectionBar.hidden = true;
  els.remoteCheckToggle.checked = true;
  els.ignorePatternInput.value = "";
  renderIgnoreChips();
  renderRemoteBanner(null);
  els.dropzoneReject.hidden = true;

  addedFiles = 0;
  totalFiles = 0;
  totalBytes = 0;
  hashDoneBytes = 0;
  uploadDoneBytes = 0;
  hashBytesGivenUp = 0;
  uploadBytesGivenUp = 0;
  hashedFiles = 0;
  counts.done = 0;
  counts.replaced = 0;
  counts.error = 0;
  counts.cancelled = 0;
  counts.blocked = 0;

  for (const tracker of [hashRate, uploadRate]) {
    tracker.lastSampleTime = null;
    tracker.lastSampleBytes = 0;
    tracker.bytesPerSec = 0;
    tracker.firstProgressTime = null;
  }
  slowTransfer.reset();
  timeLeftEstimate = createTimeLeftEstimate(FILE_CONCURRENCY);
  stallWatch.reset();
  longUploadNote.update(null);

  uploadingFiles.clear();
  els.destRoot.hidden = true;
  els.progressSummary.hidden = true;
  els.expandDepthInput.value = "0";
  updateExpandDepthRange();
  updateDropzoneVisibility();
  updateCardsVisibility();
  updateCancelAllVisibility();
  updateUploadBar();
  updateProgressSummary();
  updateIgnoreBoxDisabled();
}

function runConnectionCheck(): void {
  saveSettings();
  void (async () => {
    await ensureFreshOAuth();
    updateViewDatasetLink();
  })();
}

// Debug-only escape hatch that previews the scanning/uploading UI against a fake nested batch of
// files, without touching the network or reading real bytes: "?test&mock_upload=25" queues 25
// fake files. Returns null (a no-op) unless explicitly parameterized with a positive integer —
// see docs/README.md.
function readTestMockUploadCount(): number | null {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("mock_upload");
  if (!params.has("test") || raw === null) return null;
  const count = Math.floor(Number(raw) || 0);
  return count > 0 ? count : null;
}

const callbackTokens = await handleRedirectCallback().catch((e) => {
  console.warn("OAuth sign-in callback failed:", e);
  return null;
});
loadSettings();
if (callbackTokens) saveSignIn(callbackTokens);
renderAuthUI();
initDropzone(els, (folder) => {
  if (isChoosingAgain) chooseAgain(folder);
  else void addFiles(folder);
});
const mockUploadCount = readTestMockUploadCount();
if (mockUploadCount !== null) {
  mockMode = true;
  // Nest the fake files under the mock base folder, matching how a real pick keeps the picked
  // folder's name as the first path segment.
  void addFiles({
    folderName: "mock-dataset",
    entries: generateMockDroppedFiles(mockUploadCount).map((e) => ({
      ...e,
      relativePath: ["mock-dataset", e.relativePath].filter(Boolean).join("/"),
    })),
  });
} else if (readTestRemoteListingCount() !== null) {
  // "?test&remote_listing=N" with nothing staged auto-opens the read-only "Load from EMBER"
  // browse over N fabricated archive files — see docs/README.md.
  void loadRemoteBrowse();
}
els.dandisetId.addEventListener("change", () => {
  updateUploadGate();
  void refreshHumanSubjectsGate();
  runConnectionCheck();
  // A different dataset holds different contents; the staged tree's diff (or the read-only
  // archive browse) must follow it. What the former one holds must not keep a file out of this
  // one, not even until its listing is in.
  if (remoteBrowseActive) {
    void loadRemoteBrowse();
    return;
  }
  forgetRemoteDiff();
  collapsedByListing = null;
  void refreshRemoteListing();
});
els.changeFolderBtn.addEventListener("click", () => {
  resetUploader();
  els.folderInput.click();
});
// The list, with the reasons in its rows, stays until a folder is really chosen.
els.failedFilesBtn.addEventListener("click", () => {
  isChoosingAgain = true;
  els.folderInput.click();
});
els.folderInput.addEventListener("cancel", () => {
  isChoosingAgain = false;
});
els.loadRemoteBtn.addEventListener("click", () => void loadRemoteBrowse());
els.remoteRecheckBtn.addEventListener("click", () => {
  if (selection.files().length === 0) void loadRemoteBrowse();
  else void refreshRemoteListing();
});
els.remoteCheckToggle.addEventListener("change", () => {
  if (els.remoteCheckToggle.checked) {
    void refreshRemoteListing();
    return;
  }
  // Off = classic staging: cancel any in-flight check and forget the diff.
  remoteCheckSeq++;
  forgetRemoteDiff();
  renderRemoteBanner(null);
});
els.selectAllBtn.addEventListener("click", () => {
  for (const f of selection.setSubtreeChecked("", true)) applyRowAppearance(f);
  refreshSelectionUI();
});
els.selectNoneBtn.addEventListener("click", () => {
  for (const f of selection.setSubtreeChecked("", false)) applyRowAppearance(f);
  refreshSelectionUI();
});
els.ignorePatternAddBtn.addEventListener("click", addIgnorePatternFromInput);
els.ignorePatternInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    addIgnorePatternFromInput();
  }
});
els.configForm.addEventListener("submit", (e) => e.preventDefault());
bindAccountMenu(els, {
  onSignIn: () => void startLogin(),
  onSignOut: () => {
    // Another tab may have renewed this sign-in, or stored one of its own, so both are ended.
    const stored = settingsStore.load()?.oauth;
    const own = oauthTokens;
    saveSignIn(null);
    renderAuthUI();
    if (own) void revokeToken(own);
    if (stored && stored.accessToken !== own?.accessToken) void revokeToken(stored);
    void refreshDandisetOptions();
  },
});
// Another tab signed out, so this one is signed out too. Otherwise its uploads could go on under an
// account that signs in there next.
window.addEventListener("storage", ({ key, newValue }) => {
  if (key !== STORAGE_KEY || !newValue || !oauthTokens) return;
  if ((JSON.parse(newValue) as StoredArchiveSettings).oauth) return;
  // Late news: this sign-in was stored after that sign-out.
  if (settingsStore.load()?.oauth?.accessToken === oauthTokens.accessToken) return;
  void revokeToken(oauthTokens);
  oauthTokens = null;
  renderAuthUI();
  void refreshDandisetOptions();
});
void refreshDandisetOptions();
// A range input fires "input" continuously while dragging (many events per second).
// setRevealCount() walks every file row in the tree, so coalescing to at most once per
// animation frame keeps a drag from becoming an unresponsive flood of full-tree traversals.
let expandDepthUpdateScheduled = false;
els.expandDepthInput.addEventListener("input", () => {
  updateExpandBubble();
  if (expandDepthUpdateScheduled) return;
  expandDepthUpdateScheduled = true;
  requestAnimationFrame(() => {
    expandDepthUpdateScheduled = false;
    // The slider means "show me this many files", so it overrides any collapsed folders —
    // including the automatically collapsed already-on-EMBER ones — and any folders opened in
    // full with "[see all files]", or its count would lie.
    for (const dir of dirEls.values()) dir.setExpanded(true);
    clearSeeAll(els.fileList);
    setRevealCount(els.fileList, Number(els.expandDepthInput.value));
  });
});
els.uploadAllBtn.addEventListener("click", () => void startUpload());
els.cancelAllBtn.addEventListener("click", () => {
  for (const controller of activeHashes) controller.abort();
  for (const controller of activeUploads) controller.abort();
  // These have nothing to abort, so they end here, and the upload queue skips them later.
  for (const [file, row] of waitingUploads) {
    row.setBadge("Cancelled", "warn");
    counts.cancelled++;
    uploadBytesGivenUp += file.size;
    timeLeftEstimate.add(file.size, -1);
    fileStats.get(file)!.status = "cancelled";
  }
  waitingUploads.clear();
  slowTransfer.reset();
  stallWatch.reset();
  longUploadNote.update(null);
});
els.resetAllBtn.addEventListener("click", resetUploader);
els.clearScanCacheBtn.addEventListener("click", () => {
  void checksumCache.clear();
  const original = els.clearScanCacheBtn.textContent;
  els.clearScanCacheBtn.disabled = true;
  els.clearScanCacheBtn.textContent = "Checksum cache cleared";
  window.setTimeout(() => {
    els.clearScanCacheBtn.disabled = false;
    els.clearScanCacheBtn.textContent = original;
  }, 1500);
});
window.addEventListener("beforeunload", (e) => {
  if (activeUploads.size > 0) {
    e.preventDefault();
    e.returnValue = "";
  }
});
