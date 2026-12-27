// @vitest-environment jsdom
// Boots src/main.ts with "?test&mock_upload=4&failed_files": the first two simulated uploads fail, and
// the message about them comes once the batch is over. Separate file because the override is read once
// per boot; same clock scheme as main.mock-upload.test.ts.
import "fake-indexeddb/auto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { bootMain, el } from "./helpers/mainHarness";

beforeAll(async () => {
  // Files of growing sizes, outside of subfolders, so that they are done one after the other.
  let calls = 0;
  vi.spyOn(Math, "random").mockImplementation(() => (++calls % 4 === 3 ? calls / 400 : 0));
  await bootMain("?test&mock_upload=4&failed_files");
  await vi.waitFor(() => {
    expect(document.querySelectorAll("#file-list .file-item")).toHaveLength(4);
  });
  vi.useFakeTimers({
    toFake: ["setInterval", "clearInterval", "requestAnimationFrame", "cancelAnimationFrame", "performance"],
  });
});

afterAll(() => {
  vi.useRealTimers();
});

const footer = () => el("progress-footer-left").textContent;

it("says how many files are missing once the batch is over, not while files are still sent", async () => {
  expect(el("failed-files-hint").hidden).toBe(true);
  el("upload-all-btn").click();
  for (let ms = 0; ms < 20_000 && !footer().includes("error"); ms += 20) await vi.advanceTimersByTimeAsync(20);
  expect(footer()).toBe("1 error");
  expect(el("failed-files-hint").hidden).toBe(true);

  await vi.advanceTimersByTimeAsync(10_000);
  expect(footer()).toBe("2 done, 2 errors");
  expect(el("failed-files-hint").hidden).toBe(false);
  expect(el("failed-files-hint").closest('[role="status"]')).not.toBeNull();
  expect(el("failed-files-text").textContent).toBe(
    "2 files were not uploaded. Choose the folder again to send only what is missing.",
  );
});

it("is left alone while there is nothing new to say", async () => {
  const changes: MutationRecord[] = [];
  const observer = new MutationObserver((records) => changes.push(...records));
  observer.observe(el("failed-files-hint"), { attributes: true, childList: true, subtree: true, characterData: true });
  await vi.advanceTimersByTimeAsync(5000);
  observer.disconnect();
  expect(changes).toEqual([]);
});

it("keeps the list until a folder is chosen again", () => {
  const openPicker = vi.spyOn(el<HTMLInputElement>("folder-input"), "click").mockImplementation(() => {});
  el("failed-files-btn").click();
  expect(openPicker).toHaveBeenCalledTimes(1);
  el("folder-input").dispatchEvent(new Event("cancel"));
  expect(document.querySelectorAll("#file-list .file-item")).toHaveLength(4);
  expect(el("failed-files-hint").hidden).toBe(false);
});
