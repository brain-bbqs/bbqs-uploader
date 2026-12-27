// @vitest-environment jsdom
// Boots src/main.ts with "?test&mock_upload=9" and cancels the simulated pipeline, one batch of its
// files after another: the first mid-upload (mockUploadFile's abort catch), the second mid-scan
// (registerHashJob's check for an interruption), one with a file still waiting for its turn, and the later
// of two batches that overlap, plus the beforeunload guard that only arms while uploads are in
// flight. Separate file from main.mock-upload.test.ts because module state persists per boot.
// Same clock scheme as that file: boot on real timers, phases driven on fake timers (rAF +
// performance.now) so every transition lands deterministically.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { bootMain, el, flushMicrotasks, selectOnly, useFakeClock } from "./helpers/mainHarness";

const fetchMock = vi.fn(() => Promise.reject(new Error("network disabled in tests")));

// Math.random is pinned below, and with it the names of the injected files.
const FIRST_BATCH = ["recording-001.mp4", "recording-002.mp4"];
const SECOND_BATCH = ["recording-003.mp4", "recording-004.mp4"];
const THIRD_BATCH = ["recording-005.mp4", "recording-006.mp4", "recording-007.mp4"];
const OVERLAPPING = ["recording-008.mp4", "recording-009.mp4"];

function rows(names: string[]): HTMLLIElement[] {
  return Array.from(document.querySelectorAll<HTMLLIElement>("#file-list .file-item")).filter((r) =>
    names.includes(r.querySelector(".file-name")!.textContent),
  );
}

function badgeOf(row: HTMLLIElement): HTMLSpanElement {
  return row.querySelector<HTMLSpanElement>('[data-role="badge"]')!;
}

function dispatchBeforeUnload(): boolean {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

beforeAll(async () => {
  vi.stubGlobal("fetch", fetchMock);
  // Two uploads at a time, so that a third file of a batch waits its turn.
  Object.defineProperty(navigator, "hardwareConcurrency", { value: 2, configurable: true });
  // Pins the injected folder to nine 10 MB files (scan/upload animate ~1264ms each).
  vi.spyOn(Math, "random").mockReturnValue(0);
  await bootMain("?test&mock_upload=9");
  await vi.waitFor(
    () => {
      expect(rows([...FIRST_BATCH, ...SECOND_BATCH, ...THIRD_BATCH, ...OVERLAPPING])).toHaveLength(9);
    },
    { timeout: 10_000 },
  );
});

afterAll(() => {
  vi.useRealTimers();
});

describe("cancelling a mock batch", () => {
  it("arms the leave warning only once uploads are in flight, not during the scan", async () => {
    useFakeClock();
    selectOnly(...FIRST_BATCH);
    el("upload-all-btn").click();
    await flushMicrotasks();
    expect(rows(FIRST_BATCH).map((r) => badgeOf(r).textContent)).toEqual(["Scanning", "Scanning"]);
    // Scanning registers no upload AbortControllers, so leaving is still allowed.
    expect(dispatchBeforeUnload()).toBe(false);

    // Past both scans (~1264ms) into the upload phase.
    await vi.advanceTimersByTimeAsync(1400);
    expect(rows(FIRST_BATCH).map((r) => badgeOf(r).textContent)).toEqual(["Uploading", "Uploading"]);
    expect(dispatchBeforeUnload()).toBe(true);
  });

  it("Cancel all mid-upload marks every row Cancelled and freezes the summary", async () => {
    el("cancel-all-btn").click();
    await flushMicrotasks();
    expect(rows(FIRST_BATCH).map((r) => badgeOf(r).textContent)).toEqual(["Cancelled", "Cancelled"]);
    for (const row of rows(FIRST_BATCH)) expect(badgeOf(row).className).toBe("badge warn");
    expect(el("progress-footer-left").textContent).toBe("2 cancelled");
    // The batch settled: Cancel all goes away, the ETA freezes instead of counting down, and
    // leaving no longer warns.
    expect(el("cancel-all-btn").hidden).toBe(true);
    expect(el("progress-upload-eta").textContent).toBe("—");
    expect(dispatchBeforeUnload()).toBe(false);
    // Whoever cancels knows that files are missing.
    await vi.advanceTimersByTimeAsync(500);
    expect(el("failed-files-hint").hidden).toBe(true);
  });

  it("Cancel all mid-scan cancels a second batch via its hash jobs", async () => {
    // What the first batch took is not on offer again.
    el("select-all-btn").click();
    expect(el("upload-all-btn").textContent).toContain("Upload 7 files (");
    selectOnly(...SECOND_BATCH);

    el("upload-all-btn").click();
    await flushMicrotasks();
    expect(rows(SECOND_BATCH).map((r) => badgeOf(r).textContent)).toEqual(["Scanning", "Scanning"]);
    expect(el("cancel-all-btn").hidden).toBe(false);

    // Some scan progress first; 300ms is well inside the ~1264ms animation.
    await vi.advanceTimersByTimeAsync(300);
    el("cancel-all-btn").click();
    await flushMicrotasks();
    expect(rows(SECOND_BATCH).map((r) => badgeOf(r).textContent)).toEqual(["Cancelled", "Cancelled"]);
    // Outcome counts accumulate across batches in the same session.
    expect(el("progress-footer-left").textContent).toBe("4 cancelled");
    expect(el("cancel-all-btn").hidden).toBe(true);
    // Nothing left in flight freezes the scan bar mid-way instead of crediting the lost bytes.
    expect(el("progress-hash-eta").textContent).toBe("—");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("Cancel all ends a scanned file that waits its turn instead of letting it go on to upload", async () => {
    selectOnly(...THIRD_BATCH);
    el("upload-all-btn").click();
    await vi.advanceTimersByTimeAsync(1400);
    expect(rows(THIRD_BATCH).map((r) => badgeOf(r).textContent)).toEqual(["Uploading", "Uploading", "Scanned"]);

    el("cancel-all-btn").click();
    await flushMicrotasks();
    expect(rows(THIRD_BATCH).map((r) => badgeOf(r).textContent)).toEqual(["Cancelled", "Cancelled", "Cancelled"]);
    for (const row of rows(THIRD_BATCH)) expect(badgeOf(row).className).toBe("badge warn");
    expect(el("progress-footer-left").textContent).toBe("7 cancelled");
    expect(el("cancel-all-btn").hidden).toBe(true);
  });

  it("offers Cancel all, and the ignore box, until the last of two overlapping batches ends", async () => {
    for (const name of OVERLAPPING) {
      selectOnly(name);
      el("upload-all-btn").click();
      await vi.advanceTimersByTimeAsync(1400);
    }
    expect(rows(OVERLAPPING).map((r) => badgeOf(r).textContent)).toEqual(["Done", "Uploading"]);
    expect(el("cancel-all-btn").hidden).toBe(false);
    expect(el<HTMLInputElement>("ignore-pattern-input").disabled).toBe(false);

    el("cancel-all-btn").click();
    await flushMicrotasks();
    expect(rows(OVERLAPPING).map((r) => badgeOf(r).textContent)).toEqual(["Done", "Cancelled"]);
    expect(el("cancel-all-btn").hidden).toBe(true);
    expect(el<HTMLInputElement>("ignore-pattern-input").disabled).toBe(true);
  });
});
