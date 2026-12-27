import { SLOW_TRANSFER } from "./slow-transfer";

/** Nothing happens to the uploads for longer than this while the computer is asleep or offline, or while
 *  they all wait for the scan. */
const MAX_SILENCE_MS = 60_000;

/** Every file takes time for its requests and for its bytes. How many bytes it has hardly matters for a
 *  small one, except on a slow connection, and the requests hardly matter for a large one. */
type FileKind = "small" | "medium" | "large";

function kindOf(fileSize: number): FileKind {
  if (fileSize < SLOW_TRANSFER.smallFileBytes) return "small";
  return fileSize < SLOW_TRANSFER.largeFileBytes ? "medium" : "large";
}

export interface TimeLeft {
  seconds: number;
  /** Whether it can only be longer than that. */
  isMinimum: boolean;
}

/** One file on its way to the archive. */
export interface TimedUpload {
  /** This many of its bytes are sent by `now`: 0 as soon as the requests before them are done. */
  sent(now: number, bytes: number): void;
  /** The archive has all of it. */
  done(now: number): void;
}

/** What is known about a batch from elsewhere, null for what is not. */
export interface BatchPace {
  /** The seconds until all files are scanned. */
  scan: number | null;
  /** The seconds until all bytes are sent, by the speed of the large files. */
  upload: number | null;
  /** The speed of the upload, whichever files it sends. */
  uploadBytesPerSec: number | null;
}

export interface TimeLeftEstimate {
  /** Adds a file that is to be sent, or takes one out that is done with. */
  add(fileSize: number, count: 1 | -1): void;
  /** Watches the upload of a file that starts at `now`, as those before tell about those to come. */
  start(now: number, fileSize: number): TimedUpload;
  /** The time until a batch that still has something to send is done. */
  timeLeft(pace: BatchPace): TimeLeft;
}

/** What one upload at a time spends on something, by all that was sent so far, where older files fade. */
interface Cost {
  ms: number;
  /** Of files, or of bytes. */
  count: number;
  /** Since when it is measured. */
  since: number;
}

/** `uploads` is how many files are sent at a time. */
export function createTimeLeftEstimate(uploads: number): TimeLeftEstimate {
  const left = {
    small: { files: 0, bytes: 0 },
    medium: { files: 0, bytes: 0 },
    large: { files: 0, bytes: 0 },
  };
  const requestsPerFile: Cost = { ms: 0, count: 0, since: Infinity };
  const sendingPerSmallFile: Cost = { ms: 0, count: 0, since: Infinity };
  const sendingPerMediumByte: Cost = { ms: 0, count: 0, since: Infinity };
  // Moves on with everything that happens, by the time since the last event.
  let clock = 0;
  let lastEvent: number | null = null;

  function tick(now: number): number {
    const silence = lastEvent === null ? 0 : now - lastEvent;
    lastEvent = now;
    if (silence > MAX_SILENCE_MS) return clock;
    clock += silence;
    const kept = Math.exp(-silence / SLOW_TRANSFER.networkFadeMs);
    for (const cost of [requestsPerFile, sendingPerSmallFile, sendingPerMediumByte]) {
      cost.ms *= kept;
      cost.count *= kept;
    }
    return clock;
  }

  /** The seconds that all uploads together take for `count` more, or null while it is too early to tell. */
  function timeFor(count: number, cost: Cost): number | null {
    if (cost.count <= 0 || clock - cost.since < SLOW_TRANSFER.windowMs) return null;
    return (count * cost.ms) / cost.count / 1000 / uploads;
  }

  return {
    add(fileSize, count) {
      const kind = left[kindOf(fileSize)];
      kind.files += count;
      kind.bytes += fileSize * count;
    },
    start(now, fileSize) {
      const kind = kindOf(fileSize);
      const sending = { small: sendingPerSmallFile, medium: sendingPerMediumByte, large: null }[kind];
      const unitBytes = kind === "small" ? fileSize : 1;
      let last = tick(now);
      let requestMs = 0;
      let bytesSent: number | null = null;
      requestsPerFile.since = Math.min(requestsPerFile.since, clock);
      return {
        sent(at, bytes) {
          const ms = tick(at) - last;
          last = clock;
          if (bytesSent === null) requestMs += ms;
          else if (sending) {
            sending.ms += ms;
            sending.count += (bytes - bytesSent) / unitBytes;
          }
          if (sending) sending.since = Math.min(sending.since, clock);
          bytesSent = bytes;
        },
        done(at) {
          requestMs += tick(at) - last;
          requestsPerFile.ms += requestMs;
          requestsPerFile.count++;
        },
      };
    },
    timeLeft({ scan, upload, uploadBytesPerSec }) {
      const { small, medium, large } = left;
      // Files that wait for the connection seem to be sent slowly. In all they take no longer than their
      // bytes at the speed of the whole upload.
      const capped = (seconds: number | null, bytes: number) =>
        seconds === null || uploadBytesPerSec === null ? seconds : Math.min(seconds, bytes / uploadBytesPerSec);
      const requests = timeFor(small.files + medium.files, requestsPerFile);
      const sendingSmall = capped(timeFor(small.files, sendingPerSmallFile), small.bytes);
      const sendingMedium = capped(timeFor(medium.bytes, sendingPerMediumByte), medium.bytes);
      const most = Math.max(small.bytes, medium.bytes, large.bytes);
      const partOfMost = most === large.bytes ? upload : most === medium.bytes ? sendingMedium : requests;
      return {
        // These run side by side, so the longest one counts.
        seconds: Math.max(scan ?? 0, upload ?? 0, (requests ?? 0) + (sendingSmall ?? 0) + (sendingMedium ?? 0)),
        // Until the files with most of the bytes that are left are known.
        isMinimum: partOfMost === null,
      };
    },
  };
}
