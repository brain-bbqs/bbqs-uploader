import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import {
  ERROR_REPORT_DELAY_MS,
  ERROR_REPORT_GAP_MS,
  FIRST_REPORT_MS,
  REPORT_INTERVAL_MS,
  startBatchReporter,
} from "../../src/lib/batch-reporter";

/** What the batch has got done so far; a report is a copy of it. */
let done: string[];
let warnSpy: MockInstance;

const progress = () => done.join();
const build = () => [...done];
const send = vi.fn<(report: string[]) => Promise<boolean>>();

const start = () => startBatchReporter({ progress, build, send });
const sent = () => send.mock.calls.map(([report]) => report);

interface ParkedSend {
  resolve: (sent: boolean) => void;
  reject: (e: unknown) => void;
}

/** Leaves the next report on its way until the returned functions settle it. */
function parkNextSend(): ParkedSend {
  const parked = {} as ParkedSend;
  send.mockReturnValueOnce(new Promise<boolean>((resolve, reject) => Object.assign(parked, { resolve, reject })));
  return parked;
}

const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => {
  vi.useFakeTimers();
  done = [];
  send.mockReset().mockResolvedValue(true);
  warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  warnSpy.mockRestore();
});

describe("reports on a schedule", () => {
  it("sends the first after a minute and the next ones every five", async () => {
    start();
    await advance(FIRST_REPORT_MS - 1);
    expect(sent()).toEqual([]);

    done.push("a");
    await advance(1);
    expect(sent()).toEqual([["a"]]);

    done.push("b");
    await advance(REPORT_INTERVAL_MS - 1);
    expect(send).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(sent()).toEqual([["a"], ["a", "b"]]);

    done.push("c");
    await advance(REPORT_INTERVAL_MS);
    expect(send).toHaveBeenCalledTimes(3);
  });

  it("sends nothing while the batch gets nowhere, and picks up again when it does", async () => {
    start();
    await advance(FIRST_REPORT_MS);
    expect(send).toHaveBeenCalledTimes(1);
    await advance(3 * REPORT_INTERVAL_MS);
    expect(send).toHaveBeenCalledTimes(1);

    done.push("a");
    await advance(REPORT_INTERVAL_MS);
    expect(sent()).toEqual([[], ["a"]]);
  });
});

describe("reports after a failed file", () => {
  it("gathers failures that come together in one report", async () => {
    const reporter = start();
    done.push("a failed");
    reporter.fileErrored();
    await advance(ERROR_REPORT_DELAY_MS - 1);
    done.push("b failed");
    reporter.fileErrored();
    expect(send).not.toHaveBeenCalled();
    await advance(1);
    expect(sent()).toEqual([["a failed", "b failed"]]);
  });

  it("sends at most one per 30 seconds, without losing a failure in between", async () => {
    const reporter = start();
    done.push("a failed");
    reporter.fileErrored();
    await advance(ERROR_REPORT_DELAY_MS);
    expect(send).toHaveBeenCalledTimes(1);

    done.push("b failed");
    reporter.fileErrored();
    await advance(ERROR_REPORT_GAP_MS - 1);
    expect(send).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(sent()).toEqual([["a failed"], ["a failed", "b failed"]]);
  });

  it("is quick again for a failure that comes after a quiet half minute", async () => {
    const reporter = start();
    done.push("a failed");
    reporter.fileErrored();
    await advance(ERROR_REPORT_DELAY_MS + ERROR_REPORT_GAP_MS);
    done.push("b failed");
    reporter.fileErrored();
    await advance(ERROR_REPORT_DELAY_MS);
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe("one report at a time", () => {
  it("answers everything asked for during a report with a single follow-up", async () => {
    const reporter = start();
    const first = parkNextSend();
    await advance(FIRST_REPORT_MS);
    expect(send).toHaveBeenCalledTimes(1);

    for (const name of ["a failed", "b failed", "c failed"]) {
      done.push(name);
      reporter.fileErrored();
      await advance(ERROR_REPORT_GAP_MS);
    }
    await advance(REPORT_INTERVAL_MS);
    expect(send).toHaveBeenCalledTimes(1);

    first.resolve(true);
    await advance(0);
    expect(sent()).toEqual([[], ["a failed", "b failed", "c failed"]]);
  });

  it("skips the follow-up when nothing has changed since", async () => {
    start();
    const first = parkNextSend();
    await advance(FIRST_REPORT_MS + REPORT_INTERVAL_MS);
    first.resolve(true);
    await advance(0);
    expect(send).toHaveBeenCalledTimes(1);
  });
});

describe("the last report", () => {
  it("goes out even when nothing has changed, and nothing follows it", async () => {
    const reporter = start();
    await advance(FIRST_REPORT_MS);
    done.push("a failed");
    reporter.fileErrored();
    await reporter.finish();
    expect(sent()).toEqual([[], ["a failed"]]);

    done.push("next batch");
    reporter.fileErrored();
    await advance(2 * REPORT_INTERVAL_MS);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("waits for the one on its way, and still shows the batch as it was at its end", async () => {
    const reporter = start();
    const first = parkNextSend();
    await advance(FIRST_REPORT_MS);
    done.push("a failed");
    reporter.fileErrored();
    await advance(ERROR_REPORT_DELAY_MS);

    const finished = reporter.finish();
    // What a Reset does: forget this batch and let the next one begin.
    done = ["next batch"];
    await advance(0);
    expect(send).toHaveBeenCalledTimes(1);

    first.resolve(true);
    await finished;
    expect(sent()).toEqual([[], ["a failed"]]);
  });

  it("goes out after one on its way that fails", async () => {
    const reporter = start();
    const first = parkNextSend();
    await advance(FIRST_REPORT_MS);
    done.push("a");
    const finished = reporter.finish();
    first.reject(new Error("connection lost"));
    await finished;
    expect(sent()).toEqual([[], ["a"]]);
  });

  it("only warns when it fails", async () => {
    const reporter = start();
    const refused = new Error("refused");
    send.mockRejectedValueOnce(refused);
    await expect(reporter.finish()).resolves.toBeUndefined();
    expect(warnSpy.mock.calls).toEqual([["Failed to upload transfer report:", refused]]);
  });
});

describe("a report that does not get through", () => {
  it("is tried again the next time, whether or not anything has changed", async () => {
    start();
    const refused = new Error("refused");
    send.mockRejectedValueOnce(refused);
    await advance(FIRST_REPORT_MS);
    expect(warnSpy.mock.calls).toEqual([["Failed to upload transfer report:", refused]]);

    await advance(REPORT_INTERVAL_MS);
    expect(send).toHaveBeenCalledTimes(2);
    await advance(REPORT_INTERVAL_MS);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("counts as not sent when it was skipped", async () => {
    start();
    send.mockResolvedValueOnce(false);
    await advance(FIRST_REPORT_MS + REPORT_INTERVAL_MS);
    expect(send).toHaveBeenCalledTimes(2);
    expect(warnSpy).not.toHaveBeenCalled();
  });
});
