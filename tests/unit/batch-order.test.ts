import { describe, expect, it } from "vitest";
import { runUploads, sortForHashing } from "../../src/lib/batch-order";

const MB = 1_000_000;
const GB = 1000 * MB;

const item = (name: string, size: number) => ({ name, file: { size } as File });

describe("sortForHashing", () => {
  /** The order in which files of these sizes are scanned. */
  const order = (...sizes: number[]): number[] =>
    sortForHashing(sizes.map((size) => item("", size))).map(({ file }) => file.size);

  it("puts small files before large ones, and those from small to large", () => {
    expect(order(500 * GB, 10 * MB, 5 * GB, 2 * GB)).toEqual([10 * MB, 2 * GB, 5 * GB, 500 * GB]);
  });

  it("leaves small files as they are listed, so that tiny ones do not all come first", () => {
    expect(order(90 * MB, 2000, 15 * MB, 0, 99 * MB)).toEqual([90 * MB, 2000, 15 * MB, 0, 99 * MB]);
  });

  it("leaves large files of a similar size as they are listed", () => {
    expect(order(6 * GB, 5 * GB, 8 * GB, 100 * MB)).toEqual([100 * MB, 6 * GB, 5 * GB, 8 * GB]);
  });
});

describe("runUploads", () => {
  /** Uploads these files, which end only when the test says so. */
  function start(limit: number, ...batch: ReturnType<typeof item>[]) {
    const started: string[] = [];
    const running = new Map<string, () => void>();
    let isDone = false;
    const done = runUploads(batch, limit, ({ name }) => {
      started.push(name);
      return new Promise((resolve) => running.set(name, resolve));
    }).then(() => (isDone = true));
    const finish = async (name: string): Promise<void> => {
      running.get(name)!();
      await new Promise((resolve) => setTimeout(resolve, 0));
    };
    return { started, finish, done, isDone: () => isDone };
  }
  const small = (name: string) => item(name, 10 * MB);
  const large = (name: string) => item(name, 100 * MB);

  it("sends the large files one by one next to the small ones, and together once those are through", async () => {
    const files = [small("a"), small("b"), small("c"), large("X"), large("Y"), large("Z")];
    const { started, finish, done, isDone } = start(3, ...files);
    expect(started).toEqual(["a", "X", "b"]);
    await finish("X");
    expect(started.slice(3)).toEqual(["Y"]);
    await finish("a");
    expect(started.slice(4)).toEqual(["c"]);
    await finish("b");
    expect(started.slice(5)).toEqual(["Z"]);
    for (const name of ["c", "Y"]) await finish(name);
    expect(isDone()).toBe(false);
    await finish("Z");
    await done;
  });

  it("uses every upload for the small files when those are left", async () => {
    const { started, finish } = start(2, small("a"), small("b"), small("c"), large("X"));
    expect(started).toEqual(["a", "X"]);
    await finish("X");
    expect(started.slice(2)).toEqual(["b"]);
  });

  it("starts with the small files when there is only one upload at a time", async () => {
    const { started, finish } = start(1, small("a"), large("X"));
    expect(started).toEqual(["a"]);
    await finish("a");
    expect(started).toEqual(["a", "X"]);
  });
});
