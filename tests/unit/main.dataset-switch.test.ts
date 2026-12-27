// @vitest-environment jsdom
// Boots src/main.ts signed in with two datasets, stages a folder that the first one holds a part of, and
// switches between the two: what is offered for upload has to follow the dataset, except for the files
// that the user left out. Listings of the archive stay open until a test answers them; scans and
// uploads are fakes that are done at once.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bootMain, el, fakeFolderFile, flushMicrotasks, pickFolder, useFakeClock } from "./helpers/mainHarness";
import {
  fetchArchiveUser,
  fetchDraftMetadata,
  listIncomingDandisets,
  type OAuthTokenSet,
} from "@brain-bbqs/ember-client";
import { createHashPool } from "../../src/lib/etag-worker";
import { ensureFreshToken, handleRedirectCallback } from "../../src/lib/oauth";
import { listRemoteFiles } from "../../src/lib/remote-listing";
import { STORAGE_KEY } from "../../src/lib/settings";
import { uploadTransferReport } from "../../src/lib/transfer-report";
import { uploadFile } from "../../src/ui/processFile";

vi.mock("../../src/lib/oauth");
vi.mock("../../src/lib/etag-worker");
vi.mock("@brain-bbqs/ember-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@brain-bbqs/ember-client")>()),
  fetchArchiveUser: vi.fn(),
  fetchDraftMetadata: vi.fn(),
  listIncomingDandisets: vi.fn(),
}));
vi.mock("../../src/lib/remote-listing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/remote-listing")>()),
  listRemoteFiles: vi.fn(),
}));
vi.mock("../../src/lib/transfer-report", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/transfer-report")>()),
  uploadTransferReport: vi.fn(),
}));
vi.mock("../../src/ui/processFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/ui/processFile")>()),
  uploadFile: vi.fn(),
}));

const TOKENS: OAuthTokenSet = {
  accessToken: "access",
  refreshToken: "refresh",
  expiresAt: Number.MAX_SAFE_INTEGER,
};
const FILES = ["sub-01/a.bin", "sub-01/b.bin", "sub-02/c.bin", "notes.txt"];
/** Chosen along with them by some tests, and of no use to any dataset. */
const EMPTY = "empty.txt";
const listingOf = (...names: string[]) => new Map(names.map((name) => [`sourcedata/raw/study/${name}`, 1]));
/** What the first dataset holds: one of the two subfolders. */
const FIRST = listingOf("sub-01/a.bin", "sub-01/b.bin");
const NOTHING = listingOf();

/** Answers the listing that is open, or lets it fail. */
let answer: (listing: Map<string, number> | Error) => Promise<void>;
/** What the uploads sent, as "<dataset> <file>". */
let sent: string[] = [];
let failing: string[] = [];
/** While set, uploads wait for it. */
let hold: Promise<void> | null = null;

function switchTo(id: string): void {
  const select = el<HTMLSelectElement>("dandiset-id");
  select.value = id;
  select.dispatchEvent(new Event("change"));
}

function stage(...more: string[]): void {
  pickFolder(
    [...FILES, ...more].map((name) => fakeFolderFile(name.split("/").pop()!, `study/${name}`, name === EMPTY ? 0 : 1)),
  );
}

async function upload(): Promise<void> {
  sent = [];
  el("upload-all-btn").click();
  await vi.advanceTimersByTimeAsync(1000);
}

const row = (name: string) =>
  document.querySelector<HTMLLIElement>(`#file-list .file-item[title="sourcedata/raw/study/${name}"]`)!;
const checkbox = (name: string) => row(name).querySelector<HTMLInputElement>(".select-check")!;
const offered = () => FILES.filter((name) => checkbox(name).checked && !checkbox(name).disabled);
/** The message about files that are missing, if it shows. */
const missing = () => (el("failed-files-hint").hidden ? null : el("failed-files-text").textContent);
const subfolder = (name: string) =>
  Array.from(document.querySelectorAll<HTMLButtonElement>("#file-list .dir-toggle")).find(
    (toggle) => toggle.querySelector(".dir-name")!.textContent === `${name}/`,
  )!;
const isExpanded = (name: string) => subfolder(name).getAttribute("aria-expanded") === "true";

beforeAll(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("network disabled in test"))),
  );
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ dandisetId: "000123", oauth: TOKENS }));
  vi.mocked(handleRedirectCallback).mockResolvedValue(null);
  vi.mocked(ensureFreshToken).mockImplementation((tokens) => Promise.resolve(tokens));
  vi.mocked(fetchArchiveUser).mockResolvedValue(null);
  vi.mocked(fetchDraftMetadata).mockResolvedValue({});
  vi.mocked(listIncomingDandisets).mockResolvedValue({
    datasets: [
      { identifier: "000123", title: "Incoming: First", embargoed: true },
      { identifier: "000456", title: "Incoming: Second", embargoed: true },
    ],
    unverified: 0,
  });
  vi.mocked(listRemoteFiles).mockImplementation(
    () =>
      new Promise((resolve, reject) => {
        answer = async (listing) => {
          if (listing instanceof Error) reject(listing);
          else resolve(listing);
          await flushMicrotasks();
        };
      }),
  );
  vi.mocked(createHashPool).mockReturnValue({ hash: () => Promise.resolve("etag") });
  vi.mocked(uploadTransferReport).mockResolvedValue(undefined);
  vi.mocked(uploadFile).mockImplementation(async (_row, file, _path, cfg, _active, job) => {
    if (file.size === 0) return job.promise.then(() => "done" as const).catch(() => "error" as const);
    await job.promise;
    sent.push(`${cfg.dandisetId} ${file.name}`);
    if (hold) await hold;
    return failing.includes(file.name) ? "error" : "done";
  });
  await bootMain();
  await vi.waitFor(() => {
    expect(el("dandiset-id").hidden).toBe(false);
  });
  useFakeClock();
});

afterAll(() => {
  vi.useRealTimers();
});

beforeEach(async () => {
  failing = [];
  hold = null;
  el("reset-all-btn").click();
  switchTo("000123");
  stage();
  await flushMicrotasks();
  await answer(FIRST);
  // The first dataset holds this subfolder in full.
  expect(offered()).toEqual(["sub-02/c.bin", "notes.txt"]);
  expect(isExpanded("sub-01")).toBe(false);
});

describe("switching the dataset with a folder staged", () => {
  it("offers the files again that only the former dataset has, at once and after the comparison", async () => {
    switchTo("000456");
    await flushMicrotasks();
    expect(el("remote-banner-title").textContent).toBe("Checking EMBER…");
    expect(offered()).toEqual(FILES);
    expect(isExpanded("sub-01")).toBe(true);
    expect(row("sub-01/a.bin").textContent).not.toContain("already on EMBER");

    await answer(NOTHING);
    expect(el("remote-banner-title").textContent).toBe("Nothing uploaded yet");
    expect(offered()).toEqual(FILES);
    expect(el("upload-all-btn").textContent).toBe("Upload 4 files (4 B)");
  });

  it("compares with the former dataset again after switching back", async () => {
    switchTo("000456");
    await flushMicrotasks();
    await answer(NOTHING);
    // Collapsed by the user, and the switch has nothing to undo here.
    subfolder("sub-02").click();
    switchTo("000123");
    await flushMicrotasks();
    await answer(FIRST);
    expect(offered()).toEqual(["sub-02/c.bin", "notes.txt"]);
    expect(isExpanded("sub-01")).toBe(false);
    expect(isExpanded("sub-02")).toBe(false);
  });

  it("offers everything when the new dataset cannot be listed", async () => {
    switchTo("000456");
    await flushMicrotasks();
    await answer(new Error("listing failed"));
    expect(el("remote-banner-body").textContent).toContain("Everything below is treated as new");
    expect(offered()).toEqual(FILES);
  });

  it("leaves out what the user left out, also of the files that the former dataset has", async () => {
    el("select-none-btn").click();
    checkbox("sub-02/c.bin").click();
    switchTo("000456");
    await flushMicrotasks();
    await answer(NOTHING);
    expect(offered()).toEqual(["sub-02/c.bin"]);
    expect(el("upload-all-btn").textContent).toBe("Upload 1 file (1 B)");
  });

  it("leaves that out also when the folder was chosen again after a failure", async () => {
    el("select-none-btn").click();
    checkbox("sub-02/c.bin").click();
    failing = ["c.bin"];
    await upload();
    expect(missing()).toBe("1 file was not uploaded. Choose the folder again to send only what is missing.");
    el("failed-files-btn").click();
    stage();
    await flushMicrotasks();
    await answer(FIRST);
    expect(offered()).toEqual(["sub-02/c.bin"]);

    switchTo("000456");
    await flushMicrotasks();
    await answer(NOTHING);
    expect(offered()).toEqual(["sub-02/c.bin"]);
  });

  it("offers the rest also when the folder was chosen again after a failure", async () => {
    failing = ["c.bin"];
    await upload();
    el("failed-files-btn").click();
    stage();
    await flushMicrotasks();
    await answer(FIRST);
    switchTo("000456");
    await flushMicrotasks();
    await answer(NOTHING);
    expect(offered()).toEqual(FILES);
  });
});

describe("switching the dataset after an upload", () => {
  const TWO_LEFT_OUT =
    "2 files of an upload to another dataset are left out here. Choose the folder again to send them.";

  async function switchAndCompare(id: string, listing: Map<string, number> | Error): Promise<void> {
    switchTo(id);
    await vi.advanceTimersByTimeAsync(1000);
    await answer(listing);
    await vi.advanceTimersByTimeAsync(1000);
  }

  async function chooseAgain(listing: Map<string, number>): Promise<void> {
    el("failed-files-btn").click();
    stage();
    await flushMicrotasks();
    await answer(listing);
    await vi.advanceTimersByTimeAsync(1000);
  }

  it("says which files the new dataset would not get, also after it got the others", async () => {
    await upload();
    expect(sent).toEqual(["000123 c.bin", "000123 notes.txt"]);
    expect(missing()).toBeNull();
    switchTo("000456");
    await vi.advanceTimersByTimeAsync(1000);
    expect(missing()).toBeNull(); // not known yet
    await answer(NOTHING);
    await vi.advanceTimersByTimeAsync(1000);
    expect(offered()).toEqual(["sub-01/a.bin", "sub-01/b.bin"]);
    expect(missing()).toBe(TWO_LEFT_OUT);

    await upload();
    expect(sent).toEqual(["000456 a.bin", "000456 b.bin"]);
    expect(missing()).toBe(TWO_LEFT_OUT);

    await chooseAgain(listingOf("sub-01/a.bin", "sub-01/b.bin"));
    expect(offered()).toEqual(["sub-02/c.bin", "notes.txt"]);
    expect(missing()).toBeNull();
  });

  it("counts only what the new dataset lacks and could take", async () => {
    el("reset-all-btn").click();
    stage(EMPTY);
    await flushMicrotasks();
    await answer(FIRST);
    await upload();
    await switchAndCompare("000456", listingOf("notes.txt"));
    expect(missing()).toBe(
      "1 file of an upload to another dataset is left out here. Choose the folder again to send it.",
    );
    await switchAndCompare("000123", FIRST);
    expect(missing()).toBeNull();
    await switchAndCompare("000456", listingOf(...FILES));
    expect(missing()).toBeNull();

    // Without a comparison any of them could be missing, but an ignored one would not be sent.
    await switchAndCompare("000456", new Error("The archive cannot be reached."));
    expect(missing()).toBe(TWO_LEFT_OUT);
    el<HTMLInputElement>("ignore-pattern-input").value = "*.txt";
    el("ignore-pattern-add").click();
    await vi.advanceTimersByTimeAsync(1000);
    expect(missing()).toBe(
      "1 file of an upload to another dataset is left out here. Choose the folder again to send it.",
    );
  });

  it("names a file that failed as well, whichever dataset it was for", async () => {
    await upload();
    await switchAndCompare("000456", NOTHING);
    failing = ["b.bin"];
    await upload();
    const both = `1 file was not uploaded, and ${TWO_LEFT_OUT}`;
    expect(missing()).toBe(both);

    // On the first dataset, only the file that got to the second one is missing.
    await switchAndCompare("000123", NOTHING);
    expect(missing()).toBe(
      "1 file was not uploaded, and 1 file of an upload to another dataset is left out here. " +
        "Choose the folder again to send them.",
    );
  });

  it("counts files that a Cancel ended, although they need no message for their own dataset", async () => {
    vi.mocked(uploadFile).mockResolvedValueOnce("cancelled").mockResolvedValueOnce("cancelled");
    await upload();
    expect(missing()).toBeNull();
    await switchAndCompare("000456", NOTHING);
    expect(missing()).toBe(TWO_LEFT_OUT);

    // Next to a failed file they would count in any case, but not when the new dataset has them.
    await switchAndCompare("000456", listingOf("sub-02/c.bin", "notes.txt"));
    failing = ["b.bin"];
    await upload();
    expect(missing()).toBe("1 file was not uploaded. Choose the folder again to send only what is missing.");
  });

  it("says nothing while an upload is still running, which choosing the folder again would end", async () => {
    let release!: () => void;
    hold = new Promise((resolve) => (release = resolve));
    await upload();
    await switchAndCompare("000456", NOTHING);
    expect(missing()).toBeNull();
    release();
    await vi.advanceTimersByTimeAsync(1000);
    expect(missing()).toBe(TWO_LEFT_OUT);
  });
});
