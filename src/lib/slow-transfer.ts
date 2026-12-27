import { humanSize } from "@brain-bbqs/utils";

/** When a transfer is slow enough to say so. Speeds are in bytes per second, times in milliseconds
 *  unless named otherwise. */
export const SLOW_TRANSFER = {
  /** How much of a phase its speed is averaged over. The few seconds behind the "Speed" chips jump
   *  around too much to base advice on. */
  windowMs: 60_000,
  /** 100 Mbps, a tenth of what the tips for faster uploads ask for. */
  networkBytesPerSec: 12_500_000,
  /** 480 Mbps, the most that USB 2.0 can carry. */
  driveBytesPerSec: 60_000_000,
  /** A silence longer than this is left out of the average: nothing is sent while the archive puts a
   *  finished file together and checks it, and nothing moves while the computer sleeps. A slow drive
   *  is silent for much longer than a slow connection, as up to eight workers read from it at once
   *  and each of them reports only every 16 MB. */
  networkMaxSilenceMs: 10_000,
  driveMaxSilenceMs: 60_000,
  /** A phase that is over sooner than this is not worth new equipment. */
  minSecondsLeft: 60 * 60,
  /** The browser reads a file from the drive while it sends it, so a slow drive slows the upload as
   *  well. The drive is ruled out as the cause only once the scan, which reads the same files, has
   *  read them at least this many times as fast as they are being sent. */
  driveRuledOutFactor: 3,
  /** The scan has to have read this much before its speed says anything about the drive. */
  minReadBytes: 1_000_000_000,
  /** With many small files the requests for each one set the pace, not the connection or the drive.
   *  So files of at least `largeFileBytes` have to make up this share of the bytes that moved. */
  largeFileBytes: 100_000_000,
  largeFileShare: 0.5,
  /** For the time left of the upload, what moved this long ago counts about a third of what moves
   *  now. A dip of a minute then hardly shows, and a lasting change of speed counts almost in full
   *  after an hour. Nothing fades for the scan: the upload slows it down for a while at a time, and
   *  its time left is stated as a minimum. */
  networkFadeMs: 10 * 60_000,
  driveFadeMs: Infinity,
  /** Hysteresis, so that the hint does not flicker around a limit: once shown, it stays until the
   *  speed is this many times the limit, or the share of large files this many times smaller than
   *  asked for, and moves to the other side only when that one takes this many times as long. The
   *  drive, once ruled out, stays so until the scan was not even `driveRuledOutFactor` divided by
   *  this many times as fast. */
  recoveryFactor: 1.5,
  /** The speed in the hint is restated once it is off by this share, not at every change: a screen
   *  reader reads the hint out again each time. */
  restateShare: 0.25,
} as const;

/** One sample a second is plenty for the average; the page checks up to once per animation frame. */
const SAMPLE_EVERY_MS = 1000;

/** The phase: reading the files ("drive", the scan) or sending them ("network", the upload). */
export type TransferSide = "drive" | "network";

export interface PhaseProgress {
  /** "waiting" is a phase that goes on later, like an upload whose next file is still being scanned.
   *  The time it waits says nothing about its speed. */
  status: "running" | "waiting" | "over";
  bytesLeft: number;
}

export interface SlowTransfer {
  /** The phase that is slow. For "network" that is the upload, whatever slows it down. */
  side: TransferSide;
  bytesPerSec: number;
  /** For a slow upload: whether the drive is known to be much faster, which leaves the connection. */
  driveRuledOut: boolean;
}

export interface SlowTransferMonitor {
  /** Adds bytes that `side` had moved by `now` for a file of `fileSize` bytes; negative when a part
   *  starts over, which does not undo that they were sent. Only what was really read or sent, not
   *  what a saved checksum spared. */
  addBytes(now: number, side: TransferSide, bytes: number, fileSize: number): void;
  /** The slow transfer to tell the user about at `now`, if any. */
  check(now: number, progress: Record<TransferSide, PhaseProgress>): SlowTransfer | null;
  /** The estimated seconds until the upload is done, as of the last check, slow or not. Null when it
   *  is over, or did not run for long enough to tell. With `largeFilesOnly`, when mostly large files
   *  are left, only their speed counts: small ones take their time for the requests. */
  uploadSecondsLeft(largeFilesOnly: boolean): number | null;
  /** The same for the scan, but the least it can take: at the speed of all files or of the large
   *  ones, whichever is faster. The scan takes turns between the files, so with many small ones the
   *  large ones move slowly at first. */
  scanSecondsLeft(): number | null;
  reset(): void;
}

interface Sample {
  time: number;
  bytes: number;
  largeFileBytes: number;
}

interface SlowPhase {
  side: TransferSide;
  /** The speed to state, which lags behind the measured one; see `restateShare`. */
  bytesPerSec: number;
  measuredBytesPerSec: number;
  secondsLeft: number;
}

/** The recent speed of a phase, for the time it has left; see `networkFadeMs`. */
function createRecentSpeed(maxSilenceMs: number, fadeMs: number) {
  let bytes = 0;
  let ms = 0;
  let measuredMs = 0;
  let silentSince: number | null = null;
  return {
    /** The phase runs or waits at `now`; waiting does not count. */
    setRunning(now: number, running: boolean): void {
      silentSince = running ? (silentSince ?? now) : null;
    },
    add(now: number, sent: number): void {
      const silence = silentSince === null ? 0 : now - silentSince;
      silentSince = now;
      if (silence > maxSilenceMs) return;
      const kept = Math.exp(-silence / fadeMs);
      bytes = bytes * kept + sent;
      ms = ms * kept + silence;
      measuredMs += silence;
    },
    bytesPerSec(): number | null {
      return measuredMs < SLOW_TRANSFER.windowMs || bytes === 0 ? null : bytes / (ms / 1000);
    },
  };
}

function createPhaseMonitor(side: TransferSide, limitBytesPerSec: number, maxSilenceMs: number, fadeMs: number) {
  let bytes = 0;
  let largeFileBytes = 0;
  // Moves on when bytes arrive, by the silence before them, so that neither waiting for a file nor a
  // long silence counts as being slow.
  let clock = 0;
  let silentSince: number | null = null;
  let samples: Sample[] = [];
  let slow: SlowPhase | null = null;
  let left: number | null = null;
  let recent = createRecentSpeed(maxSilenceMs, fadeMs);
  let recentOfLargeFiles = createRecentSpeed(maxSilenceMs, fadeMs);
  // The time on `clock` up to which the phase had to share the drive with the other one.
  let sharedUntil = 0;
  // All that moved and how long it took, kept after the phase is over. Without what came after a
  // silence that is left out, which would look faster than it was.
  let totalBytes = 0;
  let totalMs = 0;

  function startOver(): void {
    bytes = 0;
    largeFileBytes = 0;
    clock = 0;
    silentSince = null;
    samples = [];
    slow = null;
    left = null;
    sharedUntil = 0;
  }

  function evaluate(bytesLeft: number): void {
    const newest = samples.at(-1);
    if (newest && clock - newest.time < SAMPLE_EVERY_MS) return;
    samples.push({ time: clock, bytes, largeFileBytes });
    // The first sample is the last one taken before the window, or right at its start.
    while (samples.length > 1 && samples[1].time <= clock - SLOW_TRANSFER.windowMs) samples.shift();

    const first = samples[0];
    const elapsedMs = clock - first.time;
    const moved = bytes - first.bytes;
    // Too early to tell, or nothing but parts that started over.
    if (elapsedMs < SLOW_TRANSFER.windowMs || moved <= 0) return;

    const bytesPerSec = moved / (elapsedMs / 1000);
    const secondsLeft = bytesLeft / bytesPerSec;
    const largeFileShare = (largeFileBytes - first.largeFileBytes) / moved;
    if (slow) {
      if (
        bytesPerSec >= limitBytesPerSec * SLOW_TRANSFER.recoveryFactor ||
        largeFileShare < SLOW_TRANSFER.largeFileShare / SLOW_TRANSFER.recoveryFactor
      ) {
        slow = null;
        return;
      }
      const change = Math.abs(bytesPerSec - slow.bytesPerSec) / slow.bytesPerSec;
      slow = {
        side,
        bytesPerSec: change < SLOW_TRANSFER.restateShare ? slow.bytesPerSec : bytesPerSec,
        measuredBytesPerSec: bytesPerSec,
        secondsLeft,
      };
    } else if (
      bytesPerSec < limitBytesPerSec &&
      secondsLeft > SLOW_TRANSFER.minSecondsLeft &&
      largeFileShare >= SLOW_TRANSFER.largeFileShare
    ) {
      slow = { side, bytesPerSec, measuredBytesPerSec: bytesPerSec, secondsLeft };
    }
  }

  return {
    reset(): void {
      startOver();
      totalBytes = 0;
      totalMs = 0;
      recent = createRecentSpeed(maxSilenceMs, fadeMs);
      recentOfLargeFiles = createRecentSpeed(maxSilenceMs, fadeMs);
    },
    shareDrive(): void {
      sharedUntil = clock;
    },
    secondsLeft(largeFilesOnly: boolean): number | null {
      const bytesPerSec = (largeFilesOnly ? recentOfLargeFiles : recent).bytesPerSec();
      return left === null || bytesPerSec === null ? null : left / bytesPerSec;
    },
    /** Whether the measured speed is free of time in which the drive was shared. */
    hadDriveToItself(): boolean {
      return samples.length > 0 && samples[0].time >= sharedUntil;
    },
    /** The average speed of everything that moved since the last reset, or null when that is too
     *  little to go by. */
    overallBytesPerSec(minBytes: number): number | null {
      return totalBytes >= minBytes && totalMs > 0 ? totalBytes / (totalMs / 1000) : null;
    },
    addBytes(now: number, moved: number, fileSize: number): void {
      if (moved === 0) return;
      const silence = silentSince === null ? 0 : now - silentSince;
      const sent = Math.max(0, moved);
      if (silence <= maxSilenceMs) {
        clock += silence;
        totalMs += silence;
        totalBytes += sent;
      }
      silentSince = now;
      bytes += sent;
      recent.add(now, sent);
      if (fileSize >= SLOW_TRANSFER.largeFileBytes) {
        largeFileBytes += sent;
        recentOfLargeFiles.add(now, sent);
      }
    },
    check(now: number, { status, bytesLeft }: PhaseProgress): SlowPhase | null {
      recent.setRunning(now, status === "running");
      recentOfLargeFiles.setRunning(now, status === "running");
      if (status === "over" || bytesLeft <= 0) {
        startOver();
        return null;
      }
      left = bytesLeft;
      silentSince = status === "running" ? (silentSince ?? now) : null;
      evaluate(bytesLeft);
      return slow;
    },
  };
}

/** Watches how fast a batch is read and sent, and says when one of the two is slow enough that
 *  better equipment would save the user real time. */
export function createSlowTransferMonitor(): SlowTransferMonitor {
  const phases = {
    drive: createPhaseMonitor(
      "drive",
      SLOW_TRANSFER.driveBytesPerSec,
      SLOW_TRANSFER.driveMaxSilenceMs,
      SLOW_TRANSFER.driveFadeMs,
    ),
    network: createPhaseMonitor(
      "network",
      SLOW_TRANSFER.networkBytesPerSec,
      SLOW_TRANSFER.networkMaxSilenceMs,
      SLOW_TRANSFER.networkFadeMs,
    ),
  };
  let shown: SlowTransfer | null = null;
  let wasScanning = false;

  // While the scan runs, it and the upload share the drive, so its speed says nothing about how much
  // of the drive the upload gets.
  function isDriveRuledOut(uploadBytesPerSec: number): boolean {
    if (!phases.network.hadDriveToItself()) return false;
    const factor = SLOW_TRANSFER.driveRuledOutFactor / (shown?.driveRuledOut ? SLOW_TRANSFER.recoveryFactor : 1);
    const readBytesPerSec = phases.drive.overallBytesPerSec(SLOW_TRANSFER.minReadBytes);
    return readBytesPerSec !== null && readBytesPerSec >= uploadBytesPerSec * factor;
  }

  // With both sides slow, the one with the longer time left is the one to improve.
  function pick(drive: SlowPhase | null, network: SlowPhase | null): SlowPhase | null {
    if (!drive || !network) return drive ?? network;
    const factor = SLOW_TRANSFER.recoveryFactor;
    const margin = shown?.side === "drive" ? factor : shown?.side === "network" ? 1 / factor : 1;
    return network.secondsLeft >= drive.secondsLeft * margin ? network : drive;
  }

  return {
    addBytes(now, side, bytes, fileSize) {
      phases[side].addBytes(now, bytes, fileSize);
    },
    check(now, progress) {
      const scanning = progress.drive.status !== "over";
      // Also at the first check after the scan, for what was sent since the last one.
      if (scanning || wasScanning) phases.network.shareDrive();
      wasScanning = scanning;
      const slow = pick(phases.drive.check(now, progress.drive), phases.network.check(now, progress.network));
      shown = slow && {
        side: slow.side,
        bytesPerSec: slow.bytesPerSec,
        driveRuledOut: slow.side === "network" && isDriveRuledOut(slow.measuredBytesPerSec),
      };
      return shown;
    },
    uploadSecondsLeft: (largeFilesOnly) => phases.network.secondsLeft(largeFilesOnly),
    scanSecondsLeft() {
      const ofAll = phases.drive.secondsLeft(false);
      const ofLarge = phases.drive.secondsLeft(true);
      return ofAll === null || ofLarge === null ? (ofAll ?? ofLarge) : Math.min(ofAll, ofLarge);
    },
    reset() {
      phases.drive.reset();
      phases.network.reset();
      shown = null;
      wasScanning = false;
    },
  };
}

export function slowTransferMessage({ side, bytesPerSec, driveRuledOut }: SlowTransfer): string {
  const speed = `${humanSize(bytesPerSec)}/s`;
  if (side === "drive") {
    return `Your files are being read at about ${speed}. A faster drive, or a faster connection to it (USB 3.0 or faster, Thunderbolt or wired network), may help.`;
  }
  return driveRuledOut
    ? `Your upload is running at about ${speed}, much slower than your drive can read. A wired or faster internet connection may help.`
    : `Your upload is running at about ${speed}. The drive or the connection could be the cause.`;
}
