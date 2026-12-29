import { describe, expect, it } from "vitest";
import {
  ancestorDirPaths,
  createSelectionModel,
  matchIgnorePattern,
  type SelectionModel,
} from "../../src/lib/selection";
import { createMockFile } from "../../src/lib/mock-upload";

function modelWith(entries: [relativeDir: string, name: string, size: number][]) {
  const model = createSelectionModel();
  const files = entries.map(([relativeDir, name, size]) => {
    const file = createMockFile(name, size);
    const path = ["sourcedata/raw", relativeDir, name].filter(Boolean).join("/");
    model.add(file, relativeDir, path);
    return file;
  });
  return { model, files };
}

describe("matchIgnorePattern", () => {
  it("matches bare patterns against the filename alone", () => {
    expect(matchIgnorePattern(["*.tmp"], "a/b", "x.tmp")).toBe("*.tmp");
    expect(matchIgnorePattern(["*.tmp"], "a/b.tmp", "x.mp4")).toBe(null);
  });

  it("matches trailing-slash patterns against any folder segment", () => {
    expect(matchIgnorePattern(["scratch/"], "a/scratch/b", "x.mp4")).toBe("scratch/");
    expect(matchIgnorePattern(["scratch/"], "a/b", "scratch")).toBe(null);
  });

  it("matches patterns containing a slash against the full relative path", () => {
    expect(matchIgnorePattern(["sub-01/ses-*/events.csv"], "sub-01/ses-20250110", "events.csv")).toBe(
      "sub-01/ses-*/events.csv",
    );
    expect(matchIgnorePattern(["sub-01/ses-*/events.csv"], "sub-02/ses-20250110", "events.csv")).toBe(null);
  });

  it("keeps * within one path segment and supports ?", () => {
    expect(matchIgnorePattern(["sub-*/x.csv"], "sub-01/deeper", "x.csv")).toBe(null);
    expect(matchIgnorePattern(["clip-?.mp4"], "", "clip-1.mp4")).toBe("clip-?.mp4");
    expect(matchIgnorePattern(["clip-?.mp4"], "", "clip-12.mp4")).toBe(null);
  });

  it("escapes regex metacharacters in patterns", () => {
    expect(matchIgnorePattern(["a+b.txt"], "", "a+b.txt")).toBe("a+b.txt");
    expect(matchIgnorePattern(["a+b.txt"], "", "aab.txt")).toBe(null);
  });

  it("returns the first matching pattern", () => {
    expect(matchIgnorePattern(["*.log", "*.tmp"], "", "x.tmp")).toBe("*.tmp");
    expect(matchIgnorePattern(["*.tmp", "*.log"], "", "x.tmp")).toBe("*.tmp");
  });
});

describe("ancestorDirPaths", () => {
  it("lists every prefix outermost first", () => {
    expect(ancestorDirPaths("a/b/c")).toEqual(["a", "a/b", "a/b/c"]);
    expect(ancestorDirPaths("")).toEqual([]);
  });
});

describe("createSelectionModel", () => {
  it("starts every file selected and summarizes counts and bytes", () => {
    const { model } = modelWith([
      ["a", "one.mp4", 10],
      ["a/b", "two.mp4", 20],
      ["", "three.txt", 5],
    ]);
    expect(model.summary()).toEqual({ selectedFiles: 3, selectedBytes: 35, totalFiles: 3, totalBytes: 35 });
  });

  it("excludes pattern-ignored files from the summary but keeps their checked state", () => {
    const { model, files } = modelWith([
      ["a", "keep.mp4", 10],
      ["a", "junk.tmp", 20],
    ]);
    model.setPatterns(["*.tmp"]);
    expect(model.summary()).toEqual({ selectedFiles: 1, selectedBytes: 10, totalFiles: 2, totalBytes: 30 });
    expect(model.get(files[1])?.ignoredBy).toBe("*.tmp");
    model.setPatterns([]);
    expect(model.summary().selectedFiles).toBe(2);
  });

  it("ignores setChecked on ignored files", () => {
    const { model, files } = modelWith([["a", "junk.tmp", 20]]);
    model.setPatterns(["*.tmp"]);
    model.setChecked(files[0], true);
    expect(model.summary().selectedFiles).toBe(0);
  });

  it("toggles whole subtrees, skipping ignored files", () => {
    const { model } = modelWith([
      ["a", "one.mp4", 10],
      ["a/b", "two.mp4", 20],
      ["a", "junk.tmp", 5],
      ["c", "other.mp4", 40],
    ]);
    model.setPatterns(["*.tmp"]);
    const changed = model.setSubtreeChecked("a", false);
    expect(changed.map((f) => f.file.name).sort()).toEqual(["one.mp4", "two.mp4"]);
    expect(model.summary()).toEqual({ selectedFiles: 1, selectedBytes: 40, totalFiles: 4, totalBytes: 75 });
    model.setSubtreeChecked("", true);
    expect(model.summary().selectedFiles).toBe(3);
  });

  it("does not treat sibling folders with a shared prefix as one subtree", () => {
    const { model } = modelWith([
      ["sub-01", "one.mp4", 10],
      ["sub-010", "two.mp4", 20],
    ]);
    model.setSubtreeChecked("sub-01", false);
    expect(model.summary().selectedFiles).toBe(1);
    expect(model.summary().selectedBytes).toBe(20);
  });

  it("applies a remote listing: same size deselects as uploaded, mismatch stays selected as changed", () => {
    const { model, files } = modelWith([
      ["a", "same.mp4", 10],
      ["a", "different.mp4", 20],
      ["a", "new.mp4", 30],
    ]);
    model.applyRemote(
      new Map([
        ["sourcedata/raw/a/same.mp4", { size: 10 }],
        ["sourcedata/raw/a/different.mp4", { size: 19, created: "1970-01-01" }],
      ]),
    );
    expect(model.hasRemote()).toBe(true);
    expect(model.get(files[0])?.remote).toBe("uploaded");
    expect(model.get(files[0])?.checked).toBe(false);
    expect(model.get(files[1])?.remote).toBe("changed");
    expect(model.get(files[1])?.checked).toBe(true);
    expect(model.get(files[2])?.remote).toBe(null);
    expect(model.summary().selectedFiles).toBe(2);
  });

  describe("with a file of the same size", () => {
    const created = "2025-03-02T10:00:00.123456Z";
    const HOUR = 3600_000;
    it.each([
      { edited: "in the millisecond of the upload", date: Date.parse(created), remote: "uploaded" },
      { edited: "after the upload", date: Date.parse(created) + 1, remote: "newer" },
      { edited: "by a clock that is ahead", date: Date.now() + HOUR, remote: "newer" },
      { edited: "by a clock that is wrong", date: Date.now() + 48 * HOUR, remote: "uploaded" },
    ])("takes one edited $edited for $remote", ({ date, remote }) => {
      const model = createSelectionModel();
      const file = new File(["1;2"], "table.csv", { lastModified: date });
      model.add(file, "", "sourcedata/raw/table.csv");
      model.applyRemote(new Map([["sourcedata/raw/table.csv", { size: 3, created }]]));
      expect(model.get(file)).toMatchObject({ remote, checked: remote === "newer" });
    });
  });

  it("clearRemote forgets the diff and re-selects files deselected as already-uploaded", () => {
    const { model, files } = modelWith([
      ["a", "same.mp4", 10],
      ["a", "new.mp4", 20],
    ]);
    model.applyRemote(new Map([["sourcedata/raw/a/same.mp4", { size: 10 }]]));
    model.setChecked(files[1], false);
    model.clearRemote();
    expect(model.hasRemote()).toBe(false);
    expect(model.get(files[0])?.remote).toBe(null);
    expect(model.get(files[0])?.checked).toBe(true);
    // A manual deselection of an ordinary file survives the forget.
    expect(model.get(files[1])?.checked).toBe(false);
  });

  it("re-selects what only an earlier listing had deselected when another one is applied", () => {
    const { model, files } = modelWith([
      ["a", "first.mp4", 10],
      ["a", "both.mp4", 20],
      ["a", "left-out.mp4", 30],
    ]);
    model.applyRemote(
      new Map([
        ["sourcedata/raw/a/first.mp4", { size: 10 }],
        ["sourcedata/raw/a/both.mp4", { size: 20 }],
      ]),
    );
    model.setChecked(files[2], false);
    model.applyRemote(new Map([["sourcedata/raw/a/both.mp4", { size: 20 }]]));
    expect(files.map((file) => model.get(file)?.checked)).toEqual([true, false, false]);
    expect(model.get(files[0])?.remote).toBe(null);
  });

  it("leaves out what the user had deselected before a listing found it on the archive", () => {
    const { model, files } = modelWith([["a", "private.mp4", 10]]);
    model.setChecked(files[0], false);
    model.applyRemote(new Map([["sourcedata/raw/a/private.mp4", { size: 10 }]]));
    model.clearRemote();
    expect(model.get(files[0])?.checked).toBe(false);
  });

  it("can add a file as left out, which outlasts an ignore pattern", () => {
    const model = createSelectionModel();
    model.setPatterns(["*.tmp"]);
    const file = createMockFile("notes.tmp", 10);
    model.add(file, "a", "sourcedata/raw/a/notes.tmp", false);
    model.setPatterns([]);
    expect(model.summary().selectedFiles).toBe(0);
  });

  it.each([
    { forgets: "clearRemote", forget: (model: SelectionModel) => model.clearRemote() },
    { forgets: "another listing", forget: (model: SelectionModel) => model.applyRemote(new Map()) },
  ])("leaves out what the user deselected although a listing had done so before, after $forgets", ({ forget }) => {
    const { model, files } = modelWith([
      ["a", "one.mp4", 10],
      ["b", "two.mp4", 20],
      ["c", "three.mp4", 30],
    ]);
    const all = new Map(
      ["a/one.mp4", "b/two.mp4", "c/three.mp4"].map((name, i) => [`sourcedata/raw/${name}`, { size: (i + 1) * 10 }]),
    );
    model.applyRemote(all);
    // By a folder's checkbox or "Select none", and by the file's own checkbox.
    expect(model.setSubtreeChecked("a", false)).toEqual([]);
    model.setChecked(files[1], true);
    model.setChecked(files[1], false);
    forget(model);
    expect(files.map((file) => model.get(file)?.checked)).toEqual([false, false, true]);
  });

  it("treats an empty remote listing as no diff at all (no badges to show)", () => {
    const { model, files } = modelWith([["a", "one.mp4", 10]]);
    model.applyRemote(new Map());
    expect(model.hasRemote()).toBe(false);
    expect(model.get(files[0])?.remote).toBe(null);
    expect(model.get(files[0])?.checked).toBe(true);
  });

  it("rolls up per-folder aggregates for tri-state checkboxes", () => {
    const { model, files } = modelWith([
      ["a", "one.mp4", 10],
      ["a/b", "two.mp4", 20],
      ["c", "other.mp4", 40],
    ]);
    model.setChecked(files[1], false);
    const aggregates = model.dirAggregates();
    expect(aggregates.get("a")).toEqual({
      selectable: 2,
      selected: 1,
      selectableBytes: 30,
      selectedBytes: 10,
      files: 2,
      allBytes: 30,
      uploaded: 0,
    });
    expect(aggregates.get("a/b")).toEqual({
      selectable: 1,
      selected: 0,
      selectableBytes: 20,
      selectedBytes: 0,
      files: 1,
      allBytes: 20,
      uploaded: 0,
    });
    expect(aggregates.get("c")).toEqual({
      selectable: 1,
      selected: 1,
      selectableBytes: 40,
      selectedBytes: 40,
      files: 1,
      allBytes: 40,
      uploaded: 0,
    });
  });

  it("counts already-uploaded files per folder, so fully-uploaded folders are identifiable", () => {
    const { model } = modelWith([
      ["done", "one.mp4", 10],
      ["done", "two.mp4", 20],
      ["mixed", "three.mp4", 30],
      ["mixed", "four.mp4", 40],
    ]);
    model.applyRemote(
      new Map([
        ["sourcedata/raw/done/one.mp4", { size: 10 }],
        ["sourcedata/raw/done/two.mp4", { size: 20 }],
        ["sourcedata/raw/mixed/three.mp4", { size: 30 }],
      ]),
    );
    const aggregates = model.dirAggregates();
    expect(aggregates.get("done")?.uploaded).toBe(2);
    expect(aggregates.get("done")?.files).toBe(2);
    expect(aggregates.get("mixed")?.uploaded).toBe(1);
    expect(aggregates.get("mixed")?.files).toBe(2);
  });

  it("consumes the selected files and removes them from later summaries and toggles", () => {
    const { model, files } = modelWith([
      ["a", "one.mp4", 10],
      ["a", "two.mp4", 20],
    ]);
    model.setChecked(files[1], false);
    const batch = model.consumeSelected();
    expect(batch.map((f) => f.file.name)).toEqual(["one.mp4"]);
    expect(model.summary()).toEqual({ selectedFiles: 0, selectedBytes: 0, totalFiles: 1, totalBytes: 20 });
    model.setSubtreeChecked("", true);
    expect(model.consumeSelected().map((f) => f.file.name)).toEqual(["two.mp4"]);
  });

  it("does not re-deselect a consumed file when a remote listing arrives late", () => {
    const { model, files } = modelWith([["a", "one.mp4", 10]]);
    model.consumeSelected();
    model.applyRemote(new Map([["sourcedata/raw/a/one.mp4", { size: 10 }]]));
    expect(model.get(files[0])?.remote).toBe("uploaded");
    expect(model.get(files[0])?.checked).toBe(true);
  });
});
