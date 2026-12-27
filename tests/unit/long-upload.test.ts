import { describe, expect, it } from "vitest";
import { batchTimeLeft, createLongUploadNote, createStallWatch } from "../../src/lib/long-upload";

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

describe("createStallWatch", () => {
  /** Looks twice a second for `seconds`, like the page does, and returns the last verdict. */
  function startWatch() {
    const watch = createStallWatch();
    let now = 5000;
    return {
      watch,
      skip: (seconds: number) => (now += seconds * 1000),
      sent: () => watch.sent(now),
      run(seconds: number, sending = true, stepMs = 500): boolean {
        let stalled = false;
        for (let ms = 0; ms < seconds * 1000; ms += stepMs) {
          now += stepMs;
          stalled = watch.check(now, sending);
        }
        return stalled;
      },
    };
  }

  it("speaks up after two minutes without anything sent, until something is", () => {
    const { sent, run } = startWatch();
    run(1);
    expect(run(118)).toBe(false);
    expect(run(2)).toBe(true);
    sent();
    expect(run(119)).toBe(false);
    expect(run(1)).toBe(true);
  });

  it("does not count time without a file that has parts to send", () => {
    const { run } = startWatch();
    expect(run(100)).toBe(false);
    expect(run(600, false)).toBe(false);
    expect(run(119)).toBe(false);
  });

  it("does not count time in which the computer slept, but does count a hidden tab", () => {
    const { run, skip } = startWatch();
    run(10);
    skip(8 * HOUR);
    expect(run(60)).toBe(false);
    expect(run(60, true, 60_000)).toBe(true);
  });

  it("waits the full two minutes in a hidden tab, where it looks once a minute", () => {
    const { sent, skip, run } = startWatch();
    run(60, true, 60_000);
    skip(59);
    sent();
    expect(run(1, true, 1000)).toBe(false);
    expect(run(60, true, 60_000)).toBe(false);
    expect(run(60, true, 60_000)).toBe(true);
  });

  it("starts over on reset()", () => {
    const { watch, run } = startWatch();
    expect(run(130)).toBe(true);
    watch.reset();
    expect(run(100)).toBe(false);
  });
});

describe("batchTimeLeft", () => {
  it("is the rest of the scan as a minimum while that runs, whatever the upload's estimate", () => {
    expect(batchTimeLeft(true, 3 * HOUR, null)).toEqual({ seconds: 3 * HOUR, isMinimum: true });
    expect(batchTimeLeft(true, 3 * HOUR, 80 * HOUR)).toEqual({ seconds: 3 * HOUR, isMinimum: true });
    expect(batchTimeLeft(true, null, 80 * HOUR)).toEqual({ seconds: 0, isMinimum: true });
  });

  it("is the upload's estimate after the scan, once there is one", () => {
    expect(batchTimeLeft(false, null, null)).toEqual({ seconds: 0, isMinimum: true });
    expect(batchTimeLeft(false, null, 8 * HOUR)).toEqual({ seconds: 8 * HOUR, isMinimum: false });
  });
});

describe("createLongUploadNote", () => {
  const about = (seconds: number) => ({ seconds, isMinimum: false });

  it("asks to keep the tab open and the computer awake, with the time in hours or days", () => {
    const note = (seconds: number, isMinimum = false) => createLongUploadNote().update({ seconds, isMinimum });
    expect(note(14.2 * HOUR)).toBe("About 14 hours left. Keep this tab open and your computer awake.");
    expect(note(14.9 * HOUR, true)).toBe("At least 14 hours left. Keep this tab open and your computer awake.");
    expect(note(1.1 * HOUR)).toMatch(/^About 1 hour left\./);
    expect(note(47 * HOUR)).toMatch(/^About 47 hours left\./);
    expect(note(3.2 * DAY)).toMatch(/^About 3 days left\./);
    expect(note(3.9 * DAY, true)).toMatch(/^At least 3 days left\./);
  });

  it("says nothing with an hour or less left, and once shown stays until 40 minutes", () => {
    const note = createLongUploadNote();
    expect(note.update(about(HOUR))).toBeNull();
    expect(note.update(about(HOUR + 1))).toMatch(/^About 1 hour left\./);
    expect(note.update(about(41 * MINUTE))).toMatch(/^About 1 hour left\./);
    expect(note.update(about(39 * MINUTE))).toBeNull();
    expect(note.update(about(50 * MINUTE))).toBeNull();
    expect(note.update(null)).toBeNull();
  });

  it("does not jump between two numbers when the time left wavers", () => {
    const note = createLongUploadNote();
    const said = [14.4, 14.6, 14.4, 13.4, 14.6].map((hours) => note.update(about(hours * HOUR)));
    expect(new Set(said).size).toBe(1);
    expect(note.update(about(12.5 * HOUR))).toMatch(/^About 13 hours left\./);
    expect(note.update(about(5 * HOUR))).toMatch(/^About 5 hours left\./);
    expect(note.update(about(4.2 * HOUR))).toMatch(/^About 4 hours left\./);
    expect(note.update(about(40 * HOUR))).toMatch(/^About 40 hours left\./);
    expect(note.update(about(36.5 * HOUR))).toMatch(/^About 40 hours left\./);
    expect(note.update(about(35.5 * HOUR))).toMatch(/^About 36 hours left\./);
  });

  it("changes from a minimum to an estimate as soon as it can", () => {
    const note = createLongUploadNote();
    expect(note.update({ seconds: 5 * HOUR, isMinimum: true })).toMatch(/^At least 5 hours left\./);
    expect(note.update(about(5.1 * HOUR))).toMatch(/^About 5 hours left\./);
  });

  it("never claims more than the minimum that is left, and does not take it back at every change", () => {
    const note = createLongUploadNote();
    const minimumOf = (hours: number) => note.update({ seconds: hours * HOUR, isMinimum: true });
    expect(minimumOf(3.05)).toMatch(/^At least 3 hours left\./);
    expect(minimumOf(2.95)).toMatch(/^At least 2 hours left\./);
    expect(minimumOf(3.05)).toMatch(/^At least 2 hours left\./);
    expect(minimumOf(3.3)).toMatch(/^At least 3 hours left\./);
  });

  it("keeps asking without a time once a minimum is below an hour, but does not start with one", () => {
    const note = createLongUploadNote();
    const minimumOf = (seconds: number) => note.update({ seconds, isMinimum: true });
    expect(minimumOf(HOUR)).toBeNull();
    expect(minimumOf(HOUR + 1)).toMatch(/^At least 1 hour left\./);
    expect(minimumOf(HOUR - 1)).toBe("Keep this tab open and your computer awake.");
    expect(minimumOf(0)).toBe("Keep this tab open and your computer awake.");
    expect(note.update(about(5 * HOUR))).toMatch(/^About 5 hours left\./);
    expect(minimumOf(0)).toBe("Keep this tab open and your computer awake.");
    expect(note.update(about(30 * MINUTE))).toBeNull();
  });
});
