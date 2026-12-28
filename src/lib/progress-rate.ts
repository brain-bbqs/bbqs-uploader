import { friendlyEta } from "@brain-bbqs/utils";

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

/** What is known about the speed of a phase, the scan or the upload. */
export interface RateTracker {
  lastSampleTime: number | null;
  lastSampleBytes: number;
  bytesPerSec: number;
  firstProgressTime: number | null;
}

export const newRateTracker = (): RateTracker => ({
  lastSampleTime: null,
  lastSampleBytes: 0,
  bytesPerSec: 0,
  firstProgressTime: null,
});

function sampleRate(tracker: RateTracker, now: number, doneBytes: number): void {
  if (tracker.lastSampleTime === null) {
    tracker.lastSampleTime = now;
    tracker.lastSampleBytes = doneBytes;
    return;
  }
  const dt = (now - tracker.lastSampleTime) / 1000;
  if (dt < RATE_SAMPLE_MIN_SEC) return;
  const instantaneous = (doneBytes - tracker.lastSampleBytes) / dt;
  const alpha = 1 - Math.exp(-dt / RATE_WINDOW_SEC);
  tracker.bytesPerSec += alpha * (instantaneous - tracker.bytesPerSec);
  tracker.lastSampleTime = now;
  tracker.lastSampleBytes = doneBytes;
}

function etaText(finished: boolean, stopped: boolean, warmingUp: boolean, rate: number, remaining: number): string {
  if (finished) return "done";
  if (stopped || rate <= 0) return "—";
  if (warmingUp) return "estimating…";
  return friendlyEta(remaining / rate);
}

/** Takes in how far the phase is at the time `now`, in milliseconds, and returns the speed and the time left to
 *  show for it. `isActive` tells whether any of its files is being worked on. */
export function updateRate(
  tracker: RateTracker,
  now: number,
  { doneBytes, totalBytes, isActive }: { doneBytes: number; totalBytes: number; isActive: boolean },
): { bytesPerSec: number; timeLeft: string } {
  const finished = totalBytes > 0 && doneBytes >= totalBytes;
  // Cancelling stops every in-flight hash/upload without finishing the phase's bytes, so
  // `finished` alone can't be trusted to know when to stop moving the needle: once nothing is
  // left active, freeze right there instead of letting the rate tracker keep resampling an
  // unmoving byte count, which decays the smoothed rate toward 0 and sends the ETA toward
  // infinity. `stopped` only fires once real progress had actually started, so a phase that
  // simply hasn't begun yet (uploading, while the first files are still being scanned) still reads
  // as "—", not frozen.
  const stopped = !finished && !isActive && tracker.firstProgressTime !== null;
  if (finished || stopped) tracker.lastSampleTime = null;
  else sampleRate(tracker, now, doneBytes);

  if (doneBytes > 0) tracker.firstProgressTime ??= now;
  const warmingUp = tracker.firstProgressTime === null || (now - tracker.firstProgressTime) / 1000 < ETA_WARMUP_SEC;

  const { bytesPerSec } = tracker;
  const remaining = Math.max(0, totalBytes - doneBytes);
  return { bytesPerSec, timeLeft: etaText(finished, stopped, warmingUp, bytesPerSec, remaining) };
}
