import { humanSize } from "@brain-bbqs/utils";

/** When a transfer is slow enough to say so. Speeds are in bytes per second, times in milliseconds
 *  unless named otherwise. */
export const SLOW_TRANSFER = {
  /** How much of a phase its speed is averaged over. The few seconds behind the "Speed" chips jump
   *  around too much to base advice on. */
  windowMs: 60_000,
  /** 100 Mbps, a tenth of what the recommendations card asks for. */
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
  /** With many small files the requests for each one set the pace, not the connection or the drive.
   *  So files of at least `largeFileBytes` have to make up this share of the bytes that moved. */
  largeFileBytes: 100_000_000,
  largeFileShare: 0.5,
  /** Hysteresis, so that the hint does not flicker around a limit: once shown, it stays until the
   *  speed is this many times the limit, or the share of large files this many times smaller than
   *  asked for, and moves to the other side only when that one takes this many times as long. */
  recoveryFactor: 1.5,
  /** The speed in the hint is restated once it is off by this share, not at every change: a screen
   *  reader reads the hint out again each time. */
  restateShare: 0.25,
} as const;

/** One sample a second is plenty for the average; the page checks up to once per animation frame. */
const SAMPLE_EVERY_MS = 1000;

/** What limits the phase: reading the files ("drive", the scan) or sending them ("network"). */
export type TransferSide = "drive" | "network";

export interface PhaseProgress {
  /** "waiting" is a phase that goes on later, like an upload whose next file is still being scanned.
   *  The time it waits says nothing about its speed. */
  status: "running" | "waiting" | "over";
  bytesLeft: number;
}

export interface SlowTransfer {
  side: TransferSide;
  bytesPerSec: number;
}

export interface SlowTransferMonitor {
  /** Adds bytes that `side` had moved by `now` for a file of `fileSize` bytes; negative when a part
   *  starts over. */
  addBytes(now: number, side: TransferSide, bytes: number, fileSize: number): void;
  /** The slow transfer to tell the user about at `now`, if any. */
  check(now: number, progress: Record<TransferSide, PhaseProgress>): SlowTransfer | null;
  reset(): void;
}

interface Sample {
  time: number;
  bytes: number;
  largeFileBytes: number;
}

interface SlowPhase extends SlowTransfer {
  secondsLeft: number;
}

function createPhaseMonitor(side: TransferSide, limitBytesPerSec: number, maxSilenceMs: number) {
  let bytes = 0;
  let largeFileBytes = 0;
  // Moves on when bytes arrive, by the silence before them, so that neither waiting for a file nor a
  // long silence counts as being slow.
  let clock = 0;
  let silentSince: number | null = null;
  let samples: Sample[] = [];
  let slow: SlowPhase | null = null;

  function reset(): void {
    bytes = 0;
    largeFileBytes = 0;
    clock = 0;
    silentSince = null;
    samples = [];
    slow = null;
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
    // Too early to tell, or parts that started over took back all that moved.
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
      slow = { side, bytesPerSec: change < SLOW_TRANSFER.restateShare ? slow.bytesPerSec : bytesPerSec, secondsLeft };
    } else if (
      bytesPerSec < limitBytesPerSec &&
      secondsLeft > SLOW_TRANSFER.minSecondsLeft &&
      largeFileShare >= SLOW_TRANSFER.largeFileShare
    ) {
      slow = { side, bytesPerSec, secondsLeft };
    }
  }

  return {
    reset,
    addBytes(now: number, moved: number, fileSize: number): void {
      if (moved === 0) return;
      const silence = silentSince === null ? 0 : now - silentSince;
      if (silence <= maxSilenceMs) clock += silence;
      silentSince = now;
      bytes += moved;
      if (fileSize >= SLOW_TRANSFER.largeFileBytes) largeFileBytes += moved;
    },
    check(now: number, { status, bytesLeft }: PhaseProgress): SlowPhase | null {
      if (status === "over" || bytesLeft <= 0) {
        reset();
        return null;
      }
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
    drive: createPhaseMonitor("drive", SLOW_TRANSFER.driveBytesPerSec, SLOW_TRANSFER.driveMaxSilenceMs),
    network: createPhaseMonitor("network", SLOW_TRANSFER.networkBytesPerSec, SLOW_TRANSFER.networkMaxSilenceMs),
  };
  let shownSide: TransferSide | null = null;

  // With both sides slow, the one with the longer time left is the one to improve.
  function pick(drive: SlowPhase | null, network: SlowPhase | null): SlowPhase | null {
    if (!drive || !network) return drive ?? network;
    const factor = SLOW_TRANSFER.recoveryFactor;
    const margin = shownSide === "drive" ? factor : shownSide === "network" ? 1 / factor : 1;
    return network.secondsLeft >= drive.secondsLeft * margin ? network : drive;
  }

  return {
    addBytes(now, side, bytes, fileSize) {
      phases[side].addBytes(now, bytes, fileSize);
    },
    check(now, progress) {
      const slow = pick(phases.drive.check(now, progress.drive), phases.network.check(now, progress.network));
      shownSide = slow?.side ?? null;
      return slow;
    },
    reset() {
      phases.drive.reset();
      phases.network.reset();
      shownSide = null;
    },
  };
}

export function slowTransferMessage({ side, bytesPerSec }: SlowTransfer): string {
  const speed = `${humanSize(bytesPerSec)}/s`;
  return side === "network"
    ? `Your upload is running at about ${speed}. A wired connection usually helps most.`
    : `Your files are being read at about ${speed}. A faster drive, or a USB 3.0, USB-C or Thunderbolt connection, usually helps most.`;
}
