// @vitest-environment jsdom
// Boots the real src/main.ts against the real index.html markup and drives the staging flow end
// to end (folder pick, selection toggles, ignore patterns, reset). Besides covering main.ts's
// wiring, this guards the index.html/elements.ts id contract: getElements() throws on import if
// any registered id is missing from the page.
import "fake-indexeddb/auto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { bootMain, el, fakeFolderFile, pickFolder } from "./helpers/mainHarness";

async function waitForSummary(text: string): Promise<void> {
  await vi.waitFor(() => {
    expect(el("selection-summary").textContent).toContain(text);
  });
}

beforeAll(async () => {
  await bootMain();
});

describe("main.ts boot", () => {
  it("renders the version indicator and the signed-out dataset placeholder", () => {
    expect(el("version-indicator").textContent).toMatch(/^v\d+\.\d+\.\d+$/);
    expect(el("dandiset-message").textContent).toContain("sign in");
    expect(el("folder-card").hidden).toBe(true);
    expect(el("files-card").hidden).toBe(true);
    expect(el("load-remote-btn").hidden).toBe(true);
  });

  it("stages a picked folder: summary row, hidden dropzone, live selection UI", async () => {
    pickFolder([
      fakeFolderFile("notes.txt", "base/notes.txt"),
      fakeFolderFile("a.bin", "base/session1/a.bin"),
      fakeFolderFile("b.bin", "base/session1/b.bin"),
    ]);
    await waitForSummary("3 of 3 files");

    expect(el("dropzone").hidden).toBe(true);
    expect(el("files-card").hidden).toBe(false);
    expect(el("folder-summary").hidden).toBe(false);
    expect(el("folder-summary-name").textContent).toBe("base");
    expect(el("folder-summary-stats").textContent).toContain("3 files");
    // Signed out, so no archive check runs and no banner shows.
    expect(el("remote-banner").hidden).toBe(true);
    // Scanning starts at Upload, not on staging.
    expect(el("progress-summary").hidden).toBe(true);
    expect(el<HTMLButtonElement>("upload-all-btn").textContent).toBe("Upload 3 files (3 B)");
    const titles = Array.from(document.querySelectorAll<HTMLLIElement>("#file-list .file-item"), (li) => li.title);
    expect(titles.sort()).toEqual([
      "sourcedata/raw/base/notes.txt",
      "sourcedata/raw/base/session1/a.bin",
      "sourcedata/raw/base/session1/b.bin",
    ]);
  });

  it("keeps folder tri-states and the Upload button in step with row toggles", async () => {
    const [baseDirCheck, sessionCheck] = document.querySelectorAll<HTMLInputElement>(".dir-row .select-check");
    const fileChecks = Array.from(document.querySelectorAll<HTMLInputElement>("#file-list .file-item .select-check"));
    expect(fileChecks).toHaveLength(3);
    const checked = () => fileChecks.map((check) => check.checked);

    fileChecks[1].checked = false;
    fileChecks[1].dispatchEvent(new Event("change"));
    await waitForSummary("2 of 3 files");
    expect(baseDirCheck.indeterminate).toBe(true);

    baseDirCheck.checked = true;
    baseDirCheck.dispatchEvent(new Event("change"));
    await waitForSummary("3 of 3 files");
    expect(baseDirCheck.indeterminate).toBe(false);
    expect(checked()).toEqual([true, true, true]);

    sessionCheck.click();
    await waitForSummary("1 of 3 files");
    expect(checked()).toEqual([false, false, true]); // the last one, notes.txt, is not in that folder

    el("select-none-btn").click();
    await waitForSummary("0 of 3 files");
    expect(checked()).toEqual([false, false, false]);
    expect(el("upload-all-btn").hidden).toBe(true);
    el("select-all-btn").click();
    await waitForSummary("3 of 3 files");
    expect(checked()).toEqual([true, true, true]);
    expect(el("upload-all-btn").hidden).toBe(false);
  });

  it("applies and removes ignore patterns via the chip editor", async () => {
    const input = el<HTMLInputElement>("ignore-pattern-input");
    input.value = "*.bin";
    el("ignore-pattern-add").click();
    await waitForSummary("1 of 3 files");
    const badges = Array.from(document.querySelectorAll("#file-list .badge")).filter((b) => !b.hasAttribute("hidden"));
    expect(badges.map((b) => b.textContent)).toEqual(["Ignored", "Ignored"]);
    expect(document.querySelector(".ignore-chip")?.textContent).toContain("*.bin");

    // Taking away one of two patterns keeps the other one, and frees the files that it left out.
    input.value = "notes.txt";
    el("ignore-pattern-add").click();
    await waitForSummary("0 of 3 files");
    document.querySelectorAll<HTMLButtonElement>(".ignore-chip button")[1].click();
    await waitForSummary("1 of 3 files");
    expect(el("ignore-chips").textContent).toBe("*.bin✕");
    const notes = document.querySelector('#file-list [title$="notes.txt"]')!;
    expect(notes.classList.contains("ignored")).toBe(false);
    expect(notes.querySelector(".select-check")).toMatchObject({ disabled: false, title: "" });

    document.querySelector<HTMLButtonElement>(".ignore-chip button")!.click();
    await waitForSummary("3 of 3 files");
    expect(document.querySelector(".ignore-chip")).toBe(null);
  });

  it("counts in a folder's size only what can be selected, or all of it when nothing can", () => {
    const input = el<HTMLInputElement>("ignore-pattern-input");
    const dirSizes = () => Array.from(document.querySelectorAll("#file-list .dir-size"), (size) => size.textContent);
    expect(dirSizes()).toEqual(["3 B", "2 B"]);

    input.value = "a.bin";
    el("ignore-pattern-add").click();
    expect(dirSizes()).toEqual(["2 B", "1 B"]);
    document.querySelector<HTMLInputElement>('#file-list [title$="b.bin"] .select-check')!.click();
    expect(dirSizes()).toEqual(["1 B of 2 B", "0 B of 1 B"]);

    input.value = "b.bin";
    el("ignore-pattern-add").click();
    expect(dirSizes()).toEqual(["1 B", "2 B"]);
  });

  it("Reset returns to the empty dropzone state", () => {
    el<HTMLInputElement>("ignore-pattern-input").value = "*.bin";
    el("ignore-pattern-add").click();
    el("reset-all-btn").click();
    expect(el("ignore-chips").textContent).toBe("");
    expect(document.querySelectorAll("#file-list .file-item")).toHaveLength(0);
    expect(el("folder-summary").hidden).toBe(true);
    expect(el("selection-bar").hidden).toBe(true);
    expect(el("upload-bar").hidden).toBe(true);
    // Signed out, so both cards stay hidden after the reset.
    expect(el("folder-card").hidden).toBe(true);
    expect(el("files-card").hidden).toBe(true);
  });

  it("counts a single file in the singular", async () => {
    pickFolder([fakeFolderFile("only.bin", "base/only.bin")]);
    await waitForSummary("1 of 1 file selected");
    expect(el("folder-summary-stats").textContent).toBe("1 file, 1 B");
    expect(el("upload-all-btn").textContent).toBe("Upload 1 file (1 B)");
    el("reset-all-btn").click();
  });

  it("Load from EMBER renders a read-only browse of (injected) archive contents", async () => {
    // The ?test&remote_listing injection is read per call, so it can be enabled here for the
    // browse path the same way a pasted URL would.
    window.history.replaceState(null, "", "/?test&remote_listing=4");
    el<HTMLButtonElement>("load-remote-btn").click();
    await vi.waitFor(() => {
      expect(document.querySelectorAll("#file-list .file-item")).toHaveLength(4);
    });

    expect(el("files-card").hidden).toBe(false);
    expect(el("remote-banner").hidden).toBe(false);
    expect(el("remote-banner").textContent).toContain("On EMBER: 4 files");
    // Read-only: nothing to upload, nothing to include/exclude.
    expect(el("upload-bar").hidden).toBe(true);
    expect(el("selection-bar").hidden).toBe(true);
    expect(document.querySelectorAll("#file-list .file-item .select-check")).toHaveLength(0);

    // Reset leaves nothing of it behind, for a folder that is picked next.
    expect(el("dest-root").hidden).toBe(false);
    el("reset-all-btn").click();
    expect(document.querySelectorAll("#file-list .file-item")).toHaveLength(0);
    expect(el("files-card").hidden).toBe(true);
    expect(el("remote-banner").hidden).toBe(true);
    expect(el("dest-root").hidden).toBe(true);
    expect(document.querySelectorAll(".browse")).toHaveLength(0);
    expect(el<HTMLInputElement>("reveal-count").max).toBe("0");
  });
});
