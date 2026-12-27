import { describe, expect, it } from "vitest";
import {
  SLOW_TRANSFER,
  createSlowTransferMonitor,
  slowTransferMessage,
  type PhaseProgress,
  type SlowTransfer,
  type TransferSide,
} from "../../src/lib/slow-transfer";

const MB = 1_000_000;
const GB = 1000 * MB;
const LARGE_FILE = 200 * GB;
const SMALL_FILE = 9 * MB;
// So much left that only the tests that set it apart run into the one-hour rule.
const PLENTY = 100_000 * GB;

const OVER: PhaseProgress = { status: "over", bytesLeft: 0 };

interface Moving {
  bytesPerSec: number;
  bytesLeft?: number;
  fileSize?: number;
  status?: PhaseProgress["status"];
}

/** A batch on a clock of its own, moved along and checked twice a second as the page does. */
function startBatch() {
  const monitor = createSlowTransferMonitor();
  let now = 5000;

  function check(sides: Partial<Record<TransferSide, Moving>>): SlowTransfer | null {
    const progressOf = (side: TransferSide): PhaseProgress => {
      const moving = sides[side];
      return moving ? { status: moving.status ?? "running", bytesLeft: moving.bytesLeft ?? PLENTY } : OVER;
    };
    return monitor.check(now, { drive: progressOf("drive"), network: progressOf("network") });
  }

  function addBytes(side: TransferSide, bytes: number, fileSize = LARGE_FILE): void {
    monitor.addBytes(now, side, bytes, fileSize);
  }

  return {
    skip: (seconds: number) => (now += seconds * 1000),
    check,
    addBytes,
    reset: () => monitor.reset(),
    /** Moves both sides along for `seconds` and returns what the monitor said at every check. */
    run(
      seconds: number,
      sides: Partial<Record<TransferSide, Moving>>,
      stepSec = 0.5,
      checkEverySec = stepSec,
    ): (SlowTransfer | null)[] {
      const seen = [check(sides)];
      for (let t = stepSec; t < seconds + stepSec; t += stepSec) {
        now += stepSec * 1000;
        for (const side of ["drive", "network"] as const) {
          const moving = sides[side];
          if (moving) addBytes(side, moving.bytesPerSec * stepSec, moving.fileSize);
        }
        if (t % checkEverySec === 0) seen.push(check(sides));
      }
      return seen;
    },
  };
}

describe("createSlowTransferMonitor", () => {
  it.each(["drive", "network"] as const)("says nothing about the %s before it has a full window", (side) => {
    const batch = startBatch();
    expect(batch.run(59.5, { [side]: { bytesPerSec: 4 * MB } }).every((slow) => slow === null)).toBe(true);
    expect(batch.run(0.5, { [side]: { bytesPerSec: 4 * MB } }).at(-1)).toMatchObject({ side, bytesPerSec: 4 * MB });
  });

  it.each([
    ["network", SLOW_TRANSFER.networkBytesPerSec],
    ["drive", SLOW_TRANSFER.driveBytesPerSec],
  ] as const)("holds the %s to its own limit", (side, limit) => {
    expect(
      startBatch()
        .run(120, { [side]: { bytesPerSec: limit * 0.99 } })
        .at(-1),
    ).toMatchObject({ side });
    expect(
      startBatch()
        .run(120, { [side]: { bytesPerSec: limit } })
        .at(-1),
    ).toBeNull();
  });

  it("only speaks up when more than an hour is left at that speed", () => {
    const anHour = 4 * MB * 3600;
    const network = { bytesPerSec: 4 * MB };
    expect(
      startBatch()
        .run(120, { network: { ...network, bytesLeft: anHour } })
        .at(-1),
    ).toBeNull();
    expect(
      startBatch()
        .run(120, { network: { ...network, bytesLeft: anHour + 4 * MB } })
        .at(-1),
    ).toMatchObject({
      side: "network",
    });
  });

  it("keeps the hint when less than an hour is left by then", () => {
    const batch = startBatch();
    batch.run(61, { network: { bytesPerSec: 4 * MB } });
    expect(batch.run(10, { network: { bytesPerSec: 4 * MB, bytesLeft: 100 * MB } }).at(-1)).not.toBeNull();
  });

  it("says nothing when small files set the pace", () => {
    const small = { bytesPerSec: 4 * MB, fileSize: SMALL_FILE };
    expect(startBatch().run(120, { network: small }).at(-1)).toBeNull();
    const justLarge = { bytesPerSec: 4 * MB, fileSize: SLOW_TRANSFER.largeFileBytes };
    expect(startBatch().run(120, { network: justLarge }).at(-1)).not.toBeNull();
  });

  it("goes away once small files set the pace", () => {
    const batch = startBatch();
    batch.run(61, { network: { bytesPerSec: 10 * MB } });
    expect(batch.run(30, { network: { bytesPerSec: 9 * MB, fileSize: SMALL_FILE } }).at(-1)).not.toBeNull();
    expect(batch.run(20, { network: { bytesPerSec: 9 * MB, fileSize: SMALL_FILE } }).at(-1)).toBeNull();
  });

  it.each([
    [2, null],
    [3, "network"],
  ])("needs large files to be half of what moved: %i MB/s of 6", (largeMBps, side) => {
    const batch = startBatch();
    const sides = { network: { bytesPerSec: largeMBps * MB } };
    for (let t = 0; t < 61; t++) {
      batch.addBytes("network", (6 - largeMBps) * MB, SMALL_FILE);
      batch.run(1, sides, 1);
    }
    expect(batch.check(sides)?.side ?? null).toBe(side);
  });

  it("averages, so that neither a burst nor a dip decides", () => {
    const dip = startBatch();
    dip.run(60, { network: { bytesPerSec: 40 * MB } });
    expect(dip.run(20, { network: { bytesPerSec: 4 * MB } }).every((slow) => slow === null)).toBe(true);
    expect(dip.run(45, { network: { bytesPerSec: 4 * MB } }).at(-1)).toMatchObject({ side: "network" });

    // A burst can only raise the average.
    const burst = startBatch();
    burst.addBytes("drive", 1);
    burst.check({ drive: { bytesPerSec: 0 } });
    burst.addBytes("drive", 50 * GB);
    expect(burst.run(59, { drive: { bytesPerSec: 4 * MB } }).at(-1)).toBeNull();
  });

  it("stays until the speed is well past the limit, then needs a slow window again", () => {
    const batch = startBatch();
    batch.run(61, { network: { bytesPerSec: 4 * MB } });
    const limit = SLOW_TRANSFER.networkBytesPerSec;
    expect(batch.run(120, { network: { bytesPerSec: limit * 1.4 } }).at(-1)).not.toBeNull();
    expect(batch.run(120, { network: { bytesPerSec: limit * 1.5 } }).at(-1)).toBeNull();
    expect(batch.run(120, { network: { bytesPerSec: limit * 1.4 } }).at(-1)).toBeNull();
    expect(batch.run(120, { network: { bytesPerSec: limit * 0.9 } }).at(-1)).not.toBeNull();
  });

  it("restates the speed only when it is off by a quarter", () => {
    const batch = startBatch();
    batch.run(61, { network: { bytesPerSec: 4 * MB } });
    expect(batch.run(120, { network: { bytesPerSec: 4.8 * MB } }).at(-1)?.bytesPerSec).toBe(4 * MB);
    // On its way to 6 MB/s the average passes 5, a quarter more than was said; 6 is not that far off 5.
    const speeds = batch.run(120, { network: { bytesPerSec: 6 * MB } }).map((slow) => slow!.bytesPerSec);
    expect([...new Set(speeds)]).toEqual([4 * MB, 5 * MB]);
  });

  it("keeps whatever it said through a standstill", () => {
    const quiet = startBatch();
    expect(quiet.run(180, { network: { bytesPerSec: 0 } }).at(-1)).toBeNull();

    const slow = startBatch();
    slow.run(61, { network: { bytesPerSec: 4 * MB } });
    const seen = [30, 50, 180].flatMap((seconds) => [
      ...slow.run(seconds, { network: { bytesPerSec: 0 } }),
      ...slow.run(20, { network: { bytesPerSec: 4 * MB } }),
    ]);
    expect(new Set(seen.map((said) => said?.bytesPerSec))).toEqual(new Set([4 * MB]));
  });

  it.each([31, 50, 90])("says nothing about a fast upload that sends nothing for %i seconds", (seconds) => {
    const batch = startBatch();
    const seen = [
      ...batch.run(61, { network: { bytesPerSec: 25 * MB } }),
      ...batch.run(seconds, { network: { bytesPerSec: 0 } }),
      ...batch.run(61, { network: { bytesPerSec: 25 * MB } }),
    ];
    expect(seen.every((slow) => slow === null)).toBe(true);
  });

  it("hears a drive so slow that its workers are silent for half a minute between their chunks", () => {
    // Eight chunks of 16 MB at a time.
    const drive = { bytesPerSec: 4 * MB };
    expect(startBatch().run(128, { drive }, 32).at(-1)).toMatchObject({ side: "drive", bytesPerSec: 4 * MB });
  });

  it("does not take an upload for slower because parts start over", () => {
    const slow = startBatch();
    slow.run(61, { network: { bytesPerSec: 4 * MB } });
    slow.addBytes("network", -10 * GB);
    expect(slow.run(30, { network: { bytesPerSec: 4 * MB } }).at(-1)).toMatchObject({ bytesPerSec: 4 * MB });

    // As after the computer slept, when every part on its way starts over.
    const fast = startBatch();
    fast.run(61, { network: { bytesPerSec: 20 * MB } });
    fast.skip(3600);
    fast.addBytes("network", -900 * MB);
    expect(fast.run(61, { network: { bytesPerSec: 20 * MB } }).every((said) => said === null)).toBe(true);
  });

  it("does not count the time an upload waits for the next file's scan", () => {
    // 100 MB/s in bursts of 5 seconds with 55 seconds of waiting: 8 MB/s by the wall clock.
    const batch = startBatch();
    const seen: (SlowTransfer | null)[] = [];
    for (let i = 0; i < 20; i++) {
      seen.push(...batch.run(5, { network: { bytesPerSec: 100 * MB } }));
      seen.push(...batch.run(55, { network: { bytesPerSec: 0, status: "waiting" } }));
    }
    expect(seen.every((slow) => slow === null)).toBe(true);

    const slow = startBatch();
    slow.run(61, { network: { bytesPerSec: 4 * MB } });
    expect(slow.run(600, { network: { bytesPerSec: 0, status: "waiting" } }).at(-1)).not.toBeNull();
  });

  it("copes with a hidden tab, which may check only once a minute", () => {
    const seen = startBatch().run(180, { network: { bytesPerSec: 4 * MB } }, 0.5, 60);
    expect(seen).toHaveLength(4);
    expect(seen.at(-1)).toMatchObject({ bytesPerSec: 4 * MB });
  });

  it.each([90, 8 * 3600])("does not count %i seconds in which the computer slept", (seconds) => {
    const both = { drive: { bytesPerSec: 100 * MB }, network: { bytesPerSec: 100 * MB } };
    const batch = startBatch();
    batch.run(61, both);
    batch.skip(seconds);
    expect(batch.run(61, both).every((slow) => slow === null)).toBe(true);
  });

  it.each([
    ["is over", { bytesPerSec: 0, status: "over" as const }],
    ["has nothing left", { bytesPerSec: 0, bytesLeft: 0 }],
  ])("forgets a phase that %s, and measures the next one afresh", (_, ended) => {
    const batch = startBatch();
    batch.run(61, { network: { bytesPerSec: 4 * MB } });
    expect(batch.check({ network: ended })).toBeNull();
    expect(batch.run(59, { network: { bytesPerSec: 4 * MB } }).at(-1)).toBeNull();
    expect(batch.run(2, { network: { bytesPerSec: 4 * MB } }).at(-1)).not.toBeNull();
  });

  it("reset() forgets both sides", () => {
    const batch = startBatch();
    const both = { drive: { bytesPerSec: 10 * MB }, network: { bytesPerSec: 4 * MB } };
    batch.run(61, both);
    batch.reset();
    expect(batch.run(59, both).at(-1)).toBeNull();
  });

  describe("what it says about the drive when the upload is slow", () => {
    const upload = { network: { bytesPerSec: 4 * MB } };
    const SCAN_DONE_AT = 300;

    /** A scan at `bytesPerSec` for some seconds, and then a slow upload for a full window. */
    function uploadAfterScan(bytesPerSec: number, seconds = SCAN_DONE_AT) {
      const batch = startBatch();
      batch.run(seconds, { drive: { bytesPerSec } });
      batch.check({});
      return { batch, slow: batch.run(61, upload).at(-1) };
    }

    it("rules the drive out once the scan has read three times as fast", () => {
      expect(uploadAfterScan(12 * MB).slow).toMatchObject({ side: "network", driveRuledOut: true });
      expect(uploadAfterScan(11.9 * MB).slow).toMatchObject({ side: "network", driveRuledOut: false });
    });

    it("does not judge a drive that has hardly been read", () => {
      const seconds = SLOW_TRANSFER.minReadBytes / (500 * MB);
      expect(uploadAfterScan(500 * MB, seconds).slow).toMatchObject({ driveRuledOut: true });
      expect(uploadAfterScan(500 * MB, seconds - 0.5).slow).toMatchObject({ driveRuledOut: false });
      expect(startBatch().run(61, upload).at(-1)).toMatchObject({ driveRuledOut: false });
    });

    it("does not judge the drive while the scan reads from it, or did so within the last minute", () => {
      const batch = startBatch();
      const scanning = { drive: { bytesPerSec: 500 * MB }, ...upload };
      expect(batch.run(120, scanning).at(-1)).toMatchObject({ side: "network", driveRuledOut: false });
      expect(batch.run(59, upload).at(-1)).toMatchObject({ side: "network", driveRuledOut: false });
      expect(batch.run(2, upload).at(-1)).toMatchObject({ side: "network", driveRuledOut: true });
      expect(batch.run(10, scanning).at(-1)).toMatchObject({ side: "network", driveRuledOut: false });
    });

    it("does not go back and forth when the scan was only just fast enough", () => {
      const { batch, slow } = uploadAfterScan(12 * MB);
      expect(slow).toMatchObject({ driveRuledOut: true });
      // 5 MB/s would have needed a scan at 15 to begin with, and keeps the verdict down to 10.
      expect(batch.run(61, { network: { bytesPerSec: 5 * MB } }).at(-1)).toMatchObject({ driveRuledOut: true });
      expect(batch.run(61, { network: { bytesPerSec: 6.5 * MB } }).at(-1)).toMatchObject({ driveRuledOut: false });
    });

    it("does not take a scan for faster because the computer slept through part of it", () => {
      const batch = startBatch();
      const drive = { bytesPerSec: 8 * MB };
      for (let i = 0; i < 10; i++) {
        batch.run(30, { drive });
        batch.skip(8 * 3600);
        batch.addBytes("drive", 10 * GB);
      }
      batch.check({});
      expect(batch.run(61, upload).at(-1)).toMatchObject({ driveRuledOut: false });
    });

    it("does not take a scan for slower either, because of a sleep or of a batch before a reset()", () => {
      const drive = { bytesPerSec: 500 * MB };
      const slept = startBatch();
      slept.run(30, { drive });
      slept.skip(8 * 3600);
      slept.run(30, { drive });
      slept.check({});
      expect(slept.run(61, upload).at(-1)).toMatchObject({ driveRuledOut: true });

      const { batch } = uploadAfterScan(5 * MB, 3600);
      batch.reset();
      batch.run(30, { drive });
      batch.check({});
      expect(batch.run(61, upload).at(-1)).toMatchObject({ driveRuledOut: true });
    });

    describe("with a scan at 25 MB/s, which rules nothing out for an upload at 9.5", () => {
      const scan = { bytesPerSec: 25 * MB };
      const network = { bytesPerSec: 9.5 * MB };

      function verdictsAfter(disturb: (batch: ReturnType<typeof startBatch>) => void, during = network) {
        const batch = startBatch();
        batch.run(120, { drive: scan, network: during });
        disturb(batch);
        const said = batch.run(600, { network });
        expect(said.at(-1)).toMatchObject({ side: "network" });
        return new Set(said.map((slow) => slow?.driveRuledOut ?? null));
      }

      it("goes by the measured speed, not by the one it stated", () => {
        // On its way up from 4 MB/s the hint stops at a speed that the scan was three times as fast as.
        expect(verdictsAfter(() => {}, { bytesPerSec: 4 * MB })).not.toContain(true);
      });

      it("is not misled by parts that start over", () => {
        const startOver = (batch: ReturnType<typeof startBatch>) => {
          batch.run(120, { network });
          batch.addBytes("network", -400 * MB);
        };
        expect(verdictsAfter(startOver)).not.toContain(true);
      });

      it("is not misled by a sleep right after the scan", () => {
        const sleep = (batch: ReturnType<typeof startBatch>) => {
          batch.run(5, { network });
          batch.skip(3600);
        };
        expect(verdictsAfter(sleep, { bytesPerSec: 4 * MB })).not.toContain(true);
      });
    });

    it("never says it of a slow scan, and forgets it on reset()", () => {
      const drive = { bytesPerSec: 30 * MB };
      expect(startBatch().run(61, { drive }).at(-1)).toMatchObject({ side: "drive", driveRuledOut: false });
      const { batch } = uploadAfterScan(500 * MB);
      batch.reset();
      expect(batch.run(61, upload).at(-1)).toMatchObject({ driveRuledOut: false });
    });
  });

  it("does not count the time of small files against the large one after them", () => {
    const batch = startBatch();
    batch.run(50, { drive: { bytesPerSec: 1 * MB, fileSize: SMALL_FILE } });
    expect(batch.run(120, { drive: { bytesPerSec: 200 * MB } }).every((slow) => slow === null)).toBe(true);
  });

  describe("with a scan that is slow because of the upload next to it", () => {
    const drive = { bytesPerSec: 55 * MB, bytesLeft: 900 * GB };
    const upload = { bytesPerSec: 45 * MB, bytesLeft: 1000 * GB };

    it("does not blame the drive while the upload takes longer, as a faster one would not help", () => {
      expect(
        startBatch()
          .run(600, { drive, network: upload })
          .every((slow) => slow === null),
      ).toBe(true);
    });

    it("leaves the cause open when the drive is slow even for the two together", () => {
      const batch = startBatch();
      const slowDrive = { bytesPerSec: 30 * MB, bytesLeft: 900 * GB };
      const next = (bytesPerSec: number) => batch.run(600, { drive: slowDrive, network: { ...upload, bytesPerSec } });
      const said = next(20 * MB).at(-1)!;
      expect(said).toMatchObject({ side: "network", driveRuledOut: false });
      expect(said.bytesPerSec / MB).toBeCloseTo(20, 0);
      // Once shown, it takes clearly more to end that.
      expect(next(40 * MB).at(-1)).toMatchObject({ side: "network" });
      expect(next(80 * MB).at(-1)).not.toMatchObject({ side: "network" });
    });

    it("does blame it when the upload would be done first", () => {
      const network = { ...upload, bytesLeft: 700 * GB };
      expect(startBatch().run(61, { drive, network }).at(-1)).toMatchObject({ side: "drive" });
    });

    it("waits for the speed of an upload that has just started", () => {
      const batch = startBatch();
      batch.run(300, { drive: { ...drive, bytesPerSec: 100 * MB } });
      expect(batch.run(600, { drive, network: upload }).every((slow) => slow === null)).toBe(true);
    });

    it("blames a drive that is slow even for both while only small files are sent next to it", () => {
      const batch = startBatch();
      const smallFiles = { bytesPerSec: 0.1 * MB, bytesLeft: 900 * GB, fileSize: 100_000 };
      const next = (bytesPerSec: number) => batch.run(600, { drive: { ...drive, bytesPerSec }, network: smallFiles });
      const said = next(30 * MB);
      expect(said.slice(0, 120).every((slow) => slow === null)).toBe(true);
      expect(said.at(-1)).toMatchObject({ side: "drive" });
    });

    it("does not blame it next to smaller files either when the two together read enough", () => {
      const batch = startBatch();
      const said = batch.run(600, { drive, network: { ...upload, fileSize: 8 * MB } });
      expect(said.every((slow) => slow === null)).toBe(true);
    });

    it("keeps blaming the drive until the upload clearly takes longer", () => {
      const batch = startBatch();
      batch.run(61, { drive });
      expect(batch.run(61, { drive, network: upload }).at(-1)).toMatchObject({ side: "drive" });
      expect(batch.run(2, { drive, network: { ...upload, bytesLeft: 1500 * GB } }).at(-1)).toBeNull();
    });
  });

  describe("with both sides slow", () => {
    it("names the one with the longer time left", () => {
      const drive = { bytesPerSec: 30 * MB, bytesLeft: 1000 * GB };
      const slowNetwork = { bytesPerSec: 4 * MB, bytesLeft: 1000 * GB };
      expect(startBatch().run(61, { drive, network: slowNetwork }).at(-1)).toMatchObject({ side: "network" });
      const littleToSend = { bytesPerSec: 4 * MB, bytesLeft: 20 * GB };
      expect(startBatch().run(61, { drive, network: littleToSend }).at(-1)).toMatchObject({ side: "drive" });
    });

    it("does not move to an upload for one slow minute, in which it may only have waited for the scan", () => {
      const batch = startBatch();
      const drive = { bytesPerSec: 30 * MB, bytesLeft: 1000 * GB };
      const upload = (bytesPerSec: number) => ({ bytesPerSec, bytesLeft: 1000 * GB });
      batch.run(1200, { drive, network: upload(40 * MB) });
      const said = batch.run(90, { drive, network: upload(5 * MB) });
      expect(said.map((slow) => slow?.side)).toEqual(said.map(() => "drive"));
    });

    it("moves to the other side only once that one clearly takes longer", () => {
      const batch = startBatch();
      const drive = { bytesPerSec: 10 * MB, bytesLeft: 1000 * GB };
      const network = (bytesLeft: number) => ({ bytesPerSec: 10 * MB, bytesLeft });
      expect(batch.run(61, { drive }).at(-1)).toMatchObject({ side: "drive" });
      expect(batch.run(61, { drive, network: network(1400 * GB) }).at(-1)).toMatchObject({ side: "drive" });
      expect(batch.run(2, { drive, network: network(1600 * GB) }).at(-1)).toMatchObject({ side: "network" });
      expect(batch.run(2, { drive, network: network(700 * GB) }).at(-1)).toMatchObject({ side: "network" });
      expect(batch.run(2, { drive, network: network(600 * GB) }).at(-1)).toMatchObject({ side: "drive" });
    });
  });
});

describe("slowTransferMessage", () => {
  it("gives the speed as the chips do, and blames the connection only with the drive ruled out", () => {
    const upload = { side: "network", bytesPerSec: 4 * 1024 * 1024 } as const;
    expect(slowTransferMessage({ ...upload, driveRuledOut: true })).toBe(
      "Your upload is running at about 4.0 MB/s, much slower than your drive can read. A wired or faster internet connection may help.",
    );
    expect(slowTransferMessage({ ...upload, driveRuledOut: false })).toBe(
      "Your upload is running at about 4.0 MB/s. The drive or the connection could be the cause.",
    );
    expect(slowTransferMessage({ side: "drive", bytesPerSec: 30 * 1024 * 1024, driveRuledOut: false })).toBe(
      "Your files are being read at about 30 MB/s. A faster drive, or a faster connection to it (USB 3.0 or faster, Thunderbolt or wired network), may help.",
    );
  });
});

describe("the time left", () => {
  /** One side alone, with 1 TB left all the time if nothing else is given. */
  function startSide(side: TransferSide) {
    const monitor = createSlowTransferMonitor();
    let now = 0;
    const check = (bytesLeft = 1000 * GB) =>
      monitor.check(now, { drive: OVER, network: OVER, [side]: { status: "running", bytesLeft } });
    check();
    return {
      check,
      over: () => monitor.check(now, { drive: OVER, network: OVER }),
      reset: () => monitor.reset(),
      skip: (seconds: number) => (now += seconds * 1000),
      /** Moves files of these sizes at the same time, each at its steady speed, a step a second. */
      run(seconds: number, ...files: { bytesPerSec: number; fileSize: number }[]): void {
        for (let second = 0; second < seconds; second++) {
          now += 1000;
          for (const { bytesPerSec, fileSize } of files) monitor.addBytes(now, side, bytesPerSec, fileSize);
          check();
        }
      },
      left: () => monitor.secondsLeft(side),
      speed: () => monitor.bytesPerSec(side),
    };
  }
  const large = (bytesPerSec: number) => ({ bytesPerSec, fileSize: LARGE_FILE });
  const small = (bytesPerSec: number, fileSize = 100_000) => ({ bytesPerSec, fileSize });

  it("follows the average speed, slow or not, and what is left even while nothing moves", () => {
    const { run, check, skip, over, left } = startSide("network");
    run(60, large(50 * MB));
    expect(left()).toBeNull();
    run(1, large(50 * MB));
    expect(left()).toBeCloseTo(20_000, -3);
    // The archive already had the next file.
    const before = left()!;
    skip(540);
    check(500 * GB);
    expect(left()).toBeCloseTo(before / 2);
    over();
    expect(left()).toBeNull();
  });

  it("hardly follows a slow minute, but does follow a lasting change of speed, up or down", () => {
    const { run, left } = startSide("network");
    run(2 * 3600, large(50 * MB));
    expect(left()).toBeCloseTo(20_000, -1);
    run(60, large(1 * MB));
    expect(left()).toBeLessThan(23_000);
    run(1800, large(5 * MB));
    expect(left()).toBeGreaterThan(130_000);
    run(1800, large(50 * MB));
    expect(left()).toBeLessThan(23_000);
  });

  it("averages the whole scan, which an upload next to it slows down for a while", () => {
    const { run, left } = startSide("drive");
    run(3600, large(100 * MB));
    run(3600, large(20 * MB));
    expect(left()).toBeCloseTo((1000 * GB) / (60 * MB), -1);
  });

  it("is known once a file that is not small has been moving for a minute, whatever small ones took", () => {
    const { run, left, reset } = startSide("drive");
    run(50, small(1 * MB));
    run(60, large(200 * MB));
    expect(left()).toBeNull();
    run(1, large(200 * MB));
    expect(left()).toBeCloseTo(5000, -3);
    const before = left();
    run(1800, small(1 * MB));
    expect(left()).toBe(before);
    reset();
    expect(left()).toBeNull();
  });

  it("does not take a large file for slow while small ones share the drive or the connection with it", () => {
    const { run, left } = startSide("network");
    run(600, small(95 * MB), large(5 * MB));
    expect(left()).toBeCloseTo(10_000, -2);
  });

  it("goes by files whose size sets their time: for the upload the large ones, for the scan all but the small", () => {
    const { smallFileBytes, largeFileBytes } = SLOW_TRANSFER;
    for (const [side, limit] of [
      ["drive", smallFileBytes],
      ["network", largeFileBytes],
    ] as const) {
      const { run, left, speed } = startSide(side);
      run(120, small(1 * MB, limit - 1));
      expect(left()).toBeNull();
      expect(speed()! / MB).toBeCloseTo(1, 1);
      run(120, small(1 * MB, limit));
      expect(left()).not.toBeNull();
    }
  });

  it("does not count the time in which an upload waits for the scan", () => {
    const monitor = createSlowTransferMonitor();
    const progress = (status: "running" | "waiting") =>
      ({ drive: OVER, network: { status, bytesLeft: 1000 * GB } }) as const;
    // In turns, five seconds of sending and five of waiting.
    for (let second = 0; second < 300; second++) {
      const isRunning = second % 10 < 5;
      if (isRunning) monitor.addBytes(second * 1000, "network", 50 * MB, LARGE_FILE);
      monitor.check(second * 1000, progress(isRunning && second % 10 < 4 ? "running" : "waiting"));
    }
    // By the clock it would take twice as long.
    expect(monitor.secondsLeft("network")).toBeLessThan(20_000);
  });
});
