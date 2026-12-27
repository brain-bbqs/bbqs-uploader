// Isolated stories for the "?test&mock_upload=N" live test injection documented in
// docs/README.md -- a snapshot of the scanning/uploading UI mid-flight against a nested batch of
// fake files, in both color themes. Paste e.g. "?test&mock_upload=25" into the running app's
// address bar to see the real (animated) thing, or "?test&mock_upload=25&slow_transfer" for the
// variant with the slow-transfer hint.
import { friendlyEta } from "@brain-bbqs/utils";
import { sortForHashing } from "../../src/lib/batch-order";
import type { DroppedFile } from "../../src/lib/fileTree";
import { createLongUploadNote } from "../../src/lib/long-upload";
import { generateMockDroppedFiles } from "../../src/lib/mockUpload";
import { createSelectionModel } from "../../src/lib/selection";
import { slowTransferMessage, type SlowTransfer } from "../../src/lib/slow-transfer";
import type { FileRow } from "../../src/ui/fileRow";
import { renderFileTree } from "../../src/ui/fileTree";
import { renderPhaseBar } from "../../src/ui/phaseBar";
import { queueFileRow } from "../../src/ui/processFile";
import { applyRowAppearance, renderDirRows } from "../../src/ui/selectionView";
import { localFolderFixture } from "../fixtures";
import { pageElement, partsOf, withCard, withTheme } from "../utils";

const MB = 1024 * 1024;

/** A file of the batch, with the shares of it that are scanned and sent. */
interface BatchFile extends DroppedFile {
  scanned: number;
  sent: number;
}

/** What sets the stories apart. */
interface Batch {
  files: BatchFile[];
  /** The hint about a slow upload. Without it, the files are sent at 180 MB/s. */
  slow?: SlowTransfer;
}

// Six files in a state that the page goes through with them, in the order in which it scans and sends them:
// two are done, two are being sent, one waits, and the last one is scanned up to `scanned`.
function caughtMidTransfer(files: DroppedFile[], scanned: number): BatchFile[] {
  const sent = [1, 1, 0.64, 0.21, 0, 0];
  const order = sortForHashing([...files]);
  return files.map((file) => {
    const i = order.indexOf(file);
    return { ...file, scanned: i === 5 ? scanned : 1, sent: sent[i] };
  });
}

function midTransfer(): Batch {
  return { files: caughtMidTransfer(generateMockDroppedFiles(6), 0.8) };
}

// Nothing is left to scan here, because the hint rules out the drive only then.
function slowTransfer(): Batch {
  return {
    files: caughtMidTransfer(localFolderFixture().slice(2, 8), 1),
    slow: { side: "network", bytesPerSec: 4 * MB, driveRuledOut: true },
  };
}

function renderProgress(summary: HTMLElement, { files, slow }: Batch): void {
  const part = partsOf(summary);
  const totalBytes = files.reduce((sum, { file }) => sum + file.size, 0);

  /** Fills one of the two bars, and returns the seconds that are left of it. */
  function showPhase(phase: "hash" | "upload", share: "scanned" | "sent", bytesPerSec: number): number {
    const doneBytes = files.reduce((sum, f) => sum + f.file.size * f[share], 0);
    const secondsLeft = (totalBytes - doneBytes) / bytesPerSec;
    renderPhaseBar(
      {
        fill: part(`progress-${phase}-fill`),
        pct: part(`progress-${phase}-pct`),
        done: part(`progress-${phase}-done`),
        rate: part(`progress-${phase}-rate`),
        eta: part(`progress-${phase}-eta`),
        files: part(`progress-${phase}-files`),
      },
      {
        doneBytes,
        totalBytes,
        doneFiles: files.filter((f) => f[share] === 1).length,
        totalFiles: files.length,
        bytesPerSec,
        timeLeft: secondsLeft > 0 ? friendlyEta(secondsLeft) : "done",
      },
    );
    return secondsLeft;
  }

  showPhase("hash", "scanned", 450 * MB);
  const seconds = showPhase("upload", "sent", slow?.bytesPerSec ?? 180 * MB);
  part("progress-footer-left").textContent = "2 done";
  if (slow) {
    part("slow-transfer-hint").hidden = false;
    part("slow-transfer-text").textContent = slowTransferMessage(slow);
    part("long-upload-note").hidden = false;
    part("long-upload-time").textContent = createLongUploadNote().update({ seconds, isMinimum: false });
  }
}

/** Draws the state of a file into its row, as the page does. */
function renderState(row: FileRow, { scanned, sent }: BatchFile): void {
  if (sent === 1) {
    row.setBadge("Done", "ok");
    row.setProgress(1, true);
  } else if (sent > 0) {
    row.setBadge("Uploading", "upload");
    row.setStatus(`${(sent * 100).toFixed(0)}%`);
    row.setProgress(sent);
  } else if (scanned === 1) {
    row.setBadge("Scanned", "mute");
    row.setProgress(0);
  } else {
    row.setBadge("Scanning", "scan");
    row.setProgress(scanned);
  }
}

/** Draws the files, none of which can be selected any more: all of them have been handed to the upload. */
async function renderFiles(list: HTMLUListElement, files: BatchFile[]): Promise<void> {
  const { targets, dirs } = await renderFileTree(list, files);
  const selection = createSelectionModel();
  for (const batchFile of files) {
    const { file, relativePath } = batchFile;
    const { row, path } = queueFileRow(targets.get(file)!, file, relativePath, true);
    const selected = selection.add(file, relativePath, path);
    selection.consumeSelected();
    applyRowAppearance(row, selected, false);
    renderState(row, batchFile);
  }
  renderDirRows(dirs, selection.dirAggregates());
}

function buildMockUploadPanel(batch: Batch): HTMLElement {
  const summary = pageElement("progress-summary");
  summary.hidden = false;
  renderProgress(summary, batch);
  const list = pageElement<HTMLUListElement>("file-list");
  void renderFiles(list, batch.files);

  const card = document.createElement("section");
  card.className = "card";
  card.append(summary, list);
  return withCard(card);
}

// The mock files are drawn with Math.random, so it runs from a fixed seed while a story renders:
// otherwise every visual snapshot would show a different batch.
function withSeededRandom(story: () => HTMLElement): HTMLElement {
  const original = Math.random;
  let state = 1;
  Math.random = () => {
    state = (state * 16807) % 2147483647;
    return state / 2147483647;
  };
  try {
    return story();
  } finally {
    Math.random = original;
  }
}

export default {
  title: "Injections/Mock upload",
  decorators: [withSeededRandom],
};

export const MidTransferLight = {
  name: "Mid-transfer (light)",
  render: () => withTheme("light", () => buildMockUploadPanel(midTransfer())),
};

export const MidTransferDark = {
  name: "Mid-transfer (dark)",
  render: () => withTheme("dark", () => buildMockUploadPanel(midTransfer())),
};

export const SlowTransferLight = {
  name: "Slow transfer hint (light)",
  render: () => withTheme("light", () => buildMockUploadPanel(slowTransfer())),
};

export const SlowTransferDark = {
  name: "Slow transfer hint (dark)",
  render: () => withTheme("dark", () => buildMockUploadPanel(slowTransfer())),
};
