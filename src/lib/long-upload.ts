/** What to tell the user about an upload that takes hours, whatever its speed. */
export const LONG_UPLOAD = {
  /** With less time left than this there is nothing to say. */
  minSecondsLeft: 60 * 60,
  /** Once shown, the note stays until the time left is this many times shorter than asked for, so
   *  that it does not flicker around the limit. */
  recoveryFactor: 1.5,
  /** How long nothing may be sent before the page says so. */
  stalledAfterMs: 120_000,
  /** The page looks twice a second, and once a minute in a hidden tab. After a longer gap the
   *  computer slept, which is no time in which something could have been sent. */
  maxCheckGapMs: 65_000,
} as const;

const HOUR = 60 * 60;
const DAY = 24 * HOUR;

export const STALLED_UPLOAD_MESSAGE =
  "Nothing has been sent for more than 2 minutes. Check your connection, and the drive your files are on.";

export interface StallWatch {
  /** Something was sent. */
  sent(): void;
  /** Whether the upload is stalled at `now`; `sending` is whether a file still has parts to send. */
  check(now: number, sending: boolean): boolean;
  reset(): void;
}

export function createStallWatch(): StallWatch {
  let checkedAt: number | null = null;
  let silentMs = 0;
  return {
    sent() {
      silentMs = 0;
    },
    check(now, sending) {
      const gap = checkedAt === null ? 0 : now - checkedAt;
      checkedAt = now;
      if (!sending) silentMs = 0;
      else if (gap <= LONG_UPLOAD.maxCheckGapMs) silentMs += gap;
      return silentMs >= LONG_UPLOAD.stalledAfterMs;
    },
    reset() {
      checkedAt = null;
      silentMs = 0;
    },
  };
}

export interface TimeLeft {
  seconds: number;
  /** While nothing has been sent yet, only the rest of the scan is known, and the upload adds to it. */
  atLeast: boolean;
}

/** The time until a batch is done, from the time left in each phase, null where it is not known. The
 *  scan and the upload run side by side, so the longer one counts. */
export function batchTimeLeft(scanSeconds: number | null, uploadSeconds: number | null): TimeLeft | null {
  if (uploadSeconds !== null) return { seconds: Math.max(scanSeconds ?? 0, uploadSeconds), atLeast: false };
  return scanSeconds === null ? null : { seconds: scanSeconds, atLeast: true };
}

export interface LongUploadNote {
  /** The note to show for the time that is left, or null for none. */
  update(left: TimeLeft | null): string | null;
}

export function createLongUploadNote(): LongUploadNote {
  let stated: { count: number; unit: number; atLeast: boolean } | null = null;
  return {
    update(left) {
      const minSeconds = LONG_UPLOAD.minSecondsLeft / (stated ? LONG_UPLOAD.recoveryFactor : 1);
      if (!left || left.seconds <= minSeconds) {
        stated = null;
        return null;
      }
      // Restated only when it is clearly off, or it would jump back and forth between two numbers.
      const isOff = !stated || Math.abs(left.seconds - stated.count * stated.unit) > 0.75 * stated.unit;
      if (!stated || isOff || stated.atLeast !== left.atLeast) {
        const unit = left.seconds < 2 * DAY ? HOUR : DAY;
        stated = { count: Math.max(1, Math.round(left.seconds / unit)), unit, atLeast: left.atLeast };
      }
      const { count, unit, atLeast } = stated;
      const time = `${count} ${unit === HOUR ? "hour" : "day"}${count === 1 ? "" : "s"}`;
      return `${atLeast ? "At least" : "About"} ${time} left. Keep this tab open and your computer awake.`;
    },
  };
}
