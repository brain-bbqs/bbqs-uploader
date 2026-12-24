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
const SMALL_FILE = 10 * MB;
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

    // A file scanned before is credited all at once, which can only raise the average.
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

  it("takes back the bytes of a part that starts over", () => {
    const batch = startBatch();
    batch.run(61, { network: { bytesPerSec: 4 * MB } });
    batch.addBytes("network", -10 * GB);
    expect(batch.run(30, { network: { bytesPerSec: 4 * MB } }).at(-1)).toMatchObject({ bytesPerSec: 4 * MB });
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

  describe("with both sides slow", () => {
    it("names the one with the longer time left", () => {
      const drive = { bytesPerSec: 30 * MB, bytesLeft: 1000 * GB };
      const slowNetwork = { bytesPerSec: 4 * MB, bytesLeft: 1000 * GB };
      expect(startBatch().run(61, { drive, network: slowNetwork }).at(-1)).toMatchObject({ side: "network" });
      const littleToSend = { bytesPerSec: 4 * MB, bytesLeft: 20 * GB };
      expect(startBatch().run(61, { drive, network: littleToSend }).at(-1)).toMatchObject({ side: "drive" });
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
  it("gives the speed as the chips do, and the advice for that side", () => {
    expect(slowTransferMessage({ side: "network", bytesPerSec: 4 * 1024 * 1024 })).toBe(
      "Your upload is running at about 4.0 MB/s. A wired connection usually helps most.",
    );
    expect(slowTransferMessage({ side: "drive", bytesPerSec: 30 * 1024 * 1024 })).toBe(
      "Your files are being read at about 30 MB/s. A faster drive, or a USB 3.0, USB-C or Thunderbolt connection, usually helps most.",
    );
  });
});
