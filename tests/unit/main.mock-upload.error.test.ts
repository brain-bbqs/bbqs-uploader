// @vitest-environment jsdom
// Boots src/main.ts with "?test&mock_upload=1" and a simulateProgress stub that reports partial
// progress then fails for any real-sized file, while zero-byte files sail through instantly.
// Covers the non-abort failure paths of the mock pipeline (a failed scan, like a failed upload, marks
// the row Error) and the zero-size progress fractions.
import "fake-indexeddb/auto";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { bootMain, el, fakeFolderFile, pickFolder, selectOnly } from "./helpers/mainHarness";
import { simulateProgress } from "../../src/lib/mock-upload";

vi.mock("../../src/lib/mock-upload", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/mock-upload")>()),
  simulateProgress: vi.fn(),
}));

function rows(): HTMLLIElement[] {
  return Array.from(document.querySelectorAll<HTMLLIElement>("#file-list .file-item"));
}

function badgeOf(row: HTMLLIElement): HTMLSpanElement {
  return row.querySelector<HTMLSpanElement>('[data-role="badge"]')!;
}

beforeAll(async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("network disabled in test"))),
  );
  // Freeze the clock so the failed/instant phases record 0-duration (0 MBps) timing stats.
  vi.spyOn(performance, "now").mockReturnValue(12_345);
  vi.mocked(simulateProgress).mockImplementation(async (totalBytes, _durationMs, _signal, onProgress) => {
    if (totalBytes === 0) {
      onProgress(0);
      return;
    }
    // Wait a beat so the hash job is fully registered before its first progress tick lands.
    await new Promise((r) => setTimeout(r, 0));
    onProgress(Math.round(totalBytes / 2));
    throw new Error("simulated pipe burst");
  });
  await bootMain("?test&mock_upload=1");
  await vi.waitFor(() => {
    expect(rows()).toHaveLength(1);
  });
});

describe("mock pipeline failures", () => {
  it("marks a file whose scan failed as an Error", async () => {
    // Real picks take the place of the injected fake file; mock mode simulates them just the same.
    el("reset-all-btn").click();
    pickFolder([
      fakeFolderFile("empty.bin", "base/empty.bin", 0),
      fakeFolderFile("broken.bin", "base/broken.bin", 4096),
      fakeFolderFile("more.bin", "base/more.bin", 4096),
    ]);
    await vi.waitFor(() => {
      expect(rows()).toHaveLength(3);
    });

    selectOnly("empty.bin", "broken.bin");
    el("upload-all-btn").click();

    // The >0-byte file fails both phases; the zero-byte one completes instantly.
    await vi.waitFor(() => {
      expect(el("progress-footer-left").textContent).toBe("1 done, 1 error");
    });
    const byTitle = (fragment: string) => rows().find((r) => r.title.includes(fragment))!;
    expect(badgeOf(byTitle("/empty.bin")).textContent).toBe("Done");
    expect(badgeOf(byTitle("/broken.bin")).textContent).toBe("Error");
    expect(byTitle("/broken.bin").querySelector('[data-role="status"]')!.textContent).not.toMatch(/%$|^$/);
  });

  it("pluralizes the error tally as later batches fail too", async () => {
    selectOnly("more.bin");
    el("upload-all-btn").click();

    await vi.waitFor(() => {
      expect(el("progress-footer-left").textContent).toBe("1 done, 2 errors");
    });
  });
});
