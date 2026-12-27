import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { describe, expect, it } from "vitest";
import { readTestOverrides } from "../../src/lib/test-overrides";

const MB = 1024 * 1024;
const NONE = {
  signedOut: false,
  datasets: null,
  humanSubjects: false,
  remoteListingCount: null,
  mockUploadCount: null,
  freezeScan: false,
  slowTransfer: null,
  paced: null,
  stalledUpload: false,
  mockFailures: 0,
};

const EVERY_PARAMETER =
  "signed_out&num_datasets=2&embargoed=false&human_subjects&remote_listing=8&mock_upload=25&freeze_scan" +
  "&slow_transfer&long_upload&stalled_upload&failed_files";

/** Only what `search` changes. */
function overridesOf(search: string): Partial<ReturnType<typeof readTestOverrides>> {
  return Object.fromEntries(
    Object.entries(readTestOverrides(search)).filter(
      ([key, value]) => !isDeepStrictEqual(value, NONE[key as keyof typeof NONE]),
    ),
  );
}

describe("readTestOverrides", () => {
  it("makes nothing up without parameters, or with 'test' alone", () => {
    expect(readTestOverrides("")).toEqual(NONE);
    expect(readTestOverrides("?test")).toEqual(NONE);
  });

  it("ignores every parameter without 'test'", () => {
    expect(Object.keys(overridesOf(`?test&${EVERY_PARAMETER}`))).toEqual(Object.keys(NONE));
    expect(readTestOverrides(`?${EVERY_PARAMETER}`)).toEqual(NONE);
  });

  it.each([
    ["signed_out", { signedOut: true }],
    ["human_subjects", { humanSubjects: true }],
    ["freeze_scan", { freezeScan: true }],
    ["stalled_upload", { stalledUpload: true }],
    ["failed_files", { mockFailures: 2 }],
    ["long_upload", { paced: { side: "network", bytesPerSec: 15 * MB } }],
  ])("reads the flag %s", (flag, expected) => {
    expect(overridesOf(`?test&${flag}`)).toEqual(expected);
  });

  it("makes up as many datasets as asked for, with identifiers that no real one has", () => {
    expect(overridesOf("?test&num_datasets=2")).toEqual({
      datasets: [
        { identifier: "-000001", title: "Incoming: Test dataset 1", embargoed: true },
        { identifier: "-000002", title: "Incoming: Test dataset 2", embargoed: true },
      ],
    });
    const { datasets } = readTestOverrides("?test&num_datasets=1&embargoed=false");
    expect(datasets).toEqual([{ identifier: "-000001", title: "Incoming: Test dataset 1", embargoed: false }]);
  });

  it.each(["0", "-1", "", "many"])("takes num_datasets=%s for none at all", (count) => {
    expect(readTestOverrides(`?test&num_datasets=${count}`).datasets).toEqual([]);
  });

  it.each([
    ["8", 8, 8],
    ["2.9", 2, 2],
    // An empty dataset is worth a look, an upload of no files is not.
    ["0", 0, null],
    ["", 0, null],
    ["many", 0, null],
    ["-1", null, null],
  ])("reads the count %j for remote_listing and mock_upload", (count, listed, uploaded) => {
    expect(readTestOverrides(`?test&remote_listing=${count}`).remoteListingCount).toBe(listed);
    expect(readTestOverrides(`?test&mock_upload=${count}`).mockUploadCount).toBe(uploaded);
  });

  it.each([
    ["slow_transfer", { side: "network", bytesPerSec: 4 * MB, driveRuledOut: true }],
    ["slow_transfer=unclear", { side: "network", bytesPerSec: 4 * MB, driveRuledOut: false }],
    ["slow_transfer=drive", { side: "drive", bytesPerSec: 30 * MB, driveRuledOut: false }],
  ])("lets %s pick the hint, and slows down the phase that it is about", (param, slow) => {
    expect(overridesOf(`?test&${param}`)).toEqual({ slowTransfer: slow, paced: slow });
    expect(overridesOf(`?test&${param}&long_upload`)).toEqual({ slowTransfer: slow, paced: slow });
  });

  it("has each parameter in the table of docs/README.md", () => {
    const table = readFileSync("docs/README.md", "utf8").matchAll(/^\| `\?test&([^`]+)`/gm);
    const shown = new Set([...table].flatMap(([, params]) => [...new URLSearchParams(params).keys()]));
    expect([...shown].sort()).toEqual([...new URLSearchParams(EVERY_PARAMETER).keys()].sort());
  });
});
