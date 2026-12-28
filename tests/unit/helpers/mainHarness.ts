// Shared harness for tests that boot the real src/main.ts against the real index.html markup. Each
// test file gets its own module registry, so importing main.ts runs its top-level wiring exactly
// once per file; boot with the URL the scenario needs before that first import. The import stays
// here, in the app's own code, so Vitest transforms it and a test file's `vi.mock` calls apply.
//
// Unless a test file sets its own `fetch`, bootMain() installs one that fails like a lost network. So
// `vi.mock(path, { spy: true })` is all it takes to give some of a module's functions other answers,
// with vi.mocked(): the rest stay real, and none of them gets through to the archive.
import { vi } from "vitest";
import { createMainHarness, el, fakeFile, pickFiles } from "@brain-bbqs/test-utils/vitest";

export const { bootMain } = createMainHarness({ importMain: () => import("../../../src/main") });
export { el };

export const fakeFolderFile = (name: string, relativePath: string, size?: number): File =>
  fakeFile(name, { relativePath, size });

export const pickFolder = (files: File[]): void => pickFiles("folder-input", files);

/** Leaves just these files of the staged folder selected, so that it can be uploaded in several batches. */
export function selectOnly(...names: string[]): void {
  el("select-none-btn").click();
  for (const row of document.querySelectorAll("#file-list .file-item")) {
    if (!names.includes(row.querySelector(".file-name")!.textContent)) continue;
    row.querySelector<HTMLInputElement>(".select-check")!.click();
  }
}

/** Puts the timers, the animation frames and performance.now() on a clock that the test moves along. */
export function useFakeClock(): void {
  vi.useFakeTimers({
    toFake: [
      "setTimeout",
      "clearTimeout",
      "setInterval",
      "clearInterval",
      "requestAnimationFrame",
      "cancelAnimationFrame",
      "performance",
    ],
  });
}

/** Lets the promise chains between timers and animation frames settle (the fake clock never blocks
 *  microtasks). */
export async function flushMicrotasks(turns = 25): Promise<void> {
  for (let i = 0; i < turns; i++) await Promise.resolve();
}
