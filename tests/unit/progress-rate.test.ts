import { beforeEach, describe, expect, it } from "vitest";
import { newRateTracker, updateRate } from "../../src/lib/progress-rate";

const MB = 1024 * 1024;
const TOTAL = 100_000 * MB;

describe("the speed and the time left of a phase", () => {
  let tracker = newRateTracker();
  let now = 0;
  let doneBytes = 0;

  beforeEach(() => {
    tracker = newRateTracker();
    now = 1_000_000;
    doneBytes = 0;
  });

  const update = (isActive = true) => updateRate(tracker, now, { doneBytes, totalBytes: TOTAL, isActive });

  /** Lets the phase go on at a steady speed, with two updates a second as on the page, and returns the last one. */
  function runFor(seconds: number, bytesPerSec: number): ReturnType<typeof updateRate> {
    let shown = update();
    for (let i = 0; i < seconds * 2; i++) {
      now += 500;
      doneBytes += bytesPerSec / 2;
      shown = update();
    }
    return shown;
  }

  it("shows nothing for a phase that has not begun", () => {
    expect(update(false)).toEqual({ bytesPerSec: 0, timeLeft: "—" });
    expect(runFor(60, 0)).toEqual({ bytesPerSec: 0, timeLeft: "—" });
  });

  it("goes by the speed of the last seconds, not of the whole phase", () => {
    expect(runFor(60, 10 * MB).bytesPerSec / MB).toBeCloseTo(10, 1);
    // It follows a change within seconds, but does not jump.
    expect(runFor(1, 40 * MB).bytesPerSec / MB).toBeCloseTo(18.5, 1);
    expect(runFor(20, 40 * MB).bytesPerSec / MB).toBeCloseTo(40, 0);
  });

  it("does not take a burst of updates for a change of the speed", () => {
    const { bytesPerSec } = runFor(60, 10 * MB);
    for (let i = 0; i < 10; i++) {
      now += 20;
      doneBytes += 5 * MB;
      expect(update().bytesPerSec).toBe(bytesPerSec);
    }
    now += 300; // by then 50 MB in half a second
    expect(update().bytesPerSec).toBeGreaterThan(bytesPerSec);
  });

  it("gives a time only after half a minute of progress, however long the phase waited before", () => {
    runFor(120, 0);
    expect(runFor(30, 100 * MB).timeLeft).toBe("estimating…");
    expect(runFor(0.5, 100 * MB).timeLeft).toMatch(/^~16 minutes/);
  });

  it("freezes when nothing is being worked on any more, as after a Cancel, and goes on from there", () => {
    const { bytesPerSec } = runFor(60, 10 * MB);
    now += 1000;
    expect(update(false)).toEqual({ bytesPerSec, timeLeft: "—" });
    now += 600_000;
    expect(update(false)).toEqual({ bytesPerSec, timeLeft: "—" });
    // Neither the pause itself counts, nor what was credited meanwhile without being worked on.
    doneBytes += 5000 * MB;
    expect(runFor(1, 10 * MB).bytesPerSec / MB).toBeCloseTo(10, 1);
  });

  it("is done with the last byte, and keeps the last speed", () => {
    const { bytesPerSec } = runFor(60, 10 * MB);
    doneBytes = TOTAL;
    now += 1000;
    expect(update(false)).toEqual({ bytesPerSec, timeLeft: "done" });
  });
});
