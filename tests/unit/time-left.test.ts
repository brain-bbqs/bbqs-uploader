import { describe, expect, it } from "vitest";
import { SLOW_TRANSFER } from "../../src/lib/slow-transfer";
import { createTimeLeftEstimate, type BatchPace } from "../../src/lib/time-left";

const MB = 1_000_000;
const TINY = 2000;
const IMAGE = 8 * MB;
const HOUR = 60 * 60;
const UPLOADS = 8;
const NOTHING_KNOWN: BatchPace = { hash: null, upload: null, uploadBytesPerSec: null };

interface Options {
  /** Before the bytes of a file, and the same again after them. */
  requestSeconds?: number;
  /** For each upload. A large file is sent at 100 MB/s. */
  bytesPerSec?: number;
}

/** Sends files in several uploads side by side, a step a second. */
function startBatch(...sizes: number[]) {
  const estimate = createTimeLeftEstimate(UPLOADS);
  for (const size of sizes) estimate.add(size, 1);
  let now = 0;
  let next = 0;
  let filesLeft = sizes.length;
  let options: Required<Options> = { requestSeconds: 1, bytesPerSec: MB };

  function* upload(): Generator<undefined> {
    while (next < sizes.length) {
      const size = sizes[next++];
      const timed = estimate.start(now, size);
      for (let second = 0; second < options.requestSeconds; second++) yield;
      timed.sent(now, 0);
      const isLarge = size >= SLOW_TRANSFER.largeFileBytes;
      const steps = Math.round(size / (isLarge ? 100 * MB : options.bytesPerSec));
      for (let step = 1; step <= steps; step++) {
        yield;
        timed.sent(now, (size * 0.999 * step) / steps);
      }
      for (let second = 0; second < options.requestSeconds; second++) yield;
      timed.done(now);
      estimate.add(size, -1);
      filesLeft--;
    }
  }
  const uploads = Array.from({ length: UPLOADS }, upload);
  for (const each of uploads) each.next();

  function run(seconds: number, changed: Options = {}): void {
    options = { ...options, ...changed };
    for (let second = 0; second < seconds; second++) {
      now += 1000;
      for (const each of uploads) each.next();
    }
  }

  return {
    estimate,
    run,
    sleep: (seconds: number) => (now += seconds * 1000),
    left: (pace: Partial<BatchPace> = {}) => estimate.timeLeft({ ...NOTHING_KNOWN, ...pace }),
    /** How long the rest really takes. */
    runToEnd(): number {
      const start = now;
      while (filesLeft > 0) run(1);
      return (now - start) / 1000;
    },
  };
}
const files = (count: number, size: number) => Array<number>(count).fill(size);

/** Whether an estimate is right by a tenth. */
function expectRight(estimated: { seconds: number; isMinimum: boolean }, seconds: number): void {
  expect(estimated.isMinimum).toBe(false);
  expect(estimated.seconds / seconds).toBeGreaterThan(0.9);
  expect(estimated.seconds / seconds).toBeLessThan(1.1);
}

describe("createTimeLeftEstimate", () => {
  it("goes by the number of small files once some were sent for a minute", () => {
    const { run, left, runToEnd } = startBatch(...files(5000, TINY));
    run(59);
    expect(left()).toEqual({ seconds: 0, isMinimum: true });
    run(1);
    expectRight(left(), runToEnd());
  });

  it("goes by both the number and the size of the other files", () => {
    const { run, left, runToEnd } = startBatch(...files(1500, IMAGE), ...files(200, 40 * MB));
    run(65);
    expectRight(left(), runToEnd());
  });

  it("goes by both for small files as well, which take long for their bytes on a slow connection", () => {
    const { run, left, runToEnd } = startBatch(...files(5000, 250_000));
    run(65, { bytesPerSec: 50_000 });
    // Each upload takes seven seconds for a file.
    expectRight(left({ uploadBytesPerSec: (UPLOADS * 250_000) / 7 }), runToEnd());
  });

  it("does not take the speed of a large file next to them for that of the others", () => {
    const { run, left, runToEnd } = startBatch(10_000 * MB, ...files(1500, IMAGE));
    run(65);
    expectRight(left(), runToEnd());
  });

  it("takes neither for the other when files of one kind come before those of another", () => {
    // By the pace of the images, the tiny files alone would take more than an hour.
    const { run, left, runToEnd } = startBatch(...files(1000, IMAGE), ...files(4000, TINY));
    run(600);
    expectRight(left(), runToEnd());
  });

  it("gives a minimum while the files with most of the bytes that are left have not been sent for a minute", () => {
    const { run, left, runToEnd } = startBatch(...files(4000, TINY), ...files(2000, IMAGE));
    // Even a tiny file can take a while when the connection is busy.
    run(60, { bytesPerSec: TINY });
    // The requests of all that are left, at two seconds each.
    expect(left().seconds).toBeCloseTo(((6000 - 160) * 2) / UPLOADS, -1);
    expect(left().isMinimum).toBe(true);
    run(1430);
    run(60, { bytesPerSec: MB });
    expect(left().isMinimum).toBe(true);
    run(20);
    expectRight(left(), runToEnd());
  });

  it("is that of the part that takes longest", () => {
    const { run, left } = startBatch(...files(5000, TINY));
    run(65);
    expect(left({ upload: 2 * HOUR })).toEqual({ seconds: 2 * HOUR, isMinimum: false });
    expect(left({ upload: 2 * HOUR, hash: 3 * HOUR })).toEqual({ seconds: 3 * HOUR, isMinimum: false });
    expect(left({ upload: 60, hash: 60 }).seconds).toBeGreaterThan(1000);
  });

  it("goes by the speed of the large files while most of the bytes are theirs", () => {
    const { estimate, run, left } = startBatch(...files(5000, TINY));
    const { largeFileBytes } = SLOW_TRANSFER;
    estimate.add(largeFileBytes, 1);
    run(65);
    expect(left().isMinimum).toBe(true);
    expect(left({ upload: 2 * HOUR })).toEqual({ seconds: 2 * HOUR, isMinimum: false });
    // One that failed or was cancelled.
    estimate.add(largeFileBytes, -1);
    expect(left().isMinimum).toBe(false);
  });

  it("counts the bytes of small files by the file, and those of others by their size", () => {
    const { smallFileBytes } = SLOW_TRANSFER;
    // Two seconds for the requests of a file, and ten for the bytes of the first ones.
    for (const [first, then, seconds] of [
      [smallFileBytes - 1, TINY, 2 + 10],
      [smallFileBytes, 10 * smallFileBytes, 2 + 100],
    ]) {
      const { run, left } = startBatch(...files(400, first), ...files(600, then));
      run(600, { bytesPerSec: smallFileBytes / 10 });
      expect(left().seconds / ((600 * seconds) / UPLOADS)).toBeCloseTo(1, 1);
    }
  });

  it.each([TINY, IMAGE])(
    "takes files of %d bytes that wait for the connection for no slower than all that is sent",
    (size) => {
      const { run, left } = startBatch(...files(10_000, size));
      run(200, { bytesPerSec: size / 100 });
      expect(left().seconds).toBeGreaterThan(24 * HOUR);
      expect(left({ uploadBytesPerSec: 50 * MB }).seconds).toBeLessThan(2 * HOUR);
    },
  );

  it("does not count the time in which the computer sleeps", () => {
    const { run, sleep, left, runToEnd } = startBatch(...files(1500, IMAGE));
    run(65);
    sleep(8 * HOUR);
    run(5);
    expectRight(left(), runToEnd());
  });

  it("follows a lasting change within minutes, of the archive or of the connection", () => {
    const changes: [number, Options, Options][] = [
      [TINY, { requestSeconds: 1 }, { requestSeconds: 3 }],
      [250_000, { bytesPerSec: 250_000 }, { bytesPerSec: 25_000 }],
      [IMAGE, { bytesPerSec: MB }, { bytesPerSec: MB / 4 }],
    ];
    for (const [size, before, after] of changes) {
      const { run, left, runToEnd } = startBatch(...files(30_000, size));
      run(600, before);
      run(1800, after);
      expectRight(left(), runToEnd());
    }
  });

  it("counts all the time of a file as requests when the archive already has its content, and none of a failed one", () => {
    const estimate = createTimeLeftEstimate(1);
    estimate.add(IMAGE, 1);
    for (let at = 0; at < 120_000; at += 2000) {
      const known = estimate.start(at, IMAGE);
      estimate.start(at, IMAGE).sent(at + 1000, 0);
      known.done(at + 2000);
    }
    const { seconds, isMinimum } = estimate.timeLeft(NOTHING_KNOWN);
    expect(seconds).toBeCloseTo(2);
    expect(isMinimum).toBe(true);
  });
});
