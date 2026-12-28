// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { getElements } from "../../src/ui/elements";
import { renderPhaseBar } from "../../src/ui/phaseBar";

const GB = 1024 ** 3;

it("shows how far a phase is, also to a screen reader", () => {
  document.documentElement.innerHTML = readFileSync("index.html", "utf8");
  const els = getElements();
  const texts = {
    pct: els.progressUploadPct,
    done: els.progressUploadDone,
    rate: els.progressUploadRate,
    eta: els.progressUploadEta,
    files: els.progressUploadFiles,
  };
  const state = {
    doneBytes: GB,
    totalBytes: 4 * GB,
    doneFiles: 2,
    totalFiles: 3,
    bytesPerSec: GB,
    timeLeft: "~3 seconds",
  };
  renderPhaseBar({ fill: els.progressUploadFill, ...texts }, state);

  expect(Object.values(texts).map((el) => el.textContent)).toEqual([
    "25%",
    "1.0 GB of 4.0 GB",
    "1.0 GB/s",
    "~3 seconds",
    "2 of 3",
  ]);
  expect(els.progressUploadFill.style.width).toBe("25%");
  const bar = document.querySelector('[role="progressbar"][aria-label="Upload progress"]')!;
  expect(bar.getAttribute("aria-valuenow")).toBe("25");
});
