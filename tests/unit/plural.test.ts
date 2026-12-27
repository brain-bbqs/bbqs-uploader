import { describe, expect, it } from "vitest";
import { plural } from "../../src/lib/plural";

describe("plural", () => {
  it.each([
    [0, "files"],
    [1, "file"],
    [2, "files"],
    [21, "files"],
  ])("gives the form for %i", (count, form) => {
    expect(plural(count, "file")).toBe(form);
  });
});
