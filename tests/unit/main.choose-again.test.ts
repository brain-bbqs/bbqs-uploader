// @vitest-environment jsdom
// Boots src/main.ts and follows the message about failed files: the folder is chosen again,
// and what was left out before stays left out. The scan and the uploads are fakes; when the message
// shows is covered by main.mock-upload.failed-files.test.ts.
import "fake-indexeddb/auto";
import { beforeAll, expect, it, vi } from "vitest";
import { bootMain, el, fakeFolderFile, pickFolder } from "./helpers/mainHarness";
import { createHashPool } from "../../src/lib/etag-worker";
import { uploadFile } from "../../src/ui/processFile";

vi.mock("../../src/lib/etag-worker");
vi.mock("../../src/ui/processFile", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/ui/processFile")>()),
  uploadFile: vi.fn(),
}));

const FILES = ["done.bin", "failed.bin", "empty.bin", "notes.tmp", "private.tmp", "private.mp4"];

const folder = (base: string) =>
  FILES.map((name) => fakeFolderFile(name, `${base}/${name}`, name === "empty.bin" ? 0 : 8));
const rows = () => Array.from(document.querySelectorAll<HTMLElement>("#file-list .file-item"));
const checkbox = (name: string) =>
  rows()
    .find((row) => row.title.endsWith(name))!
    .querySelector<HTMLInputElement>('input[type="checkbox"]')!;
const chips = () => el("ignore-chips").textContent;

async function pick(base: string): Promise<void> {
  pickFolder(folder(base));
  await vi.waitFor(() => {
    expect(rows()).toHaveLength(FILES.length);
    expect(rows()[0].title).toContain(`/${base}/`);
    expect(el("selection-bar").hidden).toBe(false);
  });
}

function leaveOut(): void {
  for (const name of ["private.tmp", "private.mp4"]) {
    checkbox(name).checked = false;
    checkbox(name).dispatchEvent(new Event("change"));
  }
  el<HTMLInputElement>("ignore-pattern-input").value = "*.tmp";
  el("ignore-pattern-add").click();
}

async function uploadAll(): Promise<void> {
  el("upload-all-btn").click();
  await vi.waitFor(() => {
    expect(el("failed-files-hint").hidden).toBe(false);
  });
}

beforeAll(async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("network disabled in test"))),
  );
  vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
  vi.mocked(createHashPool).mockReturnValue({ hash: () => Promise.resolve("etag") });
  vi.mocked(uploadFile).mockImplementation(async (_row, file, _path, _cfg, _active, job) => {
    await job.promise.catch(() => {});
    return file.name === "done.bin" ? "done" : "error";
  });
  await bootMain();
});

it("counts what another try could send, which an empty file never is", async () => {
  await pick("base");
  leaveOut();
  await uploadAll();
  expect(el("progress-footer-left").textContent).toBe("1 done, 2 errors");
  expect(el("failed-files-text").textContent).toBe(
    "1 file was not uploaded. Choose the folder again to send only what is missing.",
  );
});

it("leaves out again what was left out of the same folder", async () => {
  el("failed-files-btn").click();
  expect(rows()).toHaveLength(FILES.length);
  await pick("base");
  expect(el("failed-files-hint").hidden).toBe(true);
  expect(chips()).toContain("*.tmp");
  expect(checkbox("private.mp4").checked).toBe(false);
  expect(checkbox("notes.tmp").checked).toBe(false);
  expect(checkbox("failed.bin").checked).toBe(true);

  // Without the pattern, what was deselected by hand as well stays left out.
  el("ignore-chips").querySelector("button")!.click();
  expect(checkbox("notes.tmp").checked).toBe(true);
  expect(checkbox("private.tmp").checked).toBe(false);
});

it("starts from nothing with another folder", async () => {
  leaveOut();
  await uploadAll();
  el("failed-files-btn").click();
  await pick("other");
  expect(chips()).not.toContain("*.tmp");
  for (const name of FILES) expect(checkbox(name).checked).toBe(true);
});
