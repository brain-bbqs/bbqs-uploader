// @vitest-environment jsdom
// Boots src/main.ts signed in with two datasets and checks that the page holds one folder at a time,
// above all while a folder is still being drawn. The drawing pauses for an animation frame after every
// 300 directories, and then after every 200 files; here a frame comes only when a test asks for it, so
// that something else can happen in the pause.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { bootMain, el, fakeFolderFile, pickFolder } from "./helpers/mainHarness";
import {
  fetchArchiveUser,
  listIncomingDandisets,
  fetchDraftMetadata,
  HUMAN_SUBJECTS_PHRASE,
  type OAuthTokenSet,
} from "@brain-bbqs/ember-client";
import { STORAGE_KEY } from "../../src/lib/settings";
import { ensureFreshToken, handleRedirectCallback } from "../../src/lib/oauth";
import { listRemoteFiles } from "../../src/lib/remote-listing";

vi.mock("../../src/lib/oauth");
vi.mock("@brain-bbqs/ember-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@brain-bbqs/ember-client")>()),
  fetchArchiveUser: vi.fn(),
  listIncomingDandisets: vi.fn(),
  fetchDraftMetadata: vi.fn(),
}));
vi.mock("../../src/lib/remote-listing", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/remote-listing")>()),
  listRemoteFiles: vi.fn(),
}));

const SEEDED_TOKENS: OAuthTokenSet = {
  accessToken: "seeded-access",
  refreshToken: "seeded-refresh",
  expiresAt: Number.MAX_SAFE_INTEGER,
};

/** Lets everything run that does not wait for an animation frame. */
async function settle(): Promise<void> {
  await new Promise((r) => setTimeout(r, 0));
}

/** Picks a folder, which gets drawn up to the first pause. */
async function pick(files: File[]): Promise<void> {
  pickFolder(files);
  await settle();
}

async function finishDrawing(): Promise<void> {
  while (vi.getTimerCount() > 0) {
    vi.advanceTimersToNextFrame();
    await settle();
  }
}

const folderOf = (name: string, files: number): File[] =>
  Array.from({ length: files }, (_, i) => fakeFolderFile(`${i}.bin`, `${name}/${i}.bin`, 1));

/** 450 directories with 150 files, so that the drawing pauses among the directories only. */
const manyDirectories = (): File[] =>
  Array.from({ length: 250 }, (_, i) => fakeFolderFile("0.bin", `directory-${i}/a/b/0.bin`, 1));

/** What the page says about the folder, what it lists of it, and what it offers for upload. */
const shown = () => ({
  summary: `${el("folder-summary-name").textContent}: ${el("folder-summary-stats").textContent}`,
  directories: Array.from(document.querySelectorAll("#file-list .dir-name"), (name) => name.textContent),
  files: document.querySelectorAll("#file-list .dir-children > .file-item").length,
  upload: el("upload-all-btn").textContent,
});

const just = (name: string, files: number): ReturnType<typeof shown> => ({
  summary: `${name}: ${files} files, ${files} B`,
  directories: [`${name}/`],
  files,
  upload: `Upload ${files} files (${files} B)`,
});

function selectDataset(id: string): void {
  const select = el<HTMLSelectElement>("dandiset-id");
  select.value = id;
  select.dispatchEvent(new Event("change"));
}

beforeAll(async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("network disabled in test"))),
  );
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ dandisetId: "000123", oauth: SEEDED_TOKENS }));
  vi.mocked(handleRedirectCallback).mockResolvedValue(null);
  vi.mocked(ensureFreshToken).mockImplementation((tokens) => Promise.resolve(tokens));
  vi.mocked(fetchArchiveUser).mockResolvedValue(null);
  vi.mocked(listIncomingDandisets).mockResolvedValue({
    datasets: [
      { identifier: "000123", title: "Incoming: First", embargoed: true },
      { identifier: "000456", title: "Incoming: Second", embargoed: true },
    ],
    unverified: 0,
  });
  vi.mocked(fetchDraftMetadata).mockImplementation((cfg) =>
    Promise.resolve(cfg.dandisetId === "000456" ? { description: HUMAN_SUBJECTS_PHRASE } : {}),
  );
  await bootMain();
  await vi.waitFor(() => {
    expect(el("dandiset-id").hidden).toBe(false);
  });
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame"] });
});

beforeEach(async () => {
  selectDataset("000123");
  el("reset-all-btn").click();
  await settle();
  vi.mocked(listRemoteFiles).mockReset().mockResolvedValue(new Map());
});

afterAll(() => {
  vi.useRealTimers();
});

describe("one folder at a time", () => {
  it("gives a picked folder the dropzone's place at once, and shows its files when all are drawn", async () => {
    expect(el("dropzone").hidden).toBe(false);
    await pick(folderOf("first", 500));
    expect(el("dropzone").hidden).toBe(true);
    expect(el("load-remote-btn").hidden).toBe(true);
    expect(el("folder-summary").hidden).toBe(false);
    expect(el("folder-summary-stats").textContent).toBe("500 files, 500 B");
    expect(el("files-card").hidden).toBe(true);

    await finishDrawing();
    expect(el("files-card").hidden).toBe(false);
    expect(shown()).toEqual(just("first", 500));
  });

  it("replaces a folder that is still being drawn with the next one", async () => {
    await pick(folderOf("first", 700));
    await pick(folderOf("second", 300));
    await finishDrawing();
    expect(shown()).toEqual(just("second", 300));
    expect(el<HTMLInputElement>("expand-depth").max).toBe("300");
  });

  it("replaces a folder that is staged just the same", async () => {
    await pick(folderOf("first", 4));
    await pick(folderOf("second", 3));
    expect(shown()).toEqual(just("second", 3));
  });

  it.each([
    { button: "reset-all-btn", drawing: "directories", files: manyDirectories() },
    { button: "reset-all-btn", drawing: "files", files: folderOf("first", 500) },
    { button: "change-folder-btn", drawing: "files", files: folderOf("first", 500) },
  ])("forgets a folder on #$button while its $drawing are being drawn", async ({ button, files }) => {
    await pick(files);
    el(button).click();
    vi.advanceTimersToNextFrame();
    await settle();
    expect(vi.getTimerCount()).toBe(0); // so the drawing has stopped
    expect(el("dropzone").hidden).toBe(false);
    expect(el("folder-summary").hidden).toBe(true);
    expect(el("files-card").hidden).toBe(true);
    expect(el("file-list").children).toHaveLength(0);

    await pick(folderOf("second", 3));
    expect(shown()).toEqual(just("second", 3));
  });

  it("compares, and offers, only the whole folder when the dataset is switched during the drawing", async () => {
    // Of the part drawn by then, every file is on the archive already.
    const archived = Array.from({ length: 200 }, (_, i) => [`sourcedata/raw/first/${i}.bin`, 1] as const);
    vi.mocked(listRemoteFiles).mockResolvedValue(new Map(archived));
    await pick(folderOf("first", 400));
    selectDataset("000456");
    await settle();
    expect(listRemoteFiles).not.toHaveBeenCalled();
    expect(el("files-card").hidden).toBe(true);
    // The new dataset asks for a confirmation first, but the folder stays on the page.
    expect(el("human-subjects-unconfirmed").hidden).toBe(false);
    expect(el("folder-card").hidden).toBe(false);

    await finishDrawing();
    expect(vi.mocked(listRemoteFiles).mock.calls.map(([cfg]) => cfg.dandisetId)).toEqual(["000456"]);
    expect(el("remote-banner-title").textContent).toBe("Already on EMBER: 200 files (200 B)");
    expect(el("upload-all-btn").textContent).toBe("Upload 200 files (200 B)");
    // Not collapsed, as there is something left to decide about.
    expect(document.querySelector("#file-list .dir-toggle")!.getAttribute("aria-expanded")).toBe("true");
  });

  it("keeps a browse of the archive out of a folder that is being drawn", async () => {
    // One is on its way when the folder is picked...
    let answer!: (listing: Map<string, number>) => void;
    vi.mocked(listRemoteFiles).mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    el("load-remote-btn").click();
    await settle();
    await pick(manyDirectories());
    answer(new Map([["sourcedata/raw/archived/old.bin", 1]]));
    await settle();
    // ...and another one is asked for during the drawing.
    el("load-remote-btn").click();
    await finishDrawing();
    expect(shown()).toMatchObject({ files: 250, upload: "Upload 250 files (250 B)" });
    expect(shown().directories).not.toContain("archived/");
    expect(listRemoteFiles).toHaveBeenCalledTimes(2);
  });

  describe("while the files of the archive are being drawn", () => {
    beforeEach(async () => {
      const archived = Array.from({ length: 400 }, (_, i) => [`sourcedata/raw/archived-${i}/old.bin`, 1] as const);
      vi.mocked(listRemoteFiles).mockResolvedValueOnce(new Map(archived));
      el("load-remote-btn").click();
      await settle();
      expect(el("remote-banner").hidden).toBe(false);
      expect(el("remote-banner-title").textContent).toBe("Checking EMBER…");
    });

    it("replaces them with a picked folder", async () => {
      await pick(folderOf("first", 3));
      await finishDrawing();
      expect(shown()).toEqual(just("first", 3));
      expect(el("remote-banner-title").textContent).toBe("Nothing uploaded yet");
    });

    it("replaces them with those of another dataset", async () => {
      vi.mocked(listRemoteFiles).mockResolvedValueOnce(new Map([["sourcedata/raw/other/new.bin", 1]]));
      selectDataset("000456");
      await finishDrawing();
      expect(shown()).toMatchObject({ directories: ["other/"], files: 1 });
      expect(el("remote-banner-title").textContent).toBe("On EMBER: 1 file (1 B)");
    });
  });
});
