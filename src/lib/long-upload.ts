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

const KEEP_AWAKE = "Keep this tab open and your computer awake.";

export const STALLED_UPLOAD_MESSAGE =
  "Nothing has been sent for more than 2 minutes. Check your connection, and the drive your files are on.";

export interface StallWatch {
  /** Something was sent at `now`. */
  sent(now: number): void;
  /** Whether the upload is stalled at `now`; `sending` is whether a file still has parts to send. */
  check(now: number, sending: boolean): boolean;
  reset(): void;
}

export function createStallWatch(): StallWatch {
  let checkedAt: number | null = null;
  let silentMs = 0;
  return {
    sent(now) {
      // Or the next check, which in a hidden tab can be a minute away, would count the time before.
      checkedAt = now;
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
  /** Whether it can only be longer than that. */
  isMinimum: boolean;
}

/** The time until a batch that still has something to send is done, from the time left in each phase,
 *  null where it is not known. While the scan runs, only its own time counts: the small files are
 *  sent first, and their speed says nothing about the large ones. */
export function batchTimeLeft(scanning: boolean, scanSeconds: number | null, uploadSeconds: number | null): TimeLeft {
  const seconds = scanning ? scanSeconds : uploadSeconds;
  return { seconds: seconds ?? 0, isMinimum: scanning || seconds === null };
}

export interface LongUploadNote {
  /** The note to show for the time that is left, or null for none. */
  update(left: TimeLeft | null): string | null;
}

export function createLongUploadNote(): LongUploadNote {
  let stated: { count: number; unit: number; isMinimum: boolean } | null = null;

  // Restated only when it is clearly off, or it would jump back and forth between two numbers, or
  // follow every change of speed when many hours are left. A minimum is off as soon as less than
  // that is left.
  function isStillRight({ seconds, isMinimum }: TimeLeft): boolean {
    if (!stated || stated.isMinimum !== isMinimum) return false;
    const difference = seconds / stated.unit - stated.count;
    return isMinimum
      ? difference >= 0 && difference <= 1.25
      : Math.abs(difference) <= Math.max(0.75, stated.count * 0.1);
  }

  /** Whether hours are left. A minimum says nothing against it once the note is shown. */
  function isLong({ seconds, isMinimum }: TimeLeft): boolean {
    if (!stated) return seconds > LONG_UPLOAD.minSecondsLeft;
    return isMinimum || seconds > LONG_UPLOAD.minSecondsLeft / LONG_UPLOAD.recoveryFactor;
  }

  return {
    update(left) {
      if (!left || !isLong(left)) {
        stated = null;
        return null;
      }
      if (!stated || !isStillRight(left)) {
        const { seconds, isMinimum } = left;
        const unit = seconds < 2 * DAY ? HOUR : DAY;
        const count = isMinimum ? Math.floor(seconds / unit) : Math.max(1, Math.round(seconds / unit));
        stated = { count, unit, isMinimum };
      }
      const { count, unit, isMinimum } = stated;
      if (count === 0) return KEEP_AWAKE;
      const time = `${count} ${unit === HOUR ? "hour" : "day"}${count === 1 ? "" : "s"}`;
      return `${isMinimum ? "At least" : "About"} ${time} left. ${KEEP_AWAKE}`;
    },
  };
}
